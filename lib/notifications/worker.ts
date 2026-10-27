// Outbox worker: reminders + external delivery (Web Push, email) with retries.
// External delivery never affects task state — the task change was already
// committed together with the in-app notification and delivery intent.
// Runs right after each mutating API request (see lib/api/handler.ts) and on
// the scheduled cron as a safety net for retries.
// Tags: FR-008 FR-015 §13 Delivery design, §16 Reliability
import 'server-only'
import { createHmac } from 'node:crypto'
import webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'
import { serverEnv } from '@/lib/server-env'
import { describeNotification } from '@/lib/notifications/format'

type Claimed = {
  delivery_id: string
  channel: 'email' | 'push'
  attempt_count: number
  recipient_id: string
  recipient_email: string
  notification_id: string
  notification_type: string
  payload: Record<string, unknown>
  task_id: string | null
}
type Admin = ReturnType<typeof createAdminClient>
type Env = ReturnType<typeof serverEnv>

// Look-ahead must cover the gap between cron runs. Vercel Hobby allows one
// run per day (vercel.json: 03:30 UTC = 09:00 IST), so remind 24h ahead; on a
// 5-minute schedule set REMINDER_WINDOW_MINUTES=120.
const REMINDER_WINDOW_MINUTES = Number(process.env.REMINDER_WINDOW_MINUTES) || 24 * 60

export async function runNotificationJobs() {
  const admin = createAdminClient()
  const reminders = await admin.rpc('enqueue_deadline_reminders', { p_window_minutes: REMINDER_WINDOW_MINUTES })
  if (reminders.error) throw new Error(`enqueue_deadline_reminders failed: ${reminders.error.code}`)
  return { reminders: reminders.data as number, ...(await deliverPending(admin)) }
}

/** Channels this deployment can actually send; others stay queued (durable). */
export function configuredChannels(env: Env) {
  const channels: ('push' | 'email')[] = []
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT) channels.push('push')
  if ((env.RESEND_API_KEY && env.EMAIL_FROM) || (env.NOTIFICATION_WEBHOOK_URL && env.NOTIFICATION_WEBHOOK_SECRET)) channels.push('email')
  return channels
}

export async function deliverPending(admin: Admin = createAdminClient()) {
  const env = serverEnv()
  const channels = configuredChannels(env)
  if (channels.length === 0) return { delivered: 0, failed: 0, skipped: 'no provider configured' }
  if (channels.includes('push')) webpush.setVapidDetails(env.VAPID_SUBJECT!, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!)

  const claimed = await admin.rpc('claim_notification_deliveries', { p_limit: 25, p_channels: channels })
  if (claimed.error) throw new Error(`claim_notification_deliveries failed: ${claimed.error.code}`)

  let delivered = 0
  let failed = 0
  for (const d of (claimed.data ?? []) as Claimed[]) {
    let error: string | null
    try {
      error = d.channel === 'push' ? await sendPush(admin, d) : await sendEmail(env, d)
    } catch (e) {
      error = (e as Error).name === 'TimeoutError' ? 'timeout' : 'network error'
    }
    await admin.rpc('complete_notification_delivery', { p_delivery_id: d.delivery_id, p_ok: error === null, p_error: error })
    if (error === null) delivered++
    else failed++
  }
  return { delivered, failed }
}

/** Push to every device of the recipient. Returns null on success, else an error string. */
async function sendPush(admin: Admin, d: Claimed): Promise<string | null> {
  const targets = await admin.rpc('push_targets', { p_user: d.recipient_id })
  if (targets.error) return `push_targets ${targets.error.code}`
  const view = describeNotification({ type: d.notification_type, task_id: d.task_id, payload: d.payload })
  // Encrypted end-to-end to the device (RFC 8291); the push service can't read it.
  const body = JSON.stringify({ title: view.highlight ? `📅 ${view.title}` : view.title, body: view.detail ?? '', url: view.href, tag: d.notification_id, sticky: view.highlight })
  let sent = 0
  let lastError: string | null = null
  for (const t of (targets.data ?? []) as { endpoint: string; p256dh: string; auth: string }[]) {
    try {
      await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, body, { TTL: 24 * 3600, urgency: 'high', timeout: 10_000 })
      sent++
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      // 404/410: the browser unsubscribed or the app was removed — forget the device.
      if (status === 404 || status === 410) await admin.rpc('remove_push_endpoint', { p_endpoint: t.endpoint })
      else lastError = status ? `push HTTP ${status}` : 'push network error'
    }
  }
  // Delivered if any device got it, or if there was nothing left to retry.
  return sent > 0 || lastError === null ? null : lastError
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

async function sendEmail(env: Env, d: Claimed): Promise<string | null> {
  // No emoji in the subject: it nudges spam filters (push keeps the 📅).
  const { title, href } = describeNotification({ type: d.notification_type, task_id: d.task_id, payload: d.payload })
  // Minimal content — a link back into the app, no task content (data minimization §15).
  const link = `${env.APP_URL}${href}`

  if (env.RESEND_API_KEY && env.EMAIL_FROM) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Idempotency-Key': d.delivery_id },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [d.recipient_email],
        subject: `${title} · Atmors Ops`,
        // Lets mail clients offer "unsubscribe" instead of "report spam".
        headers: { 'List-Unsubscribe': `<${env.APP_URL}/settings>` },
        text: `${title}\n\nOpen it in Atmors Ops: ${link}\n\nTurn these emails off in Settings: ${env.APP_URL}/settings`,
        html: `<p><img src="${escapeHtml(env.APP_URL)}/brand/logo.png" alt="Atmors" width="56" style="display:block;width:56px;height:auto"></p>`
          + `<p style="font:16px system-ui,sans-serif">${escapeHtml(title)}</p>`
          + `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#1f6f6b;color:#fff;border-radius:8px;text-decoration:none;font:600 15px system-ui,sans-serif">Open in Atmors Ops</a></p>`
          + `<p style="font:13px system-ui,sans-serif;color:#475569">Turn these emails off in <a href="${escapeHtml(env.APP_URL)}/settings">Settings</a>.</p>`,
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    })
    return res.ok ? null : `Resend HTTP ${res.status}`
  }

  // Generic signed webhook (e.g. a relay to another email provider).
  const body = JSON.stringify({ channel: 'email', to: d.recipient_email, subject: title, link, delivery_id: d.delivery_id })
  const signature = createHmac('sha256', env.NOTIFICATION_WEBHOOK_SECRET!).update(body).digest('hex')
  const res = await fetch(env.NOTIFICATION_WEBHOOK_URL!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Signature-SHA256': signature, 'Idempotency-Key': d.delivery_id },
    body,
    signal: AbortSignal.timeout(10_000),
    redirect: 'error',
  })
  return res.ok ? null : `HTTP ${res.status}`
}
