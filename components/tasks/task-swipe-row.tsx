// Swipe a finished task: right → delete from lists (with Undo; approved or
// cancelled), left → reopen (approved only; asks where it goes back to and
// why — required by the database). Admin-only; the server re-checks both.  Tags: FR-013 UX-RESPONSIVE
'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'
import { Swipeable } from '@/components/ui/swipe'
import { Notice } from '@/components/ui/states'

export function TaskSwipeRow({ id, title, enabled, canReopen = true, as = 'div', className = '', children }: {
  id: string
  title: string
  enabled: boolean
  canReopen?: boolean
  as?: 'div' | 'li'
  className?: string
  children: React.ReactNode
}) {
  const router = useRouter()
  const dialog = useRef<HTMLDialogElement>(null)
  const [deleted, setDeleted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const Tag = as

  if (!enabled) return <Tag className={className}>{children}</Tag>

  async function remove() {
    setDeleted(true)
    const r = await api(`/api/tasks/${id}/archive`)
    if (!r.ok) { setDeleted(false); return }
    timer.current = setTimeout(() => router.refresh(), 6000)
  }
  async function undo() {
    if (timer.current) clearTimeout(timer.current)
    const r = await api(`/api/tasks/${id}/restore`)
    if (r.ok) { setDeleted(false); router.refresh() }
  }

  if (deleted) {
    return (
      <Tag className={`rise-in flex items-center justify-between gap-3 px-4 py-3 text-sm text-ink-soft ${className}`}>
        <span className="min-w-0 truncate">Deleted “{title}”</span>
        <button type="button" className="btn-ghost btn-sm shrink-0 font-semibold text-brand" onClick={undo}>Undo</button>
      </Tag>
    )
  }

  return (
    <>
      <Swipeable
        as={as}
        className={className}
        right={{ label: 'Delete', tone: 'danger', onSwipe: remove }}
        left={canReopen ? { label: 'Reopen', tone: 'info', slideOut: false, onSwipe: () => { setError(null); dialog.current?.showModal() } } : null}
      >
        {children}
      </Swipeable>
      {mounted && createPortal(
      // Rendered at <body> level: a <dialog> can't sit inside a <ul>/<table> row.
      <dialog ref={dialog} aria-labelledby={`reopen-${id}`} className="sheet" onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close() }}>
        <form
          className="space-y-4 p-5"
          onSubmit={async (e) => {
            e.preventDefault()
            const fd = new FormData(e.currentTarget)
            setBusy(true)
            const r = await api(`/api/tasks/${id}/reopen`, 'POST', { target: fd.get('target'), reason: fd.get('reason') }, { idempotent: true })
            setBusy(false)
            if (!r.ok) return setError(r.details?.[0]?.message ?? r.message)
            dialog.current?.close()
            router.refresh()
          }}
        >
          <div>
            <h2 id={`reopen-${id}`} className="h2">Reopen “{title}”?</h2>
            <p className="muted mt-1">Clears the approval. The reason and previous approver stay in the history.</p>
          </div>
          <div>
            <label htmlFor={`rt-${id}`} className="label">Return to</label>
            <select id={`rt-${id}`} name="target" className="input" defaultValue="changes_requested">
              <option value="changes_requested">Changes requested</option>
              <option value="in_progress">In progress</option>
            </select>
          </div>
          <div>
            <label htmlFor={`rr-${id}`} className="label">Reason</label>
            <textarea id={`rr-${id}`} name="reason" required rows={3} maxLength={2000} className="input" />
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="sheet-actions">
            <button type="button" className="btn-ghost" onClick={() => dialog.current?.close()}>Cancel</button>
            <button className="btn-primary" disabled={busy}>{busy ? 'Reopening…' : 'Reopen'}</button>
          </div>
        </form>
      </dialog>,
      document.body)}
    </>
  )
}
