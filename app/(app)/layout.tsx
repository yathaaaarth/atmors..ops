// Authenticated shell. Every page beneath re-resolves context server-side.
// Tags: FR-001 FR-009 UX-RESPONSIVE
import { Suspense } from 'react'
import Link from 'next/link'
import { NavProgress } from '@/components/layout/nav-progress'
import { requireContext, canReview } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { Sidebar } from '@/components/layout/sidebar'
import { RealtimeRefresh } from '@/components/layout/realtime-refresh'
import { NotificationPopups } from '@/components/layout/notification-popups'
import { serverEnv } from '@/lib/server-env'
import { ThemeSync } from '@/components/layout/theme'
import { EnterToSubmit } from '@/components/layout/enter-to-submit'
import { OrgSwitcher } from '@/components/layout/org-switcher'
import { MobileBell, MobileNav } from '@/components/layout/mobile-nav'
import { LogoMark } from '@/components/ui/icons'
import { InstallBanner } from '@/components/layout/install-app'
import { Notice } from '@/components/ui/states'

export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext()
  const supabase = await createClient()
  // Pending-review badge matches the approval queue: admins count their own work too.
  const pendingQuery = () => {
    const q = supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('organization_id', ctx.organization.id).eq('status', 'submitted')
    return ctx.role === 'admin' ? q : q.neq('assignee_id', ctx.userId)
  }
  const [unread, pending, platformAdmin] = await Promise.all([
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', ctx.userId).is('read_at', null),
    canReview(ctx.role) ? pendingQuery() : Promise.resolve({ count: 0 }),
    ctx.role === 'admin' ? supabase.rpc('is_platform_admin') : Promise.resolve({ data: false }),
  ])

  const name = ctx.profile.full_name || ctx.email
  const orgs = { current: ctx.organization.id, options: ctx.memberships.map((m) => ({ id: m.organization_id, name: m.organization.name })) }
  return (
    <div className="min-h-dvh">
      <Sidebar role={ctx.role} unread={unread.count ?? 0} pendingReviews={pending.count ?? 0} platformAdmin={platformAdmin.data === true}
        account={{ name, role: ctx.role }} org={orgs} />
      <div className="md:pl-16 lg:pl-60">
        {/* Phones: compact top bar (navigation is the bottom tab bar). */}
        <header className="sticky top-0 z-10 border-b border-line/70 bg-surface/85 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur-xl backdrop-saturate-150 md:hidden">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
              <LogoMark className="size-7" />
              <span className="sr-only">Atmors Operations</span>
            </Link>
            <div className="min-w-0 flex-1 truncate text-sm">
              <OrgSwitcher current={orgs.current} options={orgs.options} />
            </div>
            <MobileBell unread={unread.count ?? 0} />
          </div>
        </header>
        <div className="mx-auto max-w-6xl px-3 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 md:px-8 md:pt-8 md:pb-16">
          <InstallBanner />
          {!ctx.organization.ai_enabled && ctx.role !== 'member' && (
            <div className="mb-4">
              <Notice tone="info">Welcome to Atmors Operations. Tasks, reports, meetings and your team work now. AI features (Lincoln, Content, Audit) switch on once Atmors approves your company.</Notice>
            </div>
          )}
          <main id="main">{children}</main>
        </div>
      </div>
      <MobileNav role={ctx.role} pendingReviews={pending.count ?? 0} account={{ name, role: ctx.role }} />
      <Suspense fallback={null}><NavProgress /></Suspense>
      <RealtimeRefresh organizationId={ctx.organization.id} userId={ctx.userId} />
      <ThemeSync />
      <EnterToSubmit />
      <NotificationPopups vapidKey={serverEnv().VAPID_PUBLIC_KEY ?? null} />
    </div>
  )
}
