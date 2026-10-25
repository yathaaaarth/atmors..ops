// Responsive task list: rows on desktop, cards on phones. With `swipe` (admin),
// approved/cancelled tasks swipe right to delete; approved ones swipe left to reopen.
// Desktop uses ARIA table roles on a CSS grid so rows can be swiped.
// Tags: FR-013 UX-RESPONSIVE
import Link from 'next/link'
import { StatusBadge, PriorityBadge, OverdueBadge } from '@/components/ui/status-badge'
import { TaskSwipeRow } from '@/components/tasks/task-swipe-row'
import { formatDateTime, isOverdue } from '@/lib/dates'
import type { Task } from '@/lib/types'

type Row = Pick<Task, 'id' | 'title' | 'status' | 'priority' | 'planned_date' | 'due_at' | 'assignee_id'>

const COLS = 'grid grid-cols-[minmax(0,2.4fr)_minmax(0,1.4fr)_minmax(5.5rem,auto)_minmax(0,1fr)_7rem_10rem] items-start gap-x-3'

export function TaskTable({ tasks, names, timeZone, hint, swipe = false }: { tasks: Row[]; names: Map<string, string>; timeZone: string; hint?: (t: Row) => string | null; swipe?: boolean }) {
  const now = new Date()
  const canSwipe = (t: Row) => swipe && (t.status === 'approved' || t.status === 'cancelled')
  return (
    <>
      <ul className="space-y-2 md:hidden">
        {tasks.map((t) => (
          <TaskSwipeRow key={t.id} as="li" id={t.id} title={t.title} enabled={canSwipe(t)} canReopen={t.status === 'approved'} className="card p-0">
            <div className="p-3">
              <Link href={`/tasks/${t.id}`} className="link block text-base">{t.title}</Link>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <StatusBadge status={t.status} />
                <PriorityBadge priority={t.priority} />
                {isOverdue(t, now) && <OverdueBadge />}
              </div>
              <p className="muted mt-2">
                {t.assignee_id ? names.get(t.assignee_id) ?? 'Member' : 'Unassigned'} · Due {formatDateTime(t.due_at, timeZone)}
              </p>
              {hint?.(t) && <p className="mt-1 text-sm font-medium text-brand">→ {hint(t)}</p>}
            </div>
          </TaskSwipeRow>
        ))}
      </ul>
      <div role="table" aria-label="Tasks" className="card hidden overflow-hidden p-0 text-sm md:block">
        <div role="row" className={`${COLS} border-b border-line px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ink-soft`}>
          <span role="columnheader">Task</span>
          <span role="columnheader">Status</span>
          <span role="columnheader">Priority</span>
          <span role="columnheader">Owner</span>
          <span role="columnheader">Planned</span>
          <span role="columnheader">Deadline</span>
        </div>
        {tasks.map((t) => (
          <TaskSwipeRow key={t.id} id={t.id} title={t.title} enabled={canSwipe(t)} canReopen={t.status === 'approved'} className="border-b border-line last:border-b-0">
            <div role="row" className={`${COLS} px-3 py-2.5`}>
              <span role="cell" className="min-w-0">
                <Link href={`/tasks/${t.id}`} className="link break-words">{t.title}</Link>
                {hint?.(t) && <span className="block text-xs font-medium text-brand">→ {hint(t)}</span>}
              </span>
              <span role="cell" className="flex flex-wrap gap-1"><StatusBadge status={t.status} />{isOverdue(t, now) && <OverdueBadge />}</span>
              <span role="cell"><PriorityBadge priority={t.priority} /></span>
              <span role="cell" className="min-w-0 truncate">{t.assignee_id ? names.get(t.assignee_id) ?? 'Member' : <span className="text-ink-soft">Unassigned</span>}</span>
              <span role="cell" className="whitespace-nowrap">{t.planned_date}</span>
              <span role="cell" className="whitespace-nowrap">{formatDateTime(t.due_at, timeZone)}</span>
            </div>
          </TaskSwipeRow>
        ))}
      </div>
    </>
  )
}
