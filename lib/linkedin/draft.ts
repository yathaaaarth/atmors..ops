// Ask Claude (the model picked on the Lincoln page) for a LinkedIn connection note. Server only: the API key stays in
// Vercel. If the note breaks a rule (too long, banned opener, a link), Claude is
// asked to fix it, at most twice; after that the person writes it themselves.
// Nothing about the prospect is logged.  Tags: LEADS SEC-SECRETS SEC-ERRORS
import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { serverEnv } from '@/lib/server-env'
import { buildUserPrompt, cleanMessage, messageProblem, SYSTEM_PROMPT, type DraftInput, type ModelId } from '@/lib/linkedin/message'
const MAX_FIXES = 2

export type DraftResult = { ok: true; message: string } | { ok: false; status: number; message: string }

let client: Anthropic | undefined

/** Status and the API's own reason (about the request, never the prospect data). */
function apiReason(e: InstanceType<typeof Anthropic.APIError>) {
  const body = e.error as { error?: { type?: string; message?: string } } | undefined
  const msg = body?.error?.message ?? (e.status ? '' : e.message)
  return [e.status ?? 'no response', body?.error?.type, msg?.slice(0, 200)].filter(Boolean).join(': ')
}

export function claudeConfigured() {
  return Boolean(serverEnv().ANTHROPIC_API_KEY)
}

export async function draftNote(lead: DraftInput, pitch: string, model: ModelId): Promise<DraftResult> {
  const apiKey = serverEnv().ANTHROPIC_API_KEY
  if (!apiKey) return { ok: false, status: 503, message: 'Claude isn’t set up yet: add ANTHROPIC_API_KEY in Vercel, then redeploy.' }
  client ??= new Anthropic({ apiKey, timeout: 45_000, maxRetries: 1 })

  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: buildUserPrompt(lead, pitch) }]
  try {
    for (let attempt = 0; attempt <= MAX_FIXES; attempt++) {
      const res = await client.beta.messages.create({
        model,
        max_tokens: 4000,
        output_config: { effort: 'low' },
        system: SYSTEM_PROMPT,
        messages,
        // If the model declines, the API retries on a fallback model itself.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      })
      if (res.stop_reason === 'refusal') return { ok: false, status: 422, message: 'Claude declined to write this one. Write it yourself instead.' }
      const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(' ')
      const note = cleanMessage(text)
      const problem = messageProblem(note)
      if (!problem) return { ok: true, message: note }
      // Keep the whole reply (thinking blocks included) and ask for a fix.
      messages.push({ role: 'assistant', content: res.content }, { role: 'user', content: `${problem} Output only the note text.` })
    }
    return { ok: false, status: 422, message: 'Claude couldn’t get it under 300 characters. Edit it yourself or try again.' }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      console.error('[linkedin] Claude rejected the API key')
      return { ok: false, status: 503, message: 'Claude rejected the API key. Check ANTHROPIC_API_KEY in Vercel.' }
    }
    if (e instanceof Anthropic.RateLimitError) return { ok: false, status: 429, message: 'Claude is busy right now. Try again in a minute.' }
    if (e instanceof Anthropic.APIError) {
      const why = apiReason(e)
      console.error('[linkedin] Claude API error', why)
      return { ok: false, status: 502, message: `Claude had a problem writing this one (${why}). Try again.` }
    }
    console.error('[linkedin] Claude request failed', (e as Error)?.name)
    return { ok: false, status: 502, message: 'Couldn’t reach Claude. Try again.' }
  }
}
