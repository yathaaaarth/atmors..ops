// Live refresh on every page. Realtime is only a *signal*: on any permitted
// change we re-fetch from the server (router.refresh) — the client never
// applies a status from the event payload itself.
// Phones drop the socket when the screen sleeps and channels don't always
// rejoin, so we (re)subscribe with the current session, resubscribe on
// error/timeout with backoff, and re-fetch whenever the app returns, comes
// back online, or (re)joins — catching up on anything missed.
// Tags: FR-009 AC-08 (PRD §13 "Realtime events are a synchronization mechanism")
'use client'
import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { getBrowserClient } from '@/lib/supabase/browser'

export function RealtimeRefresh({ organizationId, userId }: { organizationId: string; userId: string }) {
  const router = useRouter()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const supabase = getBrowserClient()
    let channel: RealtimeChannel | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    let attempt = 0
    let stopped = false

    const refresh = () => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => router.refresh(), 300) // debounce bursts
    }

    async function connect() {
      if (stopped) return
      if (channel) { await supabase.removeChannel(channel); channel = null }
      // Join with the signed-in user's token so RLS lets their rows through.
      const { data } = await supabase.auth.getSession()
      if (data.session) await supabase.realtime.setAuth(data.session.access_token)
      channel = supabase
        .channel(`org-${organizationId}-${Date.now()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `organization_id=eq.${organizationId}` }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'help_requests', filter: `organization_id=eq.${organizationId}` }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'help_replies' }, refresh)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` }, refresh)
        .subscribe((status: string) => {
          if (status === 'SUBSCRIBED') { attempt = 0; refresh() } // catch up on anything missed
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (stopped || retry) return
            const wait = Math.min(30_000, 1000 * 2 ** attempt++)
            retry = setTimeout(() => { retry = null; void connect() }, wait)
          }
        })
    }
    void connect()

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      refresh()
      if (channel?.state !== 'joined') void connect()
    }
    const onOnline = () => { refresh(); void connect() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      stopped = true
      if (timer.current) clearTimeout(timer.current)
      if (retry) clearTimeout(retry)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [organizationId, userId, router])

  return null
}
