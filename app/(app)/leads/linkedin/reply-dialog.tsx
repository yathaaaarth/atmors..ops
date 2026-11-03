'use client'
// Lincoln "Qualified replies": paste the prospect's LinkedIn reply, Gemini 3.8
// Flash judges it and drafts an answer; the person edits it, copies it and
// sends it by hand on LinkedIn. Their reply is untrusted and only ever shown
// as plain text.  Tags: LEADS SEC-XSS UX-STATES
import { useId, useRef, useState } from 'react'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'
import { useRefresh } from '@/lib/client/use-refresh'
import { MAX_REPLY_CHARS } from '@/lib/linkedin/message'

/** "Paste their reply" (or "New reply" when one was judged before). */
export function PasteReplyDialog({ id, name, again, ready }: { id: string; name: string; again: boolean; ready: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const fid = useId()
  const [text, setText] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, refresh] = useRefresh()
  const busy = working || refreshing

  async function judge(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setWorking(true)
    const res = await api<{ status: string }>(`/api/leads/linkedin/${id}/reply`, 'POST', { reply: text }, { timeoutMs: 80_000 })
    setWorking(false)
    if (!res.ok) return setError(res.message)
    toast(res.data.status === 'interested' ? 'Qualified — moved to Interested. Check the drafted answer.' : 'Judged — check the drafted answer.')
    ref.current?.close()
    setText('')
    refresh()
  }

  return (
    <>
      <button type="button" className={again ? 'btn-ghost btn-sm' : 'btn-primary btn-sm'} disabled={!ready}
        title={ready ? undefined : 'Gemini isn’t connected yet (GEMINI_API_KEY)'} onClick={() => { setError(null); ref.current?.showModal() }}>
        {again ? 'New reply from them' : 'Paste their reply'}
      </button>
      <dialog ref={ref} aria-labelledby={`${fid}-h`} className="sheet sm:w-[min(40rem,calc(100vw-2rem))]" onCancel={(e) => { if (busy) e.preventDefault() }}>
        <form onSubmit={judge} className="space-y-3 p-4">
          <h2 id={`${fid}-h`} className="h2">{name}’s reply</h2>
          <p className="muted">Copy their message from LinkedIn and paste it here. Gemini 3.8 Flash judges whether they’re qualified and drafts your answer.</p>
          <label htmlFor={`${fid}-t`} className="sr-only">Their reply</label>
          <textarea id={`${fid}-t`} className="input min-h-36" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} required disabled={busy} />
          {error && <p role="alert" className="field-error">{error}</p>}
          <div className="sheet-actions">
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => ref.current?.close()}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy || !text.trim()}>{working ? 'Gemini is reading…' : refreshing ? 'Loading…' : 'Judge and draft answer'}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

/** The drafted answer: edit it here, then copy it and open LinkedIn. */
export function AnswerBox({ draft, profileUrl }: { draft: string; profileUrl: string }) {
  const [text, setText] = useState(draft)
  const fid = useId()
  function copy() {
    navigator.clipboard?.writeText(text).then(
      () => toast('Answer copied. On LinkedIn, open your chat with them and paste it.'),
      () => toast('Couldn’t copy automatically. Select the answer and copy it by hand.', 'error'),
    )
  }
  return (
    <div className="space-y-2">
      <label htmlFor={`${fid}-a`} className="label">Your answer <span className="font-normal text-ink-soft">(edit freely; changes here aren’t saved)</span></label>
      <textarea id={`${fid}-a`} className="input min-h-28 text-sm" value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_REPLY_CHARS * 2} />
      <a href={profileUrl} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm" onClick={copy}>Copy answer and open LinkedIn ↗</a>
    </div>
  )
}
