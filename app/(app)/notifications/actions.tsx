'use client'
// Tags: FR-008
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'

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
    <button className="btn-secondary" onClick={async () => { await api('/api/notifications/read-all'); router.refresh() }}>
      Mark all as read
    </button>
  )
}

export function DeleteNotification({ id }: { id: string }) {
  const router = useRouter()
  return (
    <button
      className="btn-ghost min-h-10 md:min-h-8 px-2 py-1 text-danger"
      aria-label="Delete notification"
      onClick={async () => { await api(`/api/notifications/${id}/delete`); router.refresh() }}
    >
      🗑<span className="sr-only md:not-sr-only md:ml-1">Delete</span>
    </button>
  )
}

export function DeleteAllRead() {
  const router = useRouter()
  return (
    <button className="btn-ghost text-danger" onClick={async () => { await api('/api/notifications/delete-read'); router.refresh() }}>
      Delete all read
    </button>
  )
}
