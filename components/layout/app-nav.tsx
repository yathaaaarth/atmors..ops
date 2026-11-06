// Primary navigation; items shown per role (convenience only — every page and
// API re-checks access server-side). Desktop/tablet only; phones get MobileNav.
// Tags: UX-RESPONSIVE §8 IA
'use client'
import { HoverLink as Link } from '@/components/ui/hover-link'
import { usePathname } from 'next/navigation'
import type { Role } from '@/lib/types'
import { IconBell } from '@/components/ui/icons'

export const NAV_ITEMS: { href: string; label: string; short?: string; roles: Role[] }[] = [
  { href: '/dashboard', label: 'Dashboard', roles: ['admin', 'reviewer'] },
  { href: '/my-work', label: 'My work', roles: ['admin', 'reviewer', 'member'] },
  { href: '/outreach', label: 'Outreach tracker', short: 'Outreach', roles: ['admin', 'reviewer', 'member'] },
  { href: '/tasks', label: 'Tasks', roles: ['admin', 'reviewer'] },
  { href: '/leads', label: 'Leads', roles: ['admin', 'reviewer'] },
  { href: '/meetings', label: 'Meetings', roles: ['admin', 'reviewer'] },
  { href: '/content', label: 'Content', roles: ['admin'] },
  { href: '/audit', label: 'Audit', roles: ['admin', 'reviewer'] },
  { href: '/approvals', label: 'Approvals', roles: ['admin', 'reviewer'] },
  { href: '/reports', label: 'Reports', roles: ['admin', 'reviewer'] },
  { href: '/help', label: 'Help', roles: ['admin', 'reviewer', 'member'] },
  { href: '/team', label: 'Team', roles: ['admin', 'reviewer', 'member'] },
  { href: '/docs', label: 'Docs', roles: ['admin', 'reviewer', 'member'] },
  { href: '/settings', label: 'Settings', roles: ['admin', 'reviewer', 'member'] },
]

export function AppNav({ role, unread, pendingReviews }: { role: Role; unread: number; pendingReviews: number }) {
  const path = usePathname()
  return (
    <nav aria-label="Main" className="-mx-1 hidden gap-1 overflow-x-auto pb-1 md:flex">
      {NAV_ITEMS.filter((i) => i.roles.includes(role)).map((i) => {
        const active = path === i.href || path.startsWith(`${i.href}/`)
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? 'page' : undefined}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${active ? 'bg-brand text-white' : 'text-ink-soft hover:bg-canvas hover:text-ink'}`}
          >
            {i.label}
            {i.href === '/approvals' && pendingReviews > 0 && (
              <span className="ml-1.5 rounded-full bg-warn-soft px-1.5 text-xs text-warn">
                {pendingReviews}<span className="sr-only"> pending</span>
              </span>
            )}
          </Link>
        )
      })}
      <Link
        href="/notifications"
        aria-current={path === '/notifications' ? 'page' : undefined}
        className={`ml-auto inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${path === '/notifications' ? 'bg-brand text-white' : 'text-ink-soft hover:bg-canvas hover:text-ink'}`}
      >
        <IconBell className="size-4" /> Notifications
        {unread > 0 && (
          <span className="ml-1.5 rounded-full bg-danger px-1.5 text-xs text-white">
            {unread}<span className="sr-only"> unread</span>
          </span>
        )}
      </Link>
    </nav>
  )
}
