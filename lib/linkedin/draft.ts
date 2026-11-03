// Ask Gemini 3.6 Flash (Lincoln's note writer) for a LinkedIn connection note.
// Server only. If the note breaks a rule (too long, banned opener, a link), the
// model is asked to fix it, at most twice; after that the person writes it.
// Tags: LEADS SEC-SECRETS SEC-ERRORS
import 'server-only'
import { ask, type Turn } from '@/lib/linkedin/ai'
import { buildUserPrompt, cleanMessage, LINCOLN_MODELS, messageProblem, SYSTEM_PROMPT, type DraftInput } from '@/lib/linkedin/message'

const MAX_FIXES = 2

export type DraftResult = { ok: true; message: string } | { ok: false; status: number; message: string }

export async function draftNote(lead: DraftInput, pitch: string): Promise<DraftResult> {
  const turns: Turn[] = [{ role: 'user', text: buildUserPrompt(lead, pitch) }]
  for (let attempt = 0; attempt <= MAX_FIXES; attempt++) {
    const res = await ask(LINCOLN_MODELS.notes.id, SYSTEM_PROMPT, turns, { maxTokens: 4000, timeoutMs: 40_000 })
    if (!res.ok) return res
    const note = cleanMessage(res.text)
    const problem = messageProblem(note)
    if (!problem) return { ok: true, message: note }
    turns.push({ role: 'assistant', text: res.text }, { role: 'user', text: `${problem} Output only the note text.` })
  }
  return { ok: false, status: 422, message: 'The model couldn’t get it under 300 characters. Edit it yourself or try again.' }
}
