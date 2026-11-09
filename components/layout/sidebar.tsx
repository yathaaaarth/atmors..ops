// Desktop/tablet navigation: a pine side panel with the company, grouped
// destinations, notifications and the account. Laptops get labels (240px);
// tablets get an icon rail (64px) with names as tooltips. Phones use MobileNav.
// Tags: UX-RESPONSIVE §8 IA
'use client'
import { usePathname } from 'next/navigation'
import { HoverLink as Link } from '@/components/ui/hover-link'
import { LogoMark } from '@/components/ui/icons'
import type { Role } from '@/lib/types'
import { NAV_GROUPS, NAV_ICON, NAV_ITEMS, NavIcon, isActivePath } from './app-nav'
import { OrgSwitcher } from './org-switcher'
import { RefreshButton } from './refresh-button'
import { SignOutButton } from './notification-popups'

type Props = {
  role: Role
  unread: number
  pendingReviews: number
  platformAdmin: boolean
  account: { name: string; role: Role }
  org: { current: string; options: { id: string; name: string }[] }
}

function Item({ href, label, active, badge }: { href: string; label: string; active: boolean; badge?: React.ReactNode }) {
  return (
    <Link
      href={href}
      title={label}
      aria-current={active ? 'page' : undefined}
      className={`group relative flex min-h-[34px] items-center gap-3 rounded-lg px-2.5 text-[14px] font-medium md:justify-center lg:justify-start ${
        active ? 'bg-pine-active text-white' : 'text-pine-ink hover:bg-pine-hover hover:text-white'
      }`}
    >
      {active && <span aria-hidden="true" className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-mint" />}
      <NavIcon d={NAV_ICON[href]} className={`size-[19px] shrink-0 ${active ? 'text-mint' : ''}`} />
      <span className="md:sr-only lg:not-sr-only lg:truncate">{label}</span>
      {badge}
    </Link>
  )
}

function Badge({ n, tone, label }: { n: number; tone: 'warn' | 'danger'; label: string }) {
  if (n <= 0) return null
  const color = tone === 'danger' ? 'bg-[#e5484d] text-white' : 'bg-mint text-pine'
  return (
    <span className={`ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums md:absolute md:top-0.5 md:right-0.5 md:min-w-4 md:px-1 md:text-[10px] md:leading-4 lg:static lg:min-w-5 lg:px-1.5 lg:text-[11px] lg:leading-5 ${color}`}>
      {n > 99 ? '99+' : n}<span className="sr-only"> {label}</span>
    </span>
  )
}

export function Sidebar({ role, unread, pendingReviews, platformAdmin, account, org }: Props) {
  const path = usePathname()
  const items = NAV_ITEMS.filter((i) => i.roles.includes(role))
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-16 flex-col bg-pine text-pine-ink md:flex lg:w-60 dark:border-r dark:border-line">
      <div className="flex items-center gap-2.5 px-3 pt-4 pb-3 md:justify-center lg:justify-start lg:px-4">
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-2.5 md:flex-none lg:flex-1" title="Atmors Operations">
          <LogoMark className="size-8 invert" />
          <span className="hidden min-w-0 leading-tight lg:block">
            <span className="block whitespace-nowrap text-[14px] font-semibold tracking-[-0.01em] text-white">Atmors Operations</span>
            <span className="block truncate text-xs text-pine-ink">{org.options.find((o) => o.id === org.current)?.name}</span>
          </span>
        </Link>
        <Link
          href="/notifications"
          title="Notifications"
          aria-current={path === '/notifications' ? 'page' : undefined}
          className={`relative hidden size-8 shrink-0 items-center justify-center rounded-lg lg:inline-flex ${path === '/notifications' ? 'bg-pine-active text-mint' : 'text-pine-ink hover:bg-pine-hover hover:text-white'}`}
        >
          <NavIcon d={NAV_ICON.bell} className="size-[18px]" />
          <span className="sr-only">Notifications</span>
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-[#e5484d] px-1 text-center text-[10px] font-semibold leading-4 text-white tabular-nums">
              {unread > 99 ? '99+' : unread}<span className="sr-only"> unread</span>
            </span>
          )}
        </Link>
      </div>
      {org.options.length > 1 && (
        <div className="mx-3 mb-2 hidden lg:block">
          <OrgSwitcher current={org.current} options={org.options} tone="pine" />
        </div>
      )}

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 pb-3 lg:px-3">
        {NAV_GROUPS.map((g) => {
          const list = items.filter((i) => i.group === g)
          if (!list.length) return null
          return (
            <div key={g} className="mt-2.5 first:mt-1">
              <p className="mb-0.5 hidden px-2.5 text-xs font-medium text-pine-muted lg:block">{g}</p>
              <div aria-hidden="true" className="mx-3 mb-2 h-px bg-pine-hover lg:hidden" />
              <ul className="space-y-0.5">
                {list.map((i) => (
                  <li key={i.href}>
                    <Item href={i.href} label={i.label} active={isActivePath(path, i.href)}
                      badge={i.href === '/approvals' ? <Badge n={pendingReviews} tone="warn" label="pending" /> : undefined} />
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </nav>

      <div className="space-y-0.5 border-t border-pine-hover px-2 pt-2 pb-2.5 lg:px-3">
        <div className="lg:hidden">
          <Item href="/notifications" label="Notifications" active={path === '/notifications'} badge={<Badge n={unread} tone="danger" label="unread" />} />
        </div>
        <Item href="/settings" label="Settings" active={isActivePath(path, '/settings')} />
        {platformAdmin && <Item href="/platform" label="Platform" active={isActivePath(path, '/platform')} />}
        <div className="mt-1.5 flex items-center gap-2 rounded-lg px-2.5 py-1.5 md:flex-col lg:flex-row">
          <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pine-active text-[13px] font-semibold text-white">
            {account.name.trim().charAt(0).toUpperCase() || '?'}
          </span>
          <span className="hidden min-w-0 flex-1 lg:block">
            <span className="block truncate text-[13px] font-medium text-white">{account.name}</span>
            <span className="block text-xs capitalize text-pine-muted">{account.role}</span>
          </span>
          <RefreshButton className="inline-flex size-8 items-center justify-center rounded-lg text-pine-ink hover:bg-pine-hover hover:text-white" />
          <SignOutButton className="inline-flex size-8 items-center justify-center rounded-lg text-pine-ink hover:bg-pine-hover hover:text-white" iconOnly />
        </div>
      </div>
    </aside>
  )
}
