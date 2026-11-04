// Ask Gemini 3.6 Flash for the first DM to someone who just accepted. Server
// only. If the DM breaks a rule (too long, banned opener, a link), it is asked
// to fix it, at most twice; after that the person writes it.
// Tags: LEADS SEC-SECRETS SEC-ERRORS
import 'server-only'
import { ask, type Turn } from '@/lib/linkedin/ai'
import { buildUserPrompt, cleanDm, dmProblem, FIRST_DM_PROMPT, LINCOLN_MODELS, type DraftInput } from '@/lib/linkedin/message'

const MAX_FIXES = 2

export type DraftResult = { ok: true; message: string } | { ok: false; status: number; message: string }

export async function draftFirstDm(lead: DraftInput, pitch: string): Promise<DraftResult> {
  const turns: Turn[] = [{ role: 'user', text: buildUserPrompt(lead, pitch) }]
  for (let attempt = 0; attempt <= MAX_FIXES; attempt++) {
    const res = await ask(LINCOLN_MODELS.notes.id, FIRST_DM_PROMPT, turns, { maxTokens: 4000, timeoutMs: 40_000 })
    if (!res.ok) return res
    const dm = cleanDm(res.text)
    const problem = dmProblem(dm)
    if (!problem) return { ok: true, message: dm }
    turns.push({ role: 'assistant', text: res.text }, { role: 'user', text: `${problem} Output only the message text.` })
  }
  return { ok: false, status: 422, message: 'Lincoln couldn’t get the DM right. Write it yourself or try again.' }
}
