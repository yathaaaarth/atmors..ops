// Member's own work grouped by what they need to do next.
// Tags: FR-005 UX-NEXT-ACTION (PRD §8 My Work)
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { getMembers, nameMap } from '@/lib/data/members'
import { nextActionHint } from '@/lib/tasks/transitions'
import type { Task } from '@/lib/types'
import { TaskTable } from '@/components/tasks/task-table'
import { EmptyState, PageHeader } from '@/components/ui/states'

export const metadata: Metadata = { title: 'My work' }

const GROUPS: { title: string; statuses: Task['status'][] }[] = [
  { title: 'Needs your changes', statuses: ['changes_requested'] },
  { title: 'To do', statuses: ['assigned', 'in_progress'] },
  { title: 'Waiting for review', statuses: ['submitted'] },
]

export default async function MyWorkPage() {
  const ctx = await requireContext()
  const supabase = await createClient()
  const [{ data: tasks }, members] = await Promise.all([
    supabase
      .from('tasks')
      .select('*')
      .eq('organization_id', ctx.organization.id)
      .eq('assignee_id', ctx.userId)
      .in('status', ['assigned', 'in_progress', 'submitted', 'changes_requested'])
      .order('due_at', { ascending: true, nullsFirst: false })
      .limit(200)
      .returns<Task[]>(),
    getMembers(ctx.organization.id),
  ])
  const names = nameMap(members)
  const actor = { userId: ctx.userId, role: ctx.role }
  const rank = { urgent: 0, high: 1, medium: 2, low: 3 }

  return (
    <>
      <PageHeader title="My work" description="Your open tasks, most urgent first." />
      {!tasks?.length ? (
        <EmptyState title="You're all caught up.">New assignments will show up here and in your notifications.</EmptyState>
      ) : (
        <div className="space-y-6">
          {GROUPS.map((g) => {
            const list = tasks.filter((t) => g.statuses.includes(t.status)).sort((a, b) => rank[a.priority] - rank[b.priority])
            if (!list.length) return null
            return (
              <section key={g.title} aria-labelledby={`g-${g.title}`}>
                <h2 id={`g-${g.title}`} className="h2 mb-2">{g.title} <span className="muted">({list.length})</span></h2>
                <TaskTable tasks={list} names={names} timeZone={ctx.organization.timezone} hint={(t) => nextActionHint(t, actor)} />
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}
