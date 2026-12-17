'use client'
// "Run now": OPS can't reach the laptop, so this leaves a request the Scout
// script picks up within 30 s. Searches run slowly on purpose (a pause between
// each), so we re-check the page for up to 5 minutes.  Tags: LEADS UX-STATES
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'
import { useRefresh } from '@/lib/client/use-refresh'

const GIVE_UP_MS = 5 * 60_000
const CHECK_MS = 5_000

export function ScoutRunNow({ lastRunAt }: { lastRunAt: string | null }) {
  const [, refresh] = useRefresh()
  const [waitingSince, setWaitingSince] = useState<number | null>(null)
  const [asking, setAsking] = useState(false)
  const lastSeen = useRef(lastRunAt)

  useEffect(() => {
    if (waitingSince !== null && lastRunAt && lastRunAt !== lastSeen.current) {
      setWaitingSince(null)
      toast('Scout finished a run')
    }
    lastSeen.current = lastRunAt
  }, [lastRunAt, waitingSince])

  useEffect(() => {
    if (waitingSince === null) return
    const id = setInterval(() => {
      if (Date.now() - waitingSince > GIVE_UP_MS) {
        setWaitingSince(null)
        toast('The Scout laptop didn’t finish a run in 5 minutes. It may be asleep or offline, or still working through many searches.', 'error')
      } else refresh()
    }, CHECK_MS)
    return () => clearInterval(id)
  }, [waitingSince, refresh])

  const busy = asking || waitingSince !== null
  return (
    <button type="button" className="btn-secondary btn-sm" disabled={busy} aria-busy={busy} onClick={async () => {
      setAsking(true)
      const res = await api('/api/leads/scout/run', 'POST')
      setAsking(false)
      if (!res.ok) return toast(res.message, 'error')
      lastSeen.current = lastRunAt
      setWaitingSince(Date.now())
    }}>
      {busy ? 'Running…' : 'Run now'}
    </button>
  )
}
