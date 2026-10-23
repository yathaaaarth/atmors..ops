// Task list with filters + pagination. Members see only their own (RLS).
// Tags: FR-013 AC-03 §12 pagination
import Link from 'next/link'
import type { Metadata } from 'next'
import { requireContext, isReviewer } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { getMembers, nameMap } from '@/lib/data/members'
import { taskFilterSchema } from '@/lib/validation/schemas'
import { PRIORITIES, TASK_STATUSES, type Task } from '@/lib/types'
import { STATUS_META, PRIORITY_LABEL } from '@/lib/tasks/labels'
import { TaskTable } from '@/components/tasks/task-table'
import { EmptyState, Notice, PageHeader } from '@/components/ui/states'

export const metadata: Metadata = { title: 'Tasks' }

export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requireContext()
  const raw = Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => v))
  const parsed = taskFilterSchema.safeParse(raw)
  const f = parsed.success ? parsed.data : taskFilterSchema.parse({})
  const supabase = await createClient()
  const members = await getMembers(ctx.organization.id)

  let q = supabase.from('tasks').select('id,title,status,priority,planned_date,due_at,assignee_id', { count: 'exact' }).eq('organization_id', ctx.organization.id)
  if (f.date) q = q.eq('planned_date', f.date)
  if (f.status) q = q.eq('status', f.status)
  if (f.priority) q = q.eq('priority', f.priority)
  if (f.assignee) q = q.eq('assignee_id', f.assignee)
  const from = (f.page - 1) * f.per_page
  const { data, count } = await q.order('planned_date', { ascending: false }).order('created_at', { ascending: false }).range(from, from + f.per_page - 1).returns<Task[]>()
  const total = count ?? 0
  const pages = Math.max(1, Math.ceil(total / f.per_page))
  const qs = (page: number) => new URLSearchParams({ ...raw, page: String(page) }).toString()

  return (
    <>
      <PageHeader title="Tasks" description={isReviewer(ctx.role) ? 'All tasks in your organization.' : 'Tasks assigned to you.'}>
        {ctx.role === 'admin' && <Link href="/tasks/new" className="btn-primary">New task</Link>}
      </PageHeader>
      {!parsed.success && <div className="mb-3"><Notice tone="warn">Some filters were invalid and were ignored.</Notice></div>}
      <form method="get" className="card mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div>
          <label htmlFor="f-date" className="label">Planned date</label>
          <input id="f-date" name="date" type="date" defaultValue={f.date} className="input" />
        </div>
        <div>
          <label htmlFor="f-status" className="label">Status</label>
          <select id="f-status" name="status" defaultValue={f.status ?? ''} className="input">
            <option value="">Any</option>
            {TASK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-priority" className="label">Priority</label>
          <select id="f-priority" name="priority" defaultValue={f.priority ?? ''} className="input">
            <option value="">Any</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select>
        </div>
        {isReviewer(ctx.role) && (
          <div>
            <label htmlFor="f-assignee" className="label">Owner</label>
            <select id="f-assignee" name="assignee" defaultValue={f.assignee ?? ''} className="input">
              <option value="">Anyone</option>
              {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
            </select>
          </div>
        )}
        <div className="flex items-end gap-2">
          <button className="btn-primary">Filter</button>
          <Link href="/tasks" className="btn-ghost">Reset</Link>
        </div>
      </form>
      {data && data.length > 0 ? (
        <>
          <TaskTable tasks={data} names={nameMap(members)} timeZone={ctx.organization.timezone} />
          <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-sm">
            <span className="muted">{total} task{total === 1 ? '' : 's'} · page {f.page} of {pages}</span>
            <span className="flex gap-2">
              {f.page > 1 && <Link className="btn-secondary" href={`/tasks?${qs(f.page - 1)}`}>Previous</Link>}
              {f.page < pages && <Link className="btn-secondary" href={`/tasks?${qs(f.page + 1)}`}>Next</Link>}
            </span>
          </nav>
        </>
      ) : (
        <EmptyState title="No tasks match these filters." action={ctx.role === 'admin' ? { href: '/tasks/new', label: 'Create a task' } : undefined} />
      )}
    </>
  )
}
