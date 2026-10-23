// Outbox worker: reminders + external delivery with retries.
// External delivery never affects task state — the task change was already
// committed together with the in-app notification and delivery intent.
// Tags: FR-015 §13 Delivery design, §16 Reliability
import 'server-only'
import { createHmac } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { serverEnv } from '@/lib/server-env'
import { NOTIFICATION_LABEL } from '@/lib/tasks/labels'

type Claimed = {
  delivery_id: string
  channel: string
  attempt_count: number
  recipient_email: string
  notification_type: string
  payload: Record<string, unknown>
  task_id: string | null
}

// Look-ahead must cover the gap between cron runs. Vercel Hobby allows one
// run per day (vercel.json: 03:30 UTC = 09:00 IST), so remind 24h ahead; on a
// 5-minute schedule set REMINDER_WINDOW_MINUTES=120.
const REMINDER_WINDOW_MINUTES = Number(process.env.REMINDER_WINDOW_MINUTES) || 24 * 60

export async function runNotificationJobs() {
  const env = serverEnv()
  const admin = createAdminClient()

  const reminders = await admin.rpc('enqueue_deadline_reminders', { p_window_minutes: REMINDER_WINDOW_MINUTES })
  if (reminders.error) throw new Error(`enqueue_deadline_reminders failed: ${reminders.error.code}`)

  // Without a configured provider, leave deliveries queued (they are durable).
  if (!env.NOTIFICATION_WEBHOOK_URL || !env.NOTIFICATION_WEBHOOK_SECRET) {
    return { reminders: reminders.data as number, delivered: 0, failed: 0, skipped: 'no provider configured' }
  }

  const claimed = await admin.rpc('claim_notification_deliveries', { p_limit: 25 })
  if (claimed.error) throw new Error(`claim_notification_deliveries failed: ${claimed.error.code}`)

  let delivered = 0
  let failed = 0
  for (const d of (claimed.data ?? []) as Claimed[]) {
    const body = JSON.stringify({
      channel: d.channel,
      to: d.recipient_email,
      subject: NOTIFICATION_LABEL[d.notification_type] ?? 'Update',
      // Minimal payload — a link back into the app, no task content (data minimization §15).
      link: d.task_id ? `${env.APP_URL}/tasks/${d.task_id}` : `${env.APP_URL}/notifications`,
      delivery_id: d.delivery_id,
    })
    const signature = createHmac('sha256', env.NOTIFICATION_WEBHOOK_SECRET).update(body).digest('hex')
    let ok = false
    let error: string | null = null
    try {
      const res = await fetch(env.NOTIFICATION_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Signature-SHA256': signature, 'Idempotency-Key': d.delivery_id },
        body,
        signal: AbortSignal.timeout(10_000),
        redirect: 'error',
      })
      ok = res.ok
      if (!ok) error = `HTTP ${res.status}`
    } catch (e) {
      error = (e as Error).name === 'TimeoutError' ? 'timeout' : 'network error'
    }
    await admin.rpc('complete_notification_delivery', { p_delivery_id: d.delivery_id, p_ok: ok, p_error: error })
    if (ok) delivered++
    else failed++
  }
  return { reminders: reminders.data as number, delivered, failed }
}
