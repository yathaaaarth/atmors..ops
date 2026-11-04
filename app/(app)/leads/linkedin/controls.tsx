'use client'
// Lincoln buttons and forms (DM flow). Every change goes through the API; the
// database re-checks the role and the step. Sending happens by hand: "Copy and
// open LinkedIn" copies the DM and opens their profile in a new tab.
// Tags: LEADS UX-CONFIRM UX-STATES
import { useId, useRef, useState } from 'react'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'
import { useRefresh } from '@/lib/client/use-refresh'
import { ActionDialog } from '@/components/ui/action-dialog'
import { MAX_DM_CHARS, profileLink, SIGNAL_SUGGESTIONS, type LinkedinLead } from '@/lib/linkedin/message'

type Sender = { id: string; code: string; person: string }

// The button that started an action stays busy until the refreshed page shows.
function useAction() {
  const [working, setWorking] = useState<string | null>(null)
  const [last, setLast] = useState<string | null>(null)
  const [refreshing, refresh] = useRefresh()
  const pending = working ?? (refreshing ? last : null)
  async function run(key: string, path: string, method: 'POST' | 'PATCH' | 'DELETE', body: Record<string, unknown> = {}, done?: string, timeoutMs?: number,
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

/** Have Lincoln write DMs, three at a time. */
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

/** Add a prospect, or (with `lead`) edit their details. */
export function ProspectDialog({ lead, senders, trigger, triggerClass = 'btn-primary' }: { lead?: LinkedinLead; senders: Sender[]; trigger: string; triggerClass?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const fid = useId()
  const { busy, run } = useAction()
  const [error, setError] = useState<string | null>(null)
  const sentAlready = lead ? lead.status !== 'new' && lead.status !== 'skipped' : false

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    const v = (k: string) => String(f.get(k) ?? '')
    setError(null)
    const err = await run('save', '/api/leads/linkedin', 'POST', {
      id: lead?.id ?? null, name: v('name'), profile_url: v('profile_url'), company: v('company'), headline: v('headline'),
      about: v('about'), recent_posts: v('recent_posts'), buying_signal: v('buying_signal'), outreach_id: v('outreach_id') || null, notes: v('notes'),
    }, lead ? 'Saved' : 'Prospect added — send them a connection request')
    if (err) setError(err)
    else { ref.current?.close(); if (!lead) form.reset() }
  }

  return (
    <>
      <button type="button" className={triggerClass} onClick={() => { setError(null); ref.current?.showModal() }}>{trigger}</button>
      <dialog ref={ref} aria-labelledby={`${fid}-h`} className="sheet sm:w-[min(44rem,calc(100vw-2rem))]">
        <form onSubmit={submit} className="space-y-3 p-4">
          <h2 id={`${fid}-h`} className="h2">{lead ? 'Edit prospect' : 'Add a LinkedIn prospect'}</h2>
          {!lead && <p className="muted">Copy these from their LinkedIn profile. The more real detail (About, recent posts), the more personal Lincoln’s first DM.</p>}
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
              <p className="hint">Requests, accepts, DMs and replies are added to this ID’s numbers in Outreach.</p>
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
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : lead ? 'Save' : 'Add prospect'}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

/** The next DM: edit it, copy it into LinkedIn, then record it as sent. */
export function DmBox({ id, draft, profileUrl, direct, label }: { id: string; draft: string; profileUrl: string; direct: boolean; label: string }) {
  const { pending, busy, run } = useAction()
  const [text, setText] = useState(draft)
  const [copied, setCopied] = useState(false)
  const fid = useId()
  const changed = text.trim() !== draft.trim()
  function copy() {
    setCopied(true)
    navigator.clipboard?.writeText(text).then(
      () => toast(direct ? 'Copied. On their profile press Message, paste and send — then press “Sent” here.' : 'Copied. Click the right person in the search, press Message, paste and send — then press “Sent” here.'),
      () => toast('Couldn’t copy automatically. Select the message and copy it by hand.', 'error'),
    )
  }
  return (
    <div className="space-y-2">
      <label htmlFor={`${fid}-m`} className="label">{label}</label>
      <textarea id={`${fid}-m`} className="input min-h-32 text-sm" value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_DM_CHARS * 2} disabled={busy} />
      <p className={`hint ${text.length > MAX_DM_CHARS ? 'font-medium text-danger' : ''}`}>{text.length} characters{text.length > MAX_DM_CHARS ? ' — too long; shorten it' : ''}</p>
      <div className="flex flex-wrap gap-2">
        <a href={profileUrl} target="_blank" rel="noopener noreferrer" className={copied ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'} onClick={copy}>{direct ? 'Copy and open LinkedIn ↗' : 'Copy and find on LinkedIn ↗'}</a>
        <button type="button" className={copied ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} disabled={busy || !text.trim() || text.length > MAX_DM_CHARS}
          onClick={() => void run('send', `/api/leads/linkedin/${id}/send`, 'POST', { body: text }, 'Recorded as sent')}>
          {pending === 'send' ? 'Saving…' : 'Sent'}
        </button>
        {changed && (
          <button type="button" className="btn-ghost btn-sm" disabled={busy || !text.trim() || text.length > MAX_DM_CHARS}
            onClick={() => void run('save', `/api/leads/linkedin/${id}/draft`, 'PATCH', { draft: text }, 'Draft saved')}>
            {pending === 'save' ? 'Saving…' : 'Save edit'}
          </button>
        )}
      </div>
    </div>
  )
}

type ActionLead = Pick<LinkedinLead, 'id' | 'status' | 'draft' | 'profile_url' | 'public_url' | 'name' | 'company'>

export function LeadActions({ lead, isAdmin, aiReady }: { lead: ActionLead; isAdmin: boolean; aiReady: boolean }) {
  const { pending, busy, run } = useAction()
  const base = `/api/leads/linkedin/${lead.id}`
  const link = profileLink(lead)
  const step = (s: string, done: string) => run(s, `${base}/step`, 'POST', { step: s }, done)
  const write = () => run('write', `${base}/draft`, 'POST', {}, 'Lincoln wrote the message — check it, then copy and send', 90_000)
  const s = lead.status
  const b = (key: string, label: string, busyLabel: string, onClick: () => unknown, cls = 'btn-secondary btn-sm') => (
    <button key={key} type="button" className={cls} disabled={busy} onClick={() => void onClick()}>{pending === key ? busyLabel : label}</button>
  )

  return (
    <div className="flex flex-wrap items-center gap-2">
      {s === 'new' && (
        <>
          <a href={link.href} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm"
            title={link.direct ? undefined : 'Searches LinkedIn for their name and company in the account you’re logged into'}>
            {link.direct ? 'Open LinkedIn ↗' : 'Find on LinkedIn ↗'}
          </a>
          {b('request', 'Request sent', 'Saving…', () => step('request', 'Marked requested'), 'btn-primary btn-sm')}
        </>
      )}
      {s === 'requested' && (
        <>
          {b('accept', 'Accepted', 'Saving…', async () => {
            const err = await run('accept', `${base}/step`, 'POST', { step: 'accept' }, aiReady ? 'Accepted — Lincoln wrote the first DM' : 'Marked accepted', undefined,
              aiReady ? async (_d, next) => {
                next('write')
                const r = await draftMany([lead.id], () => {})
                if (r.failed) toast(`Accepted, but Lincoln couldn’t write the DM: ${r.lastError}`, 'error')
              } : undefined)
            return err
          }, 'btn-primary btn-sm')}
          {b('unrequest', 'Undo request', 'Undoing…', () => step('unrequest', 'Moved back to To connect'), 'btn-ghost btn-sm')}
        </>
      )}
      {pending === 'write' && <span className="muted" aria-live="polite">Lincoln is writing…</span>}
      {(s === 'accepted' || s === 'replied' || s === 'interested') && aiReady &&
        b('write', lead.draft ? 'Rewrite with Lincoln' : 'Write with Lincoln', 'Lincoln is writing…', write, lead.draft ? 'btn-ghost btn-sm' : 'btn-primary btn-sm')}
      {s === 'accepted' && b('unaccept', 'Undo accepted', 'Undoing…', () => step('unaccept', 'Moved back to Requested'), 'btn-ghost btn-sm')}
      {s === 'messaged' && b('unsend', 'Undo last DM', 'Undoing…', () => run('unsend', `${base}/send`, 'DELETE', {}, 'Last DM taken back'), 'btn-ghost btn-sm')}
      {s === 'replied' && b('interested', 'Mark interested', 'Saving…', () => step('interested', 'Marked interested'), 'btn-ghost btn-sm')}
      {s === 'interested' && b('not_interested', 'Not interested after all', 'Saving…', () => step('not_interested', 'No longer marked interested'), 'btn-ghost btn-sm')}
      {(s === 'new' || s === 'requested' || s === 'accepted') && b('skip', 'Skip', 'Skipping…', () => step('skip', 'Skipped'), 'btn-ghost btn-sm')}
      {s === 'skipped' && b('restore', 'Restore', 'Restoring…', () => step('restore', 'Restored'))}
      {isAdmin && (
        <ActionDialog trigger="Delete" triggerClass="btn-ghost btn-sm text-danger" title={`Delete ${lead.name}?`}
          description="Removes them and their conversation from Lincoln. Numbers already added to Outreach stay as they are."
          confirmLabel="Delete" confirmClass="btn-danger"
          onConfirm={async () => { const r = await api(base, 'DELETE'); return r.ok ? null : r.message }} />
      )}
    </div>
  )
}

/** Tick people on this tab and move them all at once (request sent / accepted). */
export function BulkStep({ people, step, label, aiReady }: { people: { id: string; name: string }[]; step: 'request' | 'accept'; label: string; aiReady: boolean }) {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [phase, setPhase] = useState<'idle' | 'saving' | 'writing'>('idle')
  const [written, setWritten] = useState(0)
  const [toWrite, setToWrite] = useState(0)
  const [refreshing, refresh] = useRefresh()
  const busy = phase !== 'idle' || refreshing
  if (people.length < 2) return null

  async function go() {
    setPhase('saving')
    const res = await api<{ moved: string[]; failed: number }>('/api/leads/linkedin/steps', 'POST', { step, ids: [...picked].slice(0, 25) })
    if (!res.ok) { setPhase('idle'); return toast(res.message, 'error') }
    let note = `${res.data.moved.length} marked ${step === 'request' ? 'requested' : 'accepted'}${res.data.failed ? `, ${res.data.failed} couldn’t be` : ''}.`
    if (step === 'accept' && aiReady && res.data.moved.length) {
      setPhase('writing'); setToWrite(res.data.moved.length); setWritten(0)
      const r = await draftMany(res.data.moved, setWritten)
      note += r.failed ? ` Lincoln wrote ${res.data.moved.length - r.failed} first DMs; ${r.failed} still need one (${r.lastError}).` : ' Lincoln wrote their first DMs — they’re under Accepted.'
    }
    setPhase('idle')
    setPicked(new Set())
    toast(note, res.data.failed ? 'error' : 'success')
    refresh()
  }

  const all = picked.size === people.length
  return (
    <details className="card mb-3">
      <summary className="cursor-pointer text-sm font-medium">{label}</summary>
      <div className="mt-3 space-y-2">
        <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => setPicked(all ? new Set() : new Set(people.slice(0, 25).map((p) => p.id)))}>
          {all ? 'Untick all' : `Tick ${Math.min(people.length, 25)}`}
        </button>
        <ul className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
          {people.map((p) => (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={picked.has(p.id)} disabled={busy || (!picked.has(p.id) && picked.size >= 25)}
                  onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(p.id); else n.delete(p.id); setPicked(n) }} />
                <span className="truncate">{p.name}</span>
              </label>
            </li>
          ))}
        </ul>
        <button type="button" className="btn-primary btn-sm" disabled={busy || picked.size === 0} onClick={go}>
          {phase === 'saving' ? 'Saving…' : phase === 'writing' ? `Writing ${Math.min(written + 1, toWrite)} of ${toWrite}…`
            : `Mark ${picked.size || ''} ${step === 'request' ? 'requested' : 'accepted'}`.replace('  ', ' ')}
        </button>
      </div>
    </details>
  )
}

/**
 * Save the person's normal profile link once found with "Find on LinkedIn",
 * so every button opens their profile directly in any account.
 */
export function PublicUrlForm({ id, url }: { id: string; url: string }) {
  const { busy, run } = useAction()
  const [value, setValue] = useState(url)
  const [error, setError] = useState<string | null>(null)
  const fid = useId()
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const err = await run('save', `/api/leads/linkedin/${id}/profile`, 'POST', { url: value }, value ? 'Profile link saved' : 'Profile link removed')
    if (err) setError(err)
  }
  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-2 text-sm">
      <div className="min-w-0 flex-1">
        <label htmlFor={`${fid}-u`} className="label">Their profile link <span className="font-normal text-ink-soft">(optional — once found, buttons open it directly in any account)</span></label>
        <input id={`${fid}-u`} className="input" value={value} onChange={(e) => setValue(e.target.value)} maxLength={500}
          placeholder="https://www.linkedin.com/in/…" inputMode="url" autoComplete="off" disabled={busy} />
        {error && <p role="alert" className="field-error">{error}</p>}
      </div>
      <button type="submit" className="btn-secondary btn-sm" disabled={busy || value.trim() === url}>{busy ? 'Saving…' : 'Save link'}</button>
    </form>
  )
}
