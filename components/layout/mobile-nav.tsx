// Phone navigation: bell in the header, thumb-reach tab bar at the bottom with
// the first four role items, and a "More" sheet for the rest + account.
// Same role filter as the Sidebar (convenience only — server re-checks access).
// Tags: UX-RESPONSIVE §8 IA
'use client'
import { useEffect, useRef } from 'react'
import { HoverLink as Link } from '@/components/ui/hover-link'
import { usePathname } from 'next/navigation'
import type { Role } from '@/lib/types'
import { NAV_ICON, NAV_ITEMS, NavIcon } from './app-nav'
import { SignOutButton } from './notification-popups'
import { InstallApp } from './install-app'

const ICON = NAV_ICON
const Icon = ({ d }: { d: string | undefined }) => <NavIcon d={d} />

function Count({ n, tone, label }: { n: number; tone: string; label: string }) {
  if (n <= 0) return null
  return (
    <span className={`absolute top-1.5 left-1/2 ml-1.5 min-w-[18px] rounded-full px-1 text-center text-[10px] font-semibold leading-[18px] ring-2 ring-surface ${tone}`}>
      {n > 99 ? '99+' : n}<span className="sr-only"> {label}</span>
    </span>
  )
}

/** Bell shown in the phone header (desktop has it in the Sidebar). */
export function MobileBell({ unread }: { unread: number }) {
  const active = usePathname() === '/notifications'
  return (
    <Link
      href="/notifications"
      aria-current={active ? 'page' : undefined}
      className={`relative inline-flex size-10 items-center justify-center rounded-lg md:hidden ${active ? 'bg-canvas text-brand' : 'text-ink-soft hover:bg-canvas'}`}
    >
      <Icon d={ICON.bell} />
      <span className="sr-only">Notifications</span>
      <Count n={unread} tone="bg-danger text-white" label="unread" />
    </Link>
  )
}

export function MobileNav({ role, pendingReviews, account }: { role: Role; pendingReviews: number; account: { name: string; role: Role } }) {
  const path = usePathname()
  const sheet = useRef<HTMLDialogElement>(null)
  const items = NAV_ITEMS.filter((i) => i.roles.includes(role))
  const primary = items.slice(0, 4)
  const rest = items.slice(4)
  const isActive = (href: string) => path === href || path.startsWith(`${href}/`)
  const moreActive = rest.some((i) => isActive(i.href))

  // Close the sheet after navigating.
  useEffect(() => { sheet.current?.close() }, [path])

  const tab = 'relative flex min-h-[3.75rem] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium tracking-[0.01em]'
  // Active tab: brand colour plus a short indicator line along the top edge.
  const pill = (on: boolean) => `inline-flex items-center justify-center before:absolute before:top-0 before:left-1/2 before:h-0.5 before:w-8 before:-translate-x-1/2 before:rounded-full before:transition-colors ${on ? 'before:bg-brand' : 'before:bg-transparent'}`
  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line/70 bg-surface/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 md:hidden">
        <div className="mx-auto flex max-w-lg">
          {primary.map((i) => {
            const active = isActive(i.href)
            return (
              <Link key={i.href} href={i.href} aria-current={active ? 'page' : undefined} className={`${tab} ${active ? 'font-semibold text-brand' : 'text-ink-soft'}`}>
                <span className={pill(active)}><Icon d={ICON[i.href]} /></span>
                {i.short ?? i.label}
                {i.href === '/approvals' && <Count n={pendingReviews} tone="bg-warn-soft text-warn ring-1 ring-warn-line" label="pending" />}
              </Link>
            )
          })}
          <button type="button" className={`${tab} ${moreActive ? 'font-semibold text-brand' : 'text-ink-soft'}`} aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}>
            <span className={pill(moreActive)}><Icon d={ICON.more} /></span>
            More
          </button>
        </div>
      </nav>

      <dialog ref={sheet} aria-label="More" className="sheet" onClick={(e) => { if (e.target === e.currentTarget) sheet.current?.close() }}>
        <div className="p-4">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" aria-hidden="true" />
          <p className="font-semibold">{account.name}</p>
          <p className="muted capitalize">{account.role}</p>
          {rest.length > 0 && (
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {rest.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} aria-current={isActive(i.href) ? 'page' : undefined} className={`flex min-h-12 items-center gap-3 font-medium ${isActive(i.href) ? 'text-brand' : ''}`}>
                    <Icon d={ICON[i.href]} />
                    {i.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4"><InstallApp compact /></div>
          <div className="sheet-actions mt-4">
            <button type="button" className="btn-ghost" onClick={() => sheet.current?.close()}>Close</button>
            <SignOutButton className="btn-secondary w-full" />
          </div>
        </div>
      </dialog>
    </>
  )
}
