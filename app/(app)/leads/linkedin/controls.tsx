'use client'
// LinkedIn outreach buttons and forms. Every change goes through the API; the
// database re-checks the role and the step. Sending happens by hand: "Copy and
// open LinkedIn" copies the note and opens their profile in a new tab.
// Tags: LEADS UX-CONFIRM UX-STATES
import { useId, useRef, useState } from 'react'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'
import { useRefresh } from '@/lib/client/use-refresh'
import { ActionDialog } from '@/components/ui/action-dialog'
import { MAX_CHARS, MODELS, SIGNAL_SUGGESTIONS, type LinkedinLead, type ModelId } from '@/lib/linkedin/message'

type Sender = { id: string; code: string; person: string }

// The button that started an action stays busy until the refreshed page shows.
function useAction() {
  const [working, setWorking] = useState<string | null>(null)
  const [last, setLast] = useState<string | null>(null)
  const [refreshing, refresh] = useRefresh()
  const pending = working ?? (refreshing ? last : null)
  async function run(key: string, path: string, method: 'POST' | 'DELETE', body: Record<string, unknown> = {}, done?: string, timeoutMs?: number,
    onOk?: (data: unknown, step: (key: string) => void) => Promise<void>) {
    if (pending) return 'busy'
    setWorking(key)
    setLast(key)
    const res = await api(path, method, body, { timeoutMs })
    if (!res.ok) { setWorking(null); toast(res.message, 'error'); return res.message }
    // Follow-up work (e.g. Lincoln writing the note) keeps the button busy.
    if (onOk) await onOk(res.data, (k) => { setWorking(k); setLast(k) })
    setWorking(null)
    if (done) toast(done)
    refresh()
    return null
  }
  return { pending, busy: pending !== null, run }
}

const DRAFT_TIMEOUT = 90_000
export const countLinks = (s: string) => (s.match(/\[link: /g) ?? []).length

/** Have Lincoln write notes, three at a time. */
export async function draftMany(ids: string[], onProgress: (done: number) => void) {
  let next = 0
  let done = 0
  let failed = 0
  let lastError = ''
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++]
      const res = await api(`/api/leads/linkedin/${id}/draft`, 'POST', {}, { timeoutMs: DRAFT_TIMEOUT })
      if (!res.ok) { failed += 1; lastError = res.message }
      onProgress(++done)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return { failed, lastError }
}

export function PitchForm({ pitch }: { pitch: string }) {
  const { busy, run } = useAction()
  const id = useId()
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => { e.preventDefault(); void run('pitch', '/api/leads/linkedin/pitch', 'POST', { pitch: String(new FormData(e.currentTarget).get('pitch') ?? '') }, 'Pitch saved') }}
    >
      <label htmlFor={id} className="sr-only">What you offer</label>
      <textarea id={id} name="pitch" className="input min-h-20" maxLength={1000} defaultValue={pitch}
        placeholder="e.g. Done-for-you LinkedIn personal branding for founders: content, growth and profile optimization." />
      <button type="submit" className="btn-secondary btn-sm" disabled={busy}>{busy ? 'Saving…' : 'Save pitch'}</button>
    </form>
  )
}

/** The two models Lincoln uses (admins): one reads pasted pages, one writes notes. */
export function ModelForm({ model, readModel }: { model: ModelId; readModel: ModelId }) {
  const { busy, run } = useAction()
  const [write, setWrite] = useState<ModelId>(model)
  const [read, setRead] = useState<ModelId>(readModel)
  const fid = useId()
  const label = (m: (typeof MODELS)[number]) => `${m.label}${m.free ? ' · free tier' : ' · paid'}${'status' in m ? ` · ${m.status}` : ''}`
  return (
    <fieldset className="space-y-3" disabled={busy}>
      <legend className="sr-only">Models</legend>
      <div>
        <label htmlFor={`${fid}-w`} className="label">Writes the notes</label>
        <select id={`${fid}-w`} className="input" value={write} onChange={(e) => setWrite(e.target.value as ModelId)}>
          {MODELS.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}
        </select>
        <p className="hint">{MODELS.find((m) => m.id === write)?.what}</p>
      </div>
      <div>
        <label htmlFor={`${fid}-r`} className="label">Reads pasted Sales Navigator pages</label>
        <select id={`${fid}-r`} className="input" value={read} onChange={(e) => setRead(e.target.value as ModelId)}>
          {MODELS.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}
        </select>
        <p className="hint">{MODELS.find((m) => m.id === read)?.what}</p>
      </div>
      <button type="button" className="btn-secondary btn-sm" disabled={busy || (write === model && read === readModel)}
        onClick={() => void run('model', '/api/leads/linkedin/model', 'POST', { model: write, read_model: read }, 'Models saved')}>
        {busy ? 'Saving…' : 'Save models'}
      </button>
    </fieldset>
  )
}

/** Add a prospect, or (with `lead`) edit their details. */
export function ProspectDialog({ lead, senders, trigger, triggerClass = 'btn-primary', autoWrite = false }: { lead?: LinkedinLead; senders: Sender[]; trigger: string; triggerClass?: string; autoWrite?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const fid = useId()
  const { busy, pending, run } = useAction()
  const [error, setError] = useState<string | null>(null)
  const sentAlready = lead ? ['sent', 'replied', 'interested'].includes(lead.status) : false

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    const v = (k: string) => String(f.get(k) ?? '')
    setError(null)
    const err = await run('save', '/api/leads/linkedin', 'POST', {
      id: lead?.id ?? null, name: v('name'), profile_url: v('profile_url'), company: v('company'), headline: v('headline'),
      about: v('about'), recent_posts: v('recent_posts'), buying_signal: v('buying_signal'), outreach_id: v('outreach_id') || null, notes: v('notes'),
    }, lead ? 'Saved' : autoWrite ? 'Prospect added — check Lincoln’s note under To approve' : 'Prospect added', undefined,
    // A new prospect gets its note right away (when Lincoln is set up).
    lead || !autoWrite ? undefined : async (data, step) => {
      step('write')
      const r = await draftMany([(data as { id: string }).id], () => {})
      if (r.failed) toast(`Added, but Lincoln couldn’t write the note: ${r.lastError}`, 'error')
    })
    if (err) setError(err)
    else { ref.current?.close(); if (!lead) form.reset() }
  }

  return (
    <>
      <button type="button" className={triggerClass} onClick={() => { setError(null); ref.current?.showModal() }}>{trigger}</button>
      <dialog ref={ref} aria-labelledby={`${fid}-h`} className="sheet sm:w-[min(44rem,calc(100vw-2rem))]">
        <form onSubmit={submit} className="space-y-3 p-4">
          <h2 id={`${fid}-h`} className="h2">{lead ? 'Edit prospect' : 'Add a LinkedIn prospect'}</h2>
          {!lead && <p className="muted">Copy these from their LinkedIn profile. The more real detail (About, recent posts), the more personal Lincoln’s note.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${fid}-n`} className="label">Name</label>
              <input id={`${fid}-n`} name="name" className="input" required maxLength={120} defaultValue={lead?.name} autoComplete="off" />
            </div>
            <div>
              <label htmlFor={`${fid}-u`} className="label">LinkedIn profile link</label>
              <input id={`${fid}-u`} name="profile_url" className="input" required maxLength={500} defaultValue={lead?.profile_url}
                placeholder="https://www.linkedin.com/in/…" inputMode="url" autoComplete="off" />
            </div>
            <div>
              <label htmlFor={`${fid}-c`} className="label">Company</label>
              <input id={`${fid}-c`} name="company" className="input" maxLength={200} defaultValue={lead?.company} autoComplete="off" />
            </div>
            <div>
              <label htmlFor={`${fid}-o`} className="label">Sending from</label>
              <select id={`${fid}-o`} name="outreach_id" className="input" defaultValue={lead?.outreach_id ?? ''} disabled={sentAlready}>
                <option value="">— not set —</option>
                {senders.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.person}</option>)}
              </select>
              {sentAlready && <input type="hidden" name="outreach_id" value={lead?.outreach_id ?? ''} />}
              <p className="hint">Sent and replies are added to this ID’s numbers in Outreach.</p>
            </div>
          </div>
          <div>
            <label htmlFor={`${fid}-h2`} className="label">Headline</label>
            <input id={`${fid}-h2`} name="headline" className="input" maxLength={300} defaultValue={lead?.headline} autoComplete="off" />
          </div>
          <div>
            <label htmlFor={`${fid}-s`} className="label">Buying signal — why now?</label>
            <input id={`${fid}-s`} name="buying_signal" className="input" required maxLength={300} defaultValue={lead?.buying_signal}
              list={`${fid}-sl`} placeholder="e.g. Posted about struggling to post consistently" autoComplete="off" />
            <datalist id={`${fid}-sl`}>{SIGNAL_SUGGESTIONS.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          <div>
            <label htmlFor={`${fid}-a`} className="label">About (paste from their profile)</label>
            <textarea id={`${fid}-a`} name="about" className="input min-h-24" maxLength={3000} defaultValue={lead?.about} />
          </div>
          <div>
            <label htmlFor={`${fid}-p`} className="label">Recent posts (paste 1–3)</label>
            <textarea id={`${fid}-p`} name="recent_posts" className="input min-h-28" maxLength={6000} defaultValue={lead?.recent_posts} />
          </div>
          <div>
            <label htmlFor={`${fid}-x`} className="label">Notes (only for you)</label>
            <input id={`${fid}-x`} name="notes" className="input" maxLength={1000} defaultValue={lead?.notes} autoComplete="off" />
          </div>
          {error && <p role="alert" className="field-error">{error}</p>}
          <div className="sheet-actions">
            <button type="button" className="btn-ghost" onClick={() => ref.current?.close()}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy}>{pending === 'write' ? 'Lincoln is writing…' : busy ? 'Saving…' : lead ? 'Save' : 'Add prospect'}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

function MessageDialog({ id, message, isAdmin, trigger, triggerClass }: { id: string; message: string; isAdmin: boolean; trigger: string; triggerClass: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const fid = useId()
  const { pending, busy, run } = useAction()
  const [text, setText] = useState(message)
  const [error, setError] = useState<string | null>(null)
  const length = text.replace(/\s+/g, ' ').trim().length

  async function save(approve: boolean) {
    setError(null)
    const err = await run(approve ? 'approve' : 'save', `/api/leads/linkedin/${id}/message`, 'POST', { message: text, approve },
      approve ? 'Saved and approved' : 'Saved — waiting for approval')
    if (err) setError(err)
    else ref.current?.close()
  }

  return (
    <>
      <button type="button" className={triggerClass} disabled={busy} onClick={() => { setText(message); setError(null); ref.current?.showModal() }}>{trigger}</button>
      <dialog ref={ref} aria-labelledby={`${fid}-h`} className="sheet sm:w-[min(40rem,calc(100vw-2rem))]">
        <form onSubmit={(e) => { e.preventDefault(); void save(false) }} className="space-y-3 p-4">
          <h2 id={`${fid}-h`} className="h2">Connection note</h2>
          <div>
            <label htmlFor={`${fid}-m`} className="label">Message</label>
            <textarea id={`${fid}-m`} className="input min-h-36" value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_CHARS + 50} required
              aria-describedby={`${fid}-c`} />
            <p id={`${fid}-c`} className={`hint ${length > MAX_CHARS ? 'font-medium text-danger' : ''}`} aria-live="polite">
              {length}/{MAX_CHARS} characters{length > MAX_CHARS ? ' — LinkedIn cuts it off; shorten it' : ''}. Line breaks become spaces.
            </p>
          </div>
          {error && <p role="alert" className="field-error">{error}</p>}
          <div className="sheet-actions">
            <button type="button" className="btn-ghost" onClick={() => ref.current?.close()}>Cancel</button>
            <button type="submit" className={isAdmin ? 'btn-secondary' : 'btn-primary'} disabled={busy || length > MAX_CHARS}>{pending === 'save' ? 'Saving…' : 'Save for approval'}</button>
            {isAdmin && <button type="button" className="btn-primary" disabled={busy || length > MAX_CHARS} onClick={() => void save(true)}>{pending === 'approve' ? 'Saving…' : 'Save and approve'}</button>}
          </div>
        </form>
      </dialog>
    </>
  )
}

export function LeadActions({ lead, isAdmin, claudeReady }: { lead: Pick<LinkedinLead, 'id' | 'status' | 'message' | 'profile_url' | 'name'>; isAdmin: boolean; claudeReady: boolean }) {
  const { pending, busy, run } = useAction()
  const [copied, setCopied] = useState(false)
  const base = `/api/leads/linkedin/${lead.id}`
  const setStatus = (status: string, done: string) => run(status, `${base}/status`, 'POST', { status }, done)
  const write = () => run('write', `${base}/draft`, 'POST', {}, 'Lincoln wrote a note — check it, then approve', 90_000)
  const s = lead.status
  const canWrite = s === 'new' || s === 'draft' || s === 'approved'

  // Copy first (the page still has focus), then the link opens their profile in a new tab.
  function copy() {
    navigator.clipboard?.writeText(lead.message).then(
      () => { setCopied(true); toast('Note copied. On LinkedIn: Connect → Add a note → paste. Then come back and press “Mark sent”.') },
      () => toast('Couldn’t copy automatically. Select the note and copy it by hand.', 'error'),
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {s === 'approved' && (
        <>
          <a href={lead.profile_url} target="_blank" rel="noopener noreferrer" className={copied ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'} onClick={copy}>
            Copy note and open LinkedIn ↗
          </a>
          <button type="button" className={copied ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} disabled={busy} onClick={() => setStatus('sent', 'Marked sent')}>
            {pending === 'sent' ? 'Saving…' : 'Mark sent'}
          </button>
        </>
      )}
      {s === 'draft' && isAdmin && (
        <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => setStatus('approved', 'Approved — ready to send')}>
          {pending === 'approved' ? 'Approving…' : 'Approve'}
        </button>
      )}
      {canWrite && claudeReady && (
        <button type="button" className={s === 'new' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} disabled={busy} onClick={write}>
          {pending === 'write' ? 'Lincoln is writing…' : s === 'new' ? 'Write with Lincoln' : 'Rewrite with Lincoln'}
        </button>
      )}
      {canWrite && (
        <MessageDialog key={lead.message} id={lead.id} message={lead.message} isAdmin={isAdmin}
          trigger={lead.message ? 'Edit note' : 'Write it myself'} triggerClass={s === 'new' && !claudeReady ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} />
      )}
      {s === 'sent' && (
        <>
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => setStatus('replied', 'Marked replied')}>{pending === 'replied' ? 'Saving…' : 'They replied'}</button>
          <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => setStatus('interested', 'Marked interested')}>{pending === 'interested' ? 'Saving…' : 'Interested'}</button>
          <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => setStatus('approved', 'Moved back to ready to send')}>{pending === 'approved' ? 'Undoing…' : 'Undo sent'}</button>
        </>
      )}
      {s === 'replied' && (
        <>
          <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => setStatus('interested', 'Marked interested')}>{pending === 'interested' ? 'Saving…' : 'Interested'}</button>
          <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => setStatus('sent', 'Moved back to sent')}>{pending === 'sent' ? 'Undoing…' : 'Undo reply'}</button>
        </>
      )}
      {s === 'interested' && (
        <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => setStatus('replied', 'No longer marked interested')}>{pending === 'replied' ? 'Undoing…' : 'Not interested after all'}</button>
      )}
      {canWrite && (
        <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => setStatus('skipped', 'Skipped')}>{pending === 'skipped' ? 'Skipping…' : 'Skip'}</button>
      )}
      {s === 'skipped' && (
        <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => setStatus('restore', 'Restored')}>{pending === 'restore' ? 'Restoring…' : 'Restore'}</button>
      )}
      {isAdmin && (
        <ActionDialog trigger="Delete" triggerClass="btn-ghost btn-sm text-danger" title={`Delete ${lead.name}?`}
          description="Removes them from this list. Numbers already added to Outreach stay as they are."
          confirmLabel="Delete" confirmClass="btn-danger"
          onConfirm={async () => { const r = await api(base, 'DELETE'); return r.ok ? null : r.message }} />
      )}
    </div>
  )
}
