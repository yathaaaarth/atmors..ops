// One wording for a notification everywhere it surfaces: in-app toast, Web Push
// and email.  Tags: FR-008
import { NOTIFICATION_LABEL } from '@/lib/tasks/labels'

export type NotificationView = { title: string; detail: string | null; href: string }

export function describeNotification(n: { type: string; task_id: string | null; payload: Record<string, unknown> }): NotificationView {
  const title = NOTIFICATION_LABEL[n.type] ?? 'New notification'
  const task = typeof n.payload.title === 'string' ? n.payload.title : null
  const feedback = typeof n.payload.feedback === 'string' ? n.payload.feedback : null
  const detail = feedback ? `${task ?? ''}${task ? ' — ' : ''}“${feedback.slice(0, 140)}”` : task
  const d = n.payload.report_date
  const help = n.payload.help_id
  const href = n.type === 'security_alert' ? '/settings#security'
    : n.task_id
    ? `/tasks/${n.task_id}`
    : typeof help === 'string' && /^[0-9a-f-]{36}$/i.test(help) ? `/help#h-${help}`
    : typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? `/reports/${d}` : '/notifications'
  return { title, detail, href }
}
