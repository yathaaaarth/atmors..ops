// Ask any teammate for help, with short reply threads. Visible to the people
// involved and admins (RLS on help_requests / help_replies).  Tags: team help
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { getMembers, nameMap } from '@/lib/data/members'
import { formatDateTime } from '@/lib/dates'
import type { HelpReply, HelpRequest } from '@/lib/types'
import { EmptyState, PageHeader } from '@/components/ui/states'
import { AskHelpForm, HelpActions } from './forms'

export const metadata: Metadata = { title: 'Help' }

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const ctx = await requireContext()
  const supabase = await createClient()
  const [members, { data: requests }, { data: myTasks }] = await Promise.all([
    getMembers(ctx.organization.id),
    supabase.from('help_requests').select('*').eq('organization_id', ctx.organization.id)
      .order('status').order('created_at', { ascending: false }).limit(60).returns<HelpRequest[]>(),
    supabase.from('tasks').select('id,title').eq('organization_id', ctx.organization.id).eq('assignee_id', ctx.userId)
      .in('status', ['assigned', 'in_progress', 'submitted', 'changes_requested']).order('due_at').limit(100)
      .returns<{ id: string; title: string }[]>(),
  ])
  const ids = (requests ?? []).map((r) => r.id)
  const { data: replies } = ids.length
    ? await supabase.from('help_replies').select('*').in('request_id', ids).order('created_at').returns<HelpReply[]>()
    : { data: [] as HelpReply[] }
  const names = nameMap(members)
  const who = (id: string) => (id === ctx.userId ? 'You' : names.get(id) ?? 'Former member')
  const tz = ctx.organization.timezone
  const preTask = (await searchParams).task

  const groups = [
    { title: 'Asked of you', list: (requests ?? []).filter((r) => r.helper_id === ctx.userId) },
    { title: 'Your requests', list: (requests ?? []).filter((r) => r.requester_id === ctx.userId) },
    { title: 'Other team requests', list: (requests ?? []).filter((r) => r.helper_id !== ctx.userId && r.requester_id !== ctx.userId) },
  ]

  return (
    <>
      <PageHeader title="Help" description="Stuck? Ask any teammate. They get an alert and can reply here." />
      <section className="card mb-6" aria-labelledby="ask-h">
        <h2 id="ask-h" className="h2 mb-3">Ask a teammate</h2>
        <AskHelpForm
          people={members.filter((m) => m.status === 'active' && m.user_id !== ctx.userId).map((m) => ({ id: m.user_id, name: m.name }))}
          tasks={myTasks ?? []}
          defaultTask={myTasks?.some((t) => t.id === preTask) ? preTask : undefined}
        />
      </section>

      {!requests?.length && <EmptyState title="No help requests yet." />}
      <div className="space-y-6">
        {groups.map((g) => g.list.length > 0 && (
          <section key={g.title} aria-label={g.title}>
            <h2 className="h2 mb-2">{g.title} <span className="muted">({g.list.filter((r) => r.status === 'open').length} open)</span></h2>
            <ul className="space-y-3">
              {g.list.map((r) => (
                <li key={r.id} id={`h-${r.id}`} className={`card scroll-mt-28 space-y-3 ${r.status === 'solved' ? 'opacity-75' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm text-ink-soft">
                      <strong className="text-ink">{who(r.requester_id)}</strong> → <strong className="text-ink">{who(r.helper_id)}</strong> · {formatDateTime(r.created_at, tz)}
                    </p>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.status === 'open' ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-900'}`}>
                      {r.status === 'open' ? 'Open' : 'Solved'}
                    </span>
                  </div>
                  {r.task_title && <p className="text-sm">📌 About: <span className="font-medium">{r.task_title}</span></p>}
                  <p className="whitespace-pre-wrap break-words">{r.message}</p>
                  {(replies ?? []).some((x) => x.request_id === r.id) && (
                    <ul className="space-y-2 border-l-2 border-line pl-3">
                      {(replies ?? []).filter((x) => x.request_id === r.id).map((x) => (
                        <li key={x.id}>
                          <p className="text-xs text-ink-soft"><strong className="text-ink">{who(x.author_id)}</strong> · {formatDateTime(x.created_at, tz)}</p>
                          <p className="whitespace-pre-wrap break-words text-sm">{x.body}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <HelpActions id={r.id} solved={r.status === 'solved'} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
