// Status shown as glyph + text label (never color alone).  Tags: UX-A11Y FR-006
import { STATUS_META, PRIORITY_LABEL } from '@/lib/tasks/labels'
import type { Priority, TaskStatus } from '@/lib/types'

const TONE: Record<string, string> = {
  neutral: 'border-slate-300 bg-slate-50 text-slate-700',
  info: 'border-blue-200 bg-blue-50 text-blue-800',
  warn: 'border-amber-300 bg-amber-50 text-amber-900',
  danger: 'border-red-200 bg-red-50 text-red-800',
  success: 'border-green-200 bg-green-50 text-green-800',
  muted: 'border-slate-200 bg-slate-100 text-slate-500',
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
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-xs ${strong ? 'border-red-200 font-semibold text-red-800' : 'border-line text-ink-soft'}`}>
      {strong && <span aria-hidden="true">▲&nbsp;</span>}
      {PRIORITY_LABEL[priority]}
      <span className="sr-only"> priority</span>
    </span>
  )
}

export function OverdueBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">
      <span aria-hidden="true">⏰</span> Overdue
    </span>
  )
}
