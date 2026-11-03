// Pop-up notifications for every signed-in user, on every page.
//  * In-app toast for each new notification (realtime INSERT, RLS-scoped to the
//    recipient — users can only ever receive their own rows).
//  * Optional system notification when the tab is hidden, after the user
//    grants browser permission (one click, remembered per browser).
//  * With permission granted, the device is also registered for Web Push so
//    alerts arrive when the app is closed (sent by lib/notifications/worker).
// Realtime is only a signal: the toast shows the stored notification; task state
// is still re-read from the server via router.refresh().
// Tags: FR-008 FR-009 AC-07 AC-08 (PRD §13 "Respect browser/device permissions")
'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { NOTIFICATION_EVENT, type NotificationRow } from './realtime-refresh'
import { api } from '@/lib/client/api'
import { showNavProgress } from '@/lib/client/nav'
import { describeNotification } from '@/lib/notifications/format'
import { forgetPush, pushSupported, syncPush } from '@/lib/client/push'
import { isIOS, isInstalled } from './install-app'
import { IconBell, IconCalendar, IconCheck, IconClose } from '@/components/ui/icons'
import { Swipeable } from '@/components/ui/swipe'

type Row = NotificationRow
type Toast = { id: string; title: string; detail: string | null; href: string; highlight?: boolean }

const DISMISS_KEY = 'ot:desktop-prompt-dismissed'
const PROMPT_SNOOZE_MS = 3 * 24 * 3600 * 1000
const MAX_TOASTS = 4
const TOAST_MS = 9000

function toToast(n: Row): Toast {
  return { id: n.id, ...describeNotification(n) }
}

function desktopSupported() {
  return typeof window !== 'undefined' && 'Notification' in window
}

async function showDesktop(t: Toast) {
  if (!desktopSupported() || Notification.permission !== 'granted') return
  const options: NotificationOptions = { body: t.detail ?? '', tag: t.id, data: { url: t.href }, icon: '/icons/192.png', requireInteraction: !!t.highlight }
  try {
    // Service worker route works on Android Chrome; `new Notification` works on desktop.
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : undefined
    if (reg) return void (await reg.showNotification(t.title, options))
    const n = new Notification(t.title, options)
    n.onclick = () => { window.focus(); window.location.assign(t.href); n.close() }
  } catch {
    // Some browsers block notifications in certain contexts; the in-app toast still shows.
  }
}

export function NotificationPopups({ vapidKey }: { vapidKey: string | null }) {
  const router = useRouter()
  const [toasts, setToasts] = useState<Toast[]>([])
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported')
  const [promptHidden, setPromptHidden] = useState(true)
  const seen = useRef(new Set<string>())

  const dismiss = useCallback((id: string) => setToasts((ts) => ts.filter((t) => t.id !== id)), [])

  useEffect(() => {
    if (!desktopSupported()) return
    setPermission(Notification.permission)
    // "Not now" hides the prompt for a few days, not forever: without it this
    // person only gets alerts while the app is open.
    try { setPromptHidden(Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < PROMPT_SNOOZE_MS) } catch { setPromptHidden(false) }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {})
    // Keep this device registered for push (new sign-in, rotated keys, pruned device).
    void syncPush(vapidKey)
  }, [vapidKey])

  // New notifications arrive through the app's one realtime channel
  // (RealtimeRefresh), including ones fetched after a dropped connection.
  useEffect(() => {
    const onNotification = (e: Event) => {
      const row = (e as CustomEvent<Row>).detail
      if (!row?.id || seen.current.has(row.id)) return
      seen.current.add(row.id)
      const t = toToast(row)
      setToasts((ts) => [t, ...ts.filter((x) => x.id !== t.id)].slice(0, MAX_TOASTS))
      if (!t.highlight) setTimeout(() => dismiss(t.id), TOAST_MS) // meetings stay until dismissed
      // Seen here if the app is on screen, or a system pop-up can show it (no email fallback then).
      if (document.visibilityState === 'visible' || (desktopSupported() && Notification.permission === 'granted')) {
        void api('/api/push/ack', 'POST', { ids: [row.id] })
      }
      if (document.visibilityState === 'hidden') void showDesktop(t)
    }
    window.addEventListener(NOTIFICATION_EVENT, onNotification)
    return () => window.removeEventListener(NOTIFICATION_EVENT, onNotification)
  }, [dismiss])

  async function open(t: Toast) {
    dismiss(t.id)
    showNavProgress() // feedback at once, while it's marked read
    await api(`/api/notifications/${t.id}/read`)
    router.push(t.href) // loads the page fresh (and the unread badge with it)
  }

  async function enableDesktop() {
    if (!desktopSupported()) return
    const p = await Notification.requestPermission()
    setPermission(p)
    if (p === 'granted') {
      await syncPush(vapidKey)
      void showDesktop({ id: 'welcome', title: 'Pop-ups are on', detail: 'You’ll get Atmors Ops alerts on this device, even when the app is closed.', href: '/notifications' })
    }
  }

  function hidePrompt() {
    setPromptHidden(true)
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())) } catch {}
  }

  return (
    <>
      <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-end gap-2 md:inset-x-auto md:right-4 md:bottom-4 md:w-96">
        {toasts.map((t) => (
          <div key={t.id} role="status" className={`rise-in pointer-events-auto w-full overflow-hidden rounded-xl border shadow-lg ${t.highlight ? 'border-info-line border-l-4 border-l-info bg-info-soft' : 'border-line bg-surface'}`}>
            <Swipeable onSwipe={() => dismiss(t.id)} label="Dismiss" danger={false}>
            <div className="flex items-start gap-2.5 p-3">
              {t.highlight
                ? <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-info text-surface"><IconCalendar className="size-4" /></span>
                : <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-canvas text-ink-soft"><IconBell className="size-4" /></span>}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t.title}</p>
                {t.detail && <p className="mt-0.5 line-clamp-2 break-words text-sm text-ink-soft">{t.detail}</p>}
                <button className="link mt-1 text-sm" onClick={() => open(t)}>Open</button>
              </div>
              <button className="icon-btn size-8" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}><IconClose className="size-4" /></button>
            </div>
            </Swipeable>
          </div>
        ))}
        {permission === 'default' && !promptHidden && (
          <div role="region" aria-label="Desktop notifications" className="rise-in pointer-events-auto w-full rounded-xl border border-line bg-surface p-3 shadow-lg">
            <p className="text-sm font-medium">Get alerts on this device, even when the app is closed?</p>
            <p className="hint">You’ll be alerted when work is assigned, submitted, approved or sent back.</p>
            <div className="mt-2 flex gap-2">
              <button className="btn-primary btn-sm" onClick={enableDesktop}>Turn on</button>
              <button className="btn-ghost btn-sm" onClick={hidePrompt}>Not now</button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

/** Settings control: shows current state, (re)enables pop-ups + push, sends a test. */
export function DesktopNotificationSetting({ vapidKey }: { vapidKey: string | null }) {
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported')
  const [device, setDevice] = useState<'ios' | 'ios-app' | 'other'>('other')
  const [push, setPush] = useState<'checking' | 'on' | 'off'>('checking')
  const [test, setTest] = useState<string | null>(null)
  useEffect(() => {
    if (desktopSupported()) setPermission(Notification.permission)
    if (isIOS()) setDevice(isInstalled() ? 'ios-app' : 'ios')
    void syncPush(vapidKey).then((ok) => setPush(ok ? 'on' : 'off'))
  }, [vapidKey])

  async function turnOn() {
    const p = await Notification.requestPermission()
    setPermission(p)
    if (p === 'granted') setPush((await syncPush(vapidKey)) ? 'on' : 'off')
  }

  async function sendTest() {
    setTest('Sending…')
    const r = await api<{ sent: number; devices: number }>('/api/push/test')
    setTest(r.ok ? `Sent to ${r.data.sent} of ${r.data.devices} device${r.data.devices === 1 ? '' : 's'}. Close the app to see it arrive.` : r.message)
  }

  if (permission === 'unsupported') {
    if (device === 'ios') {
      return <p className="text-sm">On iPhone and iPad, pop-ups work once Ops Tracker is added to your Home Screen (see <a className="link" href="#install">Install on your phone</a>). Open it from there and come back here.</p>
    }
    return <p className="muted">This browser doesn’t support system pop-ups. In-app pop-ups still appear while the app is open, and you’ll get emails instead.</p>
  }
  if (permission === 'granted') {
    return (
      <div className="space-y-2 text-sm">
        <p className="flex items-center gap-2"><IconCheck className="size-4 text-success" />Pop-ups are on for this {device === 'other' ? 'browser' : 'device'}.</p>
        {push === 'on' && <p className="flex items-center gap-2"><IconCheck className="size-4 text-success" />Alerts also arrive when the app is closed.</p>}
        {push === 'off' && (
          <p className="text-ink-soft">
            {!pushSupported() ? 'This browser can only show pop-ups while the app is open — you’ll get emails for the rest.'
              : !vapidKey ? 'Closed-app alerts aren’t set up on the server yet.'
              : 'Couldn’t register this device for closed-app alerts. Reload and try again.'}
          </p>
        )}
        {push === 'on' && (
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-secondary" onClick={sendTest}>Send a test</button>
            {test && <span role="status" className="text-ink-soft">{test}</span>}
          </div>
        )}
      </div>
    )
  }
  if (permission === 'denied') {
    const how = device !== 'other'
      ? 'open the iPhone Settings app → Notifications → Ops Tracker → Allow Notifications.'
      : 'tap the lock/site icon next to the address bar (on Android: ⋮ → Settings → Site settings) → Notifications → Allow, then reload.'
    return <p className="text-sm">Pop-ups are <strong>blocked</strong>. To allow them, {how}</p>
  }
  return (
    <button className="btn-secondary" onClick={turnOn}>
      Turn on pop-ups
    </button>
  )
}

/** Sign-out that first stops pushes to this device for the departing user. */
export function SignOutButton({ className }: { className: string }) {
  const [busy, setBusy] = useState(false)
  return (
    <form
      action="/auth/signout"
      method="post"
      onSubmit={async (e) => {
        if (busy) return
        e.preventDefault()
        const form = e.currentTarget
        setBusy(true)
        await forgetPush()
        form.submit()
      }}
    >
      <button className={className} disabled={busy}>{busy ? 'Signing out…' : 'Sign out'}</button>
    </form>
  )
}
