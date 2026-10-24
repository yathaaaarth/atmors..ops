// Status shown as glyph + text label (never color alone).  Tags: UX-A11Y FR-006
import { STATUS_META, PRIORITY_LABEL } from '@/lib/tasks/labels'
import type { Priority, TaskStatus } from '@/lib/types'

const TONE: Record<string, string> = {
  neutral: 'tone-neutral text-ink',
  info: 'tone-info',
  warn: 'tone-warn',
  danger: 'tone-danger',
  success: 'tone-success',
  muted: 'tone-neutral',
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  const m = STATUS_META[status]
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${TONE[m.tone]}`}>
      <span aria-hidden="true">{m.glyph}</span>
      {m.label}
    </span>
  )
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const strong = priority === 'urgent' || priority === 'high'
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-xs ${strong ? 'border-danger-line font-semibold text-danger' : 'border-line text-ink-soft'}`}>
      {strong && <span aria-hidden="true">▲&nbsp;</span>}
      {PRIORITY_LABEL[priority]}
      <span className="sr-only"> priority</span>
    </span>
  )
}

export function OverdueBadge() {
  return (
    <span className="tone-danger inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold">
      <span aria-hidden="true">⏰</span> Overdue
    </span>
  )
}
