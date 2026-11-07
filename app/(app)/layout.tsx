// Authenticated shell. Every page beneath re-resolves context server-side.
// Tags: FR-001 FR-009 UX-RESPONSIVE
import { Suspense } from 'react'
import Link from 'next/link'
import { NavProgress } from '@/components/layout/nav-progress'
import { requireContext, canReview } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { AppNav } from '@/components/layout/app-nav'
import { RefreshButton } from '@/components/layout/refresh-button'
import { RealtimeRefresh } from '@/components/layout/realtime-refresh'
import { NotificationPopups, SignOutButton } from '@/components/layout/notification-popups'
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
  const [unread, pending] = await Promise.all([
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', ctx.userId).is('read_at', null),
    canReview(ctx.role) ? pendingQuery() : Promise.resolve({ count: 0 }),
  ])

  const name = ctx.profile.full_name || ctx.email
  return (
    <div className="mx-auto max-w-6xl px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-16">
      <header className="sticky top-0 z-10 -mx-3 mb-4 border-b border-line/70 bg-surface/85 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-xl backdrop-saturate-150 sm:-mx-6 sm:px-6 md:mb-6 md:pt-3">
        <div className="flex items-center justify-between gap-3 pb-2 md:mb-2 md:pb-0">
          <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
            <LogoMark className="size-7" />
            <span className="text-[15px]">Atmors Operations</span>
          </Link>
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <div className="min-w-0 truncate">
              <OrgSwitcher current={ctx.organization.id} options={ctx.memberships.map((m) => ({ id: m.organization_id, name: m.organization.name }))} />
            </div>
            <span className="hidden text-ink-soft md:inline">
              {name} · <span className="capitalize">{ctx.role}</span>
            </span>
            <div className="hidden items-center gap-1 md:flex">
              <RefreshButton className="btn-ghost min-h-8 px-2 py-1" />
              <SignOutButton className="btn-ghost min-h-8 px-2 py-1" />
            </div>
            <MobileBell unread={unread.count ?? 0} />
          </div>
        </div>
        <AppNav role={ctx.role} unread={unread.count ?? 0} pendingReviews={pending.count ?? 0} />
      </header>
      <InstallBanner />
      {!ctx.organization.ai_enabled && ctx.role !== 'member' && (
        <div className="mb-4">
          <Notice tone="info">Welcome to Atmors Operations. Tasks, reports, meetings and your team work now. AI features (Lincoln, Content, Audit) switch on once Atmors approves your company.</Notice>
        </div>
      )}
      <main id="main">{children}</main>
      <MobileNav role={ctx.role} pendingReviews={pending.count ?? 0} account={{ name, role: ctx.role }} />
      <Suspense fallback={null}><NavProgress /></Suspense>
      <RealtimeRefresh organizationId={ctx.organization.id} userId={ctx.userId} />
      <ThemeSync />
      <EnterToSubmit />
      <NotificationPopups vapidKey={serverEnv().VAPID_PUBLIC_KEY ?? null} />
    </div>
  )
}
