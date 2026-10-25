// Settings: which phones/computers receive your alerts, with "This device",
// Remove, and — on computers — what keeps alerts coming with the app closed.
// Tags: FR-008
'use client'
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/client/api'
import { currentEndpoint, deviceLabel, forgetPush, pushSupported, syncPush } from '@/lib/client/push'
import { IconAlert, IconCheck, IconMonitor } from '@/components/ui/icons'

type Device = { endpoint: string; device: string | null; created_at: string; last_seen_at: string }

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function PushDevices({ vapidKey }: { vapidKey: string | null }) {
  const [devices, setDevices] = useState<Device[] | null>(null)
  const [mine, setMine] = useState<string | null>(null)
  const [computer, setComputer] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch('/api/push/subscriptions', { credentials: 'same-origin' }).catch(() => null)
    const json = res?.ok ? ((await res.json()) as { data: Device[] }) : null
    setDevices(json?.data ?? [])
    setMine(await currentEndpoint().catch(() => null))
  }, [])

  useEffect(() => {
    setComputer(!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    void load()
  }, [load])

  if (devices === null) return null
  const registered = !!mine && devices.some((d) => d.endpoint === mine)
  const canRegister = !!vapidKey && pushSupported() && typeof Notification !== 'undefined' && Notification.permission === 'granted'

  return (
    <div className="mt-5 space-y-4 border-t border-line pt-4">
      <div>
        <h3 className="text-sm font-semibold">Devices that get your alerts</h3>
        <p className="hint">Turn on pop-ups on each phone and computer you use.</p>
      </div>

      {!registered && canRegister && (
        <div className="tone-warn flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <span className="flex items-center gap-2"><IconAlert className="size-4 shrink-0" />This {computer ? 'computer' : 'device'} isn’t receiving alerts yet.</span>
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={async () => { setBusy(true); await syncPush(vapidKey); await load(); setBusy(false) }}>
            Register {deviceLabel()}
          </button>
        </div>
      )}

      {devices.length === 0 ? (
        <p className="muted">No devices yet.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {devices.map((d) => {
            const isThis = d.endpoint === mine
            return (
              <li key={d.endpoint} className="flex items-center gap-3 px-3 py-2.5">
                <IconMonitor className="size-4 shrink-0 text-ink-soft" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {d.device ?? 'Unnamed device'}
                    {isThis && <span className="ml-2 rounded-md bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-ink-soft ring-1 ring-line">This device</span>}
                  </span>
                  <span className="block text-xs text-ink-soft">Last active {when(d.last_seen_at)}</span>
                </span>
                <button
                  type="button"
                  className="btn-ghost btn-sm hover:text-danger"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true)
                    if (isThis) await forgetPush()
                    else await api('/api/push/subscriptions', 'DELETE', { endpoint: d.endpoint })
                    await load()
                    setBusy(false)
                  }}
                >
                  Remove
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {computer && (
        <div className="rounded-lg bg-canvas px-3 py-3 text-sm">
          <p className="mb-2 font-medium">Getting alerts on a computer while the app is closed</p>
          <ol className="list-decimal space-y-1.5 pl-5 text-ink-soft">
            <li>
              Chrome must be allowed to run in the background: open <code className="rounded bg-surface px-1 py-0.5 text-[12px] text-ink ring-1 ring-line">chrome://settings/system</code> in
              the address bar and turn on <strong className="text-ink">“Continue running background apps when Google Chrome is closed”</strong>. (Edge: <code className="rounded bg-surface px-1 py-0.5 text-[12px] text-ink ring-1 ring-line">edge://settings/system</code> → “Continue running background extensions and apps”.)
            </li>
            <li>Windows: <strong className="text-ink">Settings → System → Notifications</strong> → make sure notifications and <strong className="text-ink">Google Chrome</strong> are on, and <strong className="text-ink">Do not disturb</strong> is off.</li>
            <li>If the computer was off or asleep, alerts from the last 24 hours arrive when it wakes up.</li>
          </ol>
          {registered && <p className="mt-2 flex items-center gap-2 text-success"><IconCheck className="size-4" />This computer is registered.</p>}
        </div>
      )}
    </div>
  )
}
