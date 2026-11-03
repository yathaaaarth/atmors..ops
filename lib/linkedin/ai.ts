// One way to ask either provider for Lincoln: Google Gemini (GEMINI_API_KEY)
// or Anthropic Claude (ANTHROPIC_API_KEY). Server only: keys stay in Vercel.
// Errors come back as a short, safe reason (status + the provider's own
// message about the request); nothing about prospects is logged.
// Tags: LEADS SEC-SECRETS SEC-ERRORS
import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { ApiError as GoogleApiError, GoogleGenAI, ThinkingLevel } from '@google/genai'
import { serverEnv } from '@/lib/server-env'
import { modelInfo, type ModelId } from '@/lib/linkedin/message'

export type Turn = { role: 'user' | 'assistant'; text: string }
export type AskResult = { ok: true; text: string } | { ok: false; status: number; message: string }

let anthropic: Anthropic | undefined
let google: GoogleGenAI | undefined

export function providerReady(model: ModelId) {
  const env = serverEnv()
  return modelInfo(model).provider === 'google' ? Boolean(env.GEMINI_API_KEY) : Boolean(env.ANTHROPIC_API_KEY)
}

const notSetUp = (model: ModelId): AskResult => ({
  ok: false, status: 503,
  message: modelInfo(model).provider === 'google'
    ? 'Gemini isn’t set up yet: add GEMINI_API_KEY in Vercel, then redeploy.'
    : 'Claude isn’t set up yet: add ANTHROPIC_API_KEY in Vercel, then redeploy.',
})

/**
 * Ask a model. `json` asks for JSON matching that JSON Schema (the caller
 * still validates it). `timeoutMs` bounds one attempt.
 */
export async function ask(model: ModelId, system: string, turns: Turn[], opts: { json?: Record<string, unknown>; maxTokens: number; timeoutMs: number }): Promise<AskResult> {
  if (!providerReady(model)) return notSetUp(model)
  return modelInfo(model).provider === 'google' ? askGemini(model, system, turns, opts) : askClaude(model, system, turns, opts)
}

async function askGemini(model: ModelId, system: string, turns: Turn[], opts: { json?: Record<string, unknown>; maxTokens: number; timeoutMs: number }): Promise<AskResult> {
  google ??= new GoogleGenAI({ apiKey: serverEnv().GEMINI_API_KEY! })
  try {
    const res = await google.models.generateContent({
      model,
      contents: turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] })),
      config: {
        systemInstruction: system,
        maxOutputTokens: opts.maxTokens,
        // Gemini 3 models take a thinking level; older ones choose their own.
        ...(model.startsWith('gemini-3') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        ...(opts.json ? { responseMimeType: 'application/json', responseJsonSchema: opts.json } : {}),
        abortSignal: AbortSignal.timeout(opts.timeoutMs),
      },
    })
    const text = res.text ?? ''
    if (!text.trim()) {
      const reason = res.promptFeedback?.blockReason ?? res.candidates?.[0]?.finishReason ?? 'empty reply'
      return { ok: false, status: 422, message: `Gemini returned nothing (${reason}).` }
    }
    return { ok: true, text }
  } catch (e) {
    if (e instanceof GoogleApiError) {
      const why = `${e.status}: ${e.message.slice(0, 200)}`
      console.error('[linkedin] Gemini API error', e.status)
      if (e.status === 429) return { ok: false, status: 429, message: 'Gemini’s limit is reached (the free tier allows a set number of requests a day). Try again later, or switch model in Lincoln settings.' }
      if (e.status === 401 || e.status === 403) return { ok: false, status: 503, message: `Gemini rejected the key or this model (${why}). Check GEMINI_API_KEY in Vercel, or pick another model.` }
      if (e.status === 404) return { ok: false, status: 503, message: `This Gemini model isn’t available to your key (${why}). Pick another model in Lincoln settings.` }
      return { ok: false, status: 502, message: `Gemini had a problem (${why}). Try again.` }
    }
    console.error('[linkedin] Gemini request failed', (e as Error)?.name)
    return { ok: false, status: 502, message: (e as Error)?.name === 'AbortError' || (e as Error)?.name === 'TimeoutError' ? 'Gemini took too long. Try again.' : 'Couldn’t reach Gemini. Try again.' }
  }
}

/** Status and the API's own reason (about the request, never the prospect data). */
function claudeReason(e: InstanceType<typeof Anthropic.APIError>) {
  const body = e.error as { error?: { type?: string; message?: string } } | undefined
  const msg = body?.error?.message ?? (e.status ? '' : e.message)
  return [e.status ?? 'no response', body?.error?.type, msg?.slice(0, 200)].filter(Boolean).join(': ')
}

async function askClaude(model: ModelId, system: string, turns: Turn[], opts: { json?: Record<string, unknown>; maxTokens: number; timeoutMs: number }): Promise<AskResult> {
  anthropic ??= new Anthropic({ apiKey: serverEnv().ANTHROPIC_API_KEY!, maxRetries: 0 })
  try {
    const res = await anthropic.beta.messages.create({
      model,
      max_tokens: opts.maxTokens,
      system,
      messages: turns.map((t) => ({ role: t.role, content: t.text })),
      output_config: { effort: 'low', ...(opts.json ? { format: { type: 'json_schema' as const, schema: opts.json } } : {}) },
      // Only note writing asks for the refusal fallback; reading a page doesn't need it.
      ...(opts.json ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
    }, { timeout: opts.timeoutMs })
    if (res.stop_reason === 'refusal') return { ok: false, status: 422, message: 'Claude declined this one.' }
    const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(' ')
    if (!text.trim()) return { ok: false, status: 422, message: `Claude returned nothing (${res.stop_reason}).` }
    return { ok: true, text }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      console.error('[linkedin] Claude rejected the API key')
      return { ok: false, status: 503, message: 'Claude rejected the API key. Check ANTHROPIC_API_KEY in Vercel.' }
    }
    if (e instanceof Anthropic.RateLimitError) return { ok: false, status: 429, message: 'Claude is busy right now. Try again in a minute.' }
    if (e instanceof Anthropic.APIError) {
      const why = claudeReason(e)
      console.error('[linkedin] Claude API error', e.status)
      return { ok: false, status: 502, message: `Claude had a problem (${why}). Try again.` }
    }
    console.error('[linkedin] Claude request failed', (e as Error)?.name)
    return { ok: false, status: 502, message: 'Couldn’t reach Claude. Try again.' }
  }
}
