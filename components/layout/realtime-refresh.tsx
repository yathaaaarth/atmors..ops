// Live refresh on every page. Realtime is only a *signal*: on any permitted
// change we re-fetch from the server (router.refresh) — the client never
// applies a status from the event payload itself. Phones drop the socket in
// the background, so we also re-fetch when the app returns or goes online.
// Tags: FR-009 AC-08 (PRD §13 "Realtime events are a synchronization mechanism")
'use client'
import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { getBrowserClient } from '@/lib/supabase/browser'

export function RealtimeRefresh({ organizationId, userId }: { organizationId: string; userId: string }) {
  const router = useRouter()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const supabase = getBrowserClient()
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => router.refresh(), 400) // debounce bursts
    }
    const channel = supabase
      .channel(`org-${organizationId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `organization_id=eq.${organizationId}` }, refresh)
      // Help threads: new requests, replies, solved/reopened (RLS-scoped).
      .on('postgres_changes', { event: '*', schema: 'public', table: 'help_requests', filter: `organization_id=eq.${organizationId}` }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'help_replies' }, refresh)
      .subscribe() // notification inserts are handled (and refreshed) by NotificationPopups
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', refresh)
    return () => {
      if (timer.current) clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', refresh)
      void supabase.removeChannel(channel)
    }
  }, [organizationId, userId, router])

  return null
}
