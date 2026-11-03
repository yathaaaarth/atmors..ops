'use client'
// Meetings interactions: sync now, pick a day, mark a past meeting's outcome.
// The database re-checks every permission.  Tags: MEETINGS
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'

export function SyncNowButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={async () => {
      setBusy(true)
      const res = await api<{ skipped?: string; new?: number }>('/api/meetings/sync', 'POST')
      setBusy(false)
      if (!res.ok) return toast(res.message, 'error')
      if (res.data.skipped) return toast(res.data.skipped, 'error')
      toast(res.data.new ? `${res.data.new} new ${res.data.new === 1 ? 'booking' : 'bookings'}` : 'Up to date')
      router.refresh()
    }}>{busy ? 'Syncing…' : 'Sync now'}</button>
  )
}

export function LinkCalendlyButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <button type="button" className="btn-primary" disabled={busy} onClick={async () => {
      setBusy(true)
      const res = await api<{ ok: boolean; skipped?: string; error?: string }>('/api/meetings/link', 'POST')
      setBusy(false)
      if (!res.ok) return toast(res.message, 'error')
      toast(res.data.skipped ? `Linked. ${res.data.skipped}.` : 'Calendly linked and synced')
      router.refresh()
    }}>{busy ? 'Linking…' : 'Use Calendly for this organization'}</button>
  )
}

export function DayPicker({ date }: { date: string }) {
  const router = useRouter()
  return (
    <input
      type="date"
      aria-label="Pick a day"
      className="input w-auto min-h-9 py-1 md:min-h-8"
      value={date}
      onChange={(e) => /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && router.push(`/meetings?date=${e.target.value}`)}
    />
  )
}

export function OutcomeButtons({ id, outcome }: { id: string; outcome: 'held' | 'no_show' | null }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  async function set(next: 'held' | 'no_show' | null) {
    setBusy(true)
    const res = await api(`/api/meetings/${id}/outcome`, 'POST', { outcome: next })
    setBusy(false)
    if (!res.ok) return toast(res.message, 'error')
    router.refresh()
  }
  const btn = (v: 'held' | 'no_show', label: string) => (
    <button type="button" disabled={busy} aria-pressed={outcome === v}
      className={`btn-sm ${outcome === v ? 'btn-primary' : 'btn-secondary'}`}
      onClick={() => set(outcome === v ? null : v)}>{label}</button>
  )
  return <div className="flex gap-2">{btn('held', 'Held')}{btn('no_show', 'No-show')}</div>
}
