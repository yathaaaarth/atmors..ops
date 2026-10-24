// Pop-up notifications for every signed-in user, on every page.
//  * In-app toast for each new notification (realtime INSERT, RLS-scoped to the
//    recipient — users can only ever receive their own rows).
//  * Optional desktop/system notification when the tab is hidden, after the user
//    grants browser permission (one click, remembered per browser).
// Realtime is only a signal: the toast shows the stored notification; task state
// is still re-read from the server via router.refresh().
// Tags: FR-008 FR-009 AC-07 AC-08 (PRD §13 "Respect browser/device permissions")
'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getBrowserClient } from '@/lib/supabase/browser'
import { api } from '@/lib/client/api'
import { NOTIFICATION_LABEL } from '@/lib/tasks/labels'
import { isIOS, isInstalled } from './install-app'

type Row = { id: string; type: string; task_id: string | null; payload: Record<string, unknown>; created_at: string }
type Toast = { id: string; title: string; detail: string | null; href: string }

const DISMISS_KEY = 'ot:desktop-prompt-dismissed'
const MAX_TOASTS = 4
const TOAST_MS = 9000

function hrefFor(n: Row) {
  if (n.task_id) return `/tasks/${n.task_id}`
  const d = n.payload.report_date
  return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? `/reports/${d}` : '/notifications'
}

function toToast(n: Row): Toast {
  const title = NOTIFICATION_LABEL[n.type] ?? 'New notification'
  const task = typeof n.payload.title === 'string' ? n.payload.title : null
  const feedback = typeof n.payload.feedback === 'string' ? n.payload.feedback : null
  return { id: n.id, title, detail: feedback ? `${task ?? ''}${task ? ' — ' : ''}“${feedback.slice(0, 140)}”` : task, href: hrefFor(n) }
}

function desktopSupported() {
  return typeof window !== 'undefined' && 'Notification' in window
}

async function showDesktop(t: Toast) {
  if (!desktopSupported() || Notification.permission !== 'granted') return
  const options: NotificationOptions = { body: t.detail ?? '', tag: t.id, data: { url: t.href }, icon: '/icon.svg' }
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

export function NotificationPopups({ userId }: { userId: string }) {
  const router = useRouter()
  const [toasts, setToasts] = useState<Toast[]>([])
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported')
  const [promptHidden, setPromptHidden] = useState(true)
  const seen = useRef(new Set<string>())

  const dismiss = useCallback((id: string) => setToasts((ts) => ts.filter((t) => t.id !== id)), [])

  useEffect(() => {
    if (!desktopSupported()) return
    setPermission(Notification.permission)
    try { setPromptHidden(localStorage.getItem(DISMISS_KEY) === '1') } catch { setPromptHidden(false) }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {})
  }, [])

  useEffect(() => {
    const supabase = getBrowserClient()
    const channel = supabase
      .channel(`popups-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` }, (msg: { new: unknown }) => {
        const row = msg.new as Row
        if (!row?.id || seen.current.has(row.id)) return
        seen.current.add(row.id)
        const t = toToast(row)
        setToasts((ts) => [t, ...ts].slice(0, MAX_TOASTS))
        setTimeout(() => dismiss(t.id), TOAST_MS)
        if (document.visibilityState === 'hidden') void showDesktop(t)
        router.refresh() // unread badge + lists
      })
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [userId, router, dismiss])

  async function open(t: Toast) {
    dismiss(t.id)
    await api(`/api/notifications/${t.id}/read`)
    router.push(t.href)
    router.refresh()
  }

  async function enableDesktop() {
    if (!desktopSupported()) return
    const p = await Notification.requestPermission()
    setPermission(p)
    if (p === 'granted') {
      void showDesktop({ id: 'welcome', title: 'Pop-ups are on', detail: 'You’ll see Atmors Ops alerts even when the app is in the background.', href: '/notifications' })
    }
  }

  function hidePrompt() {
    setPromptHidden(true)
    try { localStorage.setItem(DISMISS_KEY, '1') } catch {}
  }

  return (
    <>
      <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-end gap-2 md:inset-x-auto md:right-4 md:bottom-4 md:w-96">
        {toasts.map((t) => (
          <div key={t.id} role="status" className="pointer-events-auto w-full rounded-xl border border-line bg-surface p-3 shadow-lg">
            <div className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-0.5">🔔</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t.title}</p>
                {t.detail && <p className="mt-0.5 line-clamp-2 break-words text-sm text-ink-soft">{t.detail}</p>}
                <button className="link mt-1 text-sm" onClick={() => open(t)}>Open</button>
              </div>
              <button className="btn-ghost min-h-10 md:min-h-8 px-2 py-1" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}>✕</button>
            </div>
          </div>
        ))}
        {permission === 'default' && !promptHidden && (
          <div role="region" aria-label="Desktop notifications" className="pointer-events-auto w-full rounded-xl border border-brand/40 bg-surface p-3 shadow-lg">
            <p className="text-sm font-medium">Get pop-ups when the app is in the background?</p>
            <p className="hint">You’ll be alerted when work is assigned, submitted, approved or sent back.</p>
            <div className="mt-2 flex gap-2">
              <button className="btn-primary min-h-10 md:min-h-8 px-3 py-1" onClick={enableDesktop}>Turn on</button>
              <button className="btn-ghost min-h-10 md:min-h-8 px-3 py-1" onClick={hidePrompt}>Not now</button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

/** Settings control: shows current state and lets the user (re)enable pop-ups. */
export function DesktopNotificationSetting() {
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported')
  const [device, setDevice] = useState<'ios' | 'ios-app' | 'other'>('other')
  useEffect(() => {
    if (desktopSupported()) setPermission(Notification.permission)
    if (isIOS()) setDevice(isInstalled() ? 'ios-app' : 'ios')
  }, [])
  if (permission === 'unsupported') {
    if (device === 'ios') {
      return <p className="text-sm">On iPhone and iPad, pop-ups work once Ops Tracker is added to your Home Screen (see <a className="link" href="#install">Install on your phone</a>). Open it from there and come back here.</p>
    }
    return <p className="muted">This browser doesn’t support system pop-ups. In-app pop-ups still appear while the app is open.</p>
  }
  if (permission === 'granted') return <p className="text-sm">✓ Pop-ups are <strong>on</strong> for this {device === 'other' ? 'browser' : 'device'}.</p>
  if (permission === 'denied') {
    const how = device !== 'other'
      ? 'open the iPhone Settings app → Notifications → Ops Tracker → Allow Notifications.'
      : 'tap the lock/site icon next to the address bar (on Android: ⋮ → Settings → Site settings) → Notifications → Allow, then reload.'
    return <p className="text-sm">Pop-ups are <strong>blocked</strong>. To allow them, {how}</p>
  }
  return (
    <button className="btn-secondary" onClick={async () => setPermission(await Notification.requestPermission())}>
      Turn on pop-ups
    </button>
  )
}
