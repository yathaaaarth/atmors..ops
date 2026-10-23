// Authenticated shell. Every page beneath re-resolves context server-side.
// Tags: FR-001 FR-009 UX-RESPONSIVE
import Link from 'next/link'
import { requireContext, isReviewer } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { AppNav } from '@/components/layout/app-nav'
import { RealtimeRefresh } from '@/components/layout/realtime-refresh'
import { NotificationPopups } from '@/components/layout/notification-popups'
import { OrgSwitcher } from '@/components/layout/org-switcher'

export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext()
  const supabase = await createClient()
  const [unread, pending] = await Promise.all([
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', ctx.userId).is('read_at', null),
    isReviewer(ctx.role)
      ? supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('organization_id', ctx.organization.id).eq('status', 'submitted').neq('assignee_id', ctx.userId)
      : Promise.resolve({ count: 0 }),
  ])

  return (
    <div className="mx-auto max-w-6xl px-3 pb-16 sm:px-6">
      <header className="sticky top-0 z-10 -mx-3 mb-6 border-b border-line bg-surface/95 px-3 pt-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="mb-2 flex items-center justify-between gap-3">
          <Link href="/" className="font-semibold tracking-tight">
            <span aria-hidden="true">▣ </span>Ops Tracker
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <OrgSwitcher current={ctx.organization.id} options={ctx.memberships.map((m) => ({ id: m.organization_id, name: m.organization.name }))} />
            <span className="hidden text-ink-soft sm:inline">
              {ctx.profile.full_name || ctx.email} · <span className="capitalize">{ctx.role}</span>
            </span>
            <form action="/auth/signout" method="post">
              <button className="btn-ghost min-h-8 px-2 py-1">Sign out</button>
            </form>
          </div>
        </div>
        <AppNav role={ctx.role} unread={unread.count ?? 0} pendingReviews={pending.count ?? 0} />
      </header>
      <main id="main">{children}</main>
      <RealtimeRefresh organizationId={ctx.organization.id} userId={ctx.userId} />
      <NotificationPopups userId={ctx.userId} />
    </div>
  )
}
