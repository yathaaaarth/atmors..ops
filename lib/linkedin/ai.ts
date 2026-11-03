// Lincoln's model calls: Google Gemini only (one GEMINI_API_KEY for all three
// jobs). Server only: the key stays in Vercel. Errors come back as a short,
// safe reason (status + Google's message about the request); nothing about
// prospects is logged.  Tags: LEADS SEC-SECRETS SEC-ERRORS
import 'server-only'
import { ApiError as GoogleApiError, GoogleGenAI, ThinkingLevel } from '@google/genai'
import { serverEnv } from '@/lib/server-env'
import type { ModelId } from '@/lib/linkedin/message'

export type Turn = { role: 'user' | 'assistant'; text: string }
export type AskResult = { ok: true; text: string } | { ok: false; status: number; message: string }

let google: GoogleGenAI | undefined

export function geminiReady() {
  return Boolean(serverEnv().GEMINI_API_KEY)
}

/** Ask a Gemini model. `json` asks for JSON matching that JSON Schema (the caller still validates it). */
export async function ask(model: ModelId, system: string, turns: Turn[], opts: { json?: Record<string, unknown>; maxTokens: number; timeoutMs: number }): Promise<AskResult> {
  if (!geminiReady()) return { ok: false, status: 503, message: 'Gemini isn’t set up yet: add GEMINI_API_KEY in Vercel, then redeploy.' }
  google ??= new GoogleGenAI({ apiKey: serverEnv().GEMINI_API_KEY! })
  try {
    const res = await google.models.generateContent({
      model,
      contents: turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] })),
      config: {
        systemInstruction: system,
        maxOutputTokens: opts.maxTokens,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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
      if (e.status === 429) return { ok: false, status: 429, message: 'Gemini’s limit is reached (the free tier allows a set number of requests a day). Try again later.' }
      if (e.status === 401 || e.status === 403) return { ok: false, status: 503, message: `Gemini rejected the key (${why}). Check GEMINI_API_KEY in Vercel.` }
      if (e.status === 404) return { ok: false, status: 503, message: `This Gemini model isn’t available to your key (${why}).` }
      return { ok: false, status: 502, message: `Gemini had a problem (${why}). Try again.` }
    }
    console.error('[linkedin] Gemini request failed', (e as Error)?.name)
    return { ok: false, status: 502, message: (e as Error)?.name === 'AbortError' || (e as Error)?.name === 'TimeoutError' ? 'Gemini took too long. Try again.' : 'Couldn’t reach Gemini. Try again.' }
  }
}
