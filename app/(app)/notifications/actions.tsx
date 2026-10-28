'use client'
// Tags: FR-008
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'
import { IconTrash } from '@/components/ui/icons'
import { Swipeable } from '@/components/ui/swipe'

export function OpenNotification({ id, href, unread }: { id: string; href: string; unread: boolean }) {
  const router = useRouter()
  return (
    <button
      className="btn-secondary min-h-10 md:min-h-8 px-3 py-1"
      onClick={async () => {
        if (unread) await api(`/api/notifications/${id}/read`)
        router.push(href)
        router.refresh()
      }}
    >
      Open
    </button>
  )
}

export function MarkAllRead() {
  const router = useRouter()
  return (
    <button className="btn-secondary" onClick={async () => { const r = await api('/api/notifications/read-all'); toast(r.ok ? 'All marked as read' : r.message, r.ok ? 'success' : 'error'); router.refresh() }}>
      Mark all as read
    </button>
  )
}

/** One notification: swipe sideways (or tap the bin) to delete, with Undo. */
export function NotificationRow({ id, unread, highlight = false, children }: { id: string; unread: boolean; highlight?: boolean; children: React.ReactNode }) {
  const router = useRouter()
  const [deleted, setDeleted] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  async function remove() {
    setDeleted(true)
    const r = await api(`/api/notifications/${id}/delete`)
    if (!r.ok) return setDeleted(false)
    timer.current = setTimeout(() => router.refresh(), 6000) // drop the Undo row after a moment
  }
  async function undo() {
    if (timer.current) clearTimeout(timer.current)
    const r = await api(`/api/notifications/${id}/restore`)
    if (r.ok) { setDeleted(false); router.refresh() }
  }

  if (deleted) {
    return (
      <li className="rise-in flex items-center justify-between gap-3 px-5 py-3 text-sm text-ink-soft">
        Notification deleted
        <button type="button" className="btn-ghost btn-sm font-semibold text-brand" onClick={undo}>Undo</button>
      </li>
    )
  }
  return (
    <li>
      <Swipeable onSwipe={remove} label="Delete">
        <div className={`relative flex flex-wrap items-start justify-between gap-2 p-3 pl-5 ${highlight ? 'border-l-4 border-info bg-info-soft' : unread ? 'bg-info-soft/40' : ''}`}>
          {unread && <span className="absolute top-[1.15rem] left-2 size-1.5 rounded-full bg-info" aria-label="Unread" />}
          {children}
          <button type="button" className="icon-btn hover:text-danger" aria-label="Delete notification" title="Delete" onClick={remove}>
            <IconTrash className="size-4" />
          </button>
        </div>
      </Swipeable>
    </li>
  )
}

export function DeleteAllRead() {
  const router = useRouter()
  return (
    <button className="btn-ghost text-danger" onClick={async () => { const r = await api('/api/notifications/delete-read'); toast(r.ok ? 'Read notifications deleted' : r.message, r.ok ? 'success' : 'error'); router.refresh() }}>
      Delete all read
    </button>
  )
}
