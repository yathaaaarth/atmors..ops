'use client'
// Record, move or cancel a booked meeting for a lead. Harvey can't see
// Calendly, so whoever gets the booking email notes it here.
// Tags: LEADS UX-CONFIRM
import { useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'

export function MeetingControl({ prospectId, meeting, compact = false }: {
  prospectId: string
  /** Current booking: id + the time as "YYYY-MM-DDTHH:mm" in the org's zone + a label. */
  meeting: { id: string; local: string; label: string; note: string } | null
  compact?: boolean
}) {
  const router = useRouter()
  const ref = useRef<HTMLDialogElement>(null)
  const fid = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true)
    setError(null)
    const res = await api('/api/leads/meetings', 'POST', { prospect_id: prospectId, start_local: String(f.get('start') ?? ''), note: String(f.get('note') ?? '') })
    setBusy(false)
    if (!res.ok) return setError(res.message)
    ref.current?.close()
    toast(meeting ? 'Meeting moved' : 'Meeting booked')
    router.refresh()
  }

  async function cancel() {
    if (!meeting) return
    setBusy(true)
    const res = await api(`/api/leads/meetings/${meeting.id}/cancel`, 'POST')
    setBusy(false)
    if (!res.ok) return setError(res.message)
    ref.current?.close()
    toast('Meeting cancelled')
    router.refresh()
  }

  return (
    <>
      <button type="button" className={compact ? 'btn-secondary btn-sm' : 'btn-secondary'} onClick={() => { setError(null); ref.current?.showModal() }}>
        {meeting ? 'Change meeting' : 'Mark meeting booked'}
      </button>
      <dialog ref={ref} aria-labelledby={`${fid}-h`} className="sheet">
        <form onSubmit={save} className="space-y-3 p-4">
          <h2 id={`${fid}-h`} className="h2">{meeting ? 'Change meeting' : 'Meeting booked'}</h2>
          <p className="muted">Harvey can&apos;t see Calendly. When a booking email arrives, note it here so everyone knows.</p>
          {meeting && <p className="text-sm">Booked for <b>{meeting.label}</b>.</p>}
          <div>
            <label htmlFor={`${fid}-t`} className="label">Date and time (your organization&apos;s time zone)</label>
            <input id={`${fid}-t`} name="start" type="datetime-local" className="input" defaultValue={meeting?.local} required />
          </div>
          <div>
            <label htmlFor={`${fid}-n`} className="label">Note (optional)</label>
            <input id={`${fid}-n`} name="note" className="input" maxLength={500} defaultValue={meeting?.note} placeholder="e.g. 20-min intro via Calendly" />
          </div>
          {error && <p role="alert" className="field-error">{error}</p>}
          <div className="sheet-actions">
            {meeting && <button type="button" className="btn-ghost text-danger sm:mr-auto" disabled={busy} onClick={cancel}>Cancel meeting</button>}
            <button type="button" className="btn-ghost" onClick={() => ref.current?.close()}>Close</button>
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}
