// Ask any teammate for help, with short reply threads. Visible to the people
// involved and admins (RLS on help_requests / help_replies).  Tags: team help
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { getMembers, nameMap } from '@/lib/data/members'
import { formatDateTime } from '@/lib/dates'
import type { HelpReply, HelpRequest } from '@/lib/types'
import { EmptyState, PageHeader } from '@/components/ui/states'
import { AutoRefresh } from '@/components/ui/auto-refresh'
import { AskHelpForm, HelpActions, OpenFromHash } from './forms'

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
      <AutoRefresh seconds={20} />
      <OpenFromHash />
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
            <ul className="space-y-2">
              {g.list.map((r) => {
                const thread = (replies ?? []).filter((x) => x.request_id === r.id)
                const last = thread.at(-1)
                return (
                <li key={r.id}>
                  {/* Collapsed tab; tap to expand. Not controlled by React, so live refreshes keep it open. */}
                  <details id={`h-${r.id}`} className={`group card scroll-mt-28 p-0 sm:p-0 ${r.status === 'solved' ? 'opacity-75' : ''}`}>
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{r.task_title ?? r.message}</span>
                        <span className="block truncate text-sm text-ink-soft">
                          {who(r.requester_id)} → {who(r.helper_id)}
                          {last ? ` · ${who(last.author_id)}: ${last.body}` : ` · ${formatDateTime(r.created_at, tz)}`}
                        </span>
                      </span>
                      {thread.length > 0 && <span className="shrink-0 text-sm text-ink-soft" aria-label={`${thread.length} replies`}>💬 {thread.length}</span>}
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${r.status === 'open' ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-900'}`}>
                        {r.status === 'open' ? 'Open' : 'Solved'}
                      </span>
                      <span aria-hidden="true" className="shrink-0 text-ink-soft transition group-open:rotate-180">▾</span>
                    </summary>
                    <div className="space-y-3 border-t border-line px-4 py-3">
                  <p className="text-xs text-ink-soft">{formatDateTime(r.created_at, tz)}</p>
                  {r.task_title && <p className="text-sm">📌 About: <span className="font-medium">{r.task_title}</span></p>}
                  <p className="whitespace-pre-wrap break-words">{r.message}</p>
                  {thread.length > 0 && (
                    <ul className="space-y-2 border-l-2 border-line pl-3">
                      {thread.map((x) => (
                        <li key={x.id}>
                          <p className="text-xs text-ink-soft"><strong className="text-ink">{who(x.author_id)}</strong> · {formatDateTime(x.created_at, tz)}</p>
                          <p className="whitespace-pre-wrap break-words text-sm">{x.body}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <HelpActions id={r.id} solved={r.status === 'solved'} />
                    </div>
                  </details>
                </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
