// Phone navigation: bell in the header, thumb-reach tab bar at the bottom with
// the first four role items, and a "More" sheet for the rest + account.
// Same role filter as AppNav (convenience only — server re-checks access).
// Tags: UX-RESPONSIVE §8 IA
'use client'
import { useEffect, useRef } from 'react'
import { HoverLink as Link } from '@/components/ui/hover-link'
import { usePathname } from 'next/navigation'
import type { Role } from '@/lib/types'
import { NAV_ITEMS } from './app-nav'
import { SignOutButton } from './notification-popups'
import { InstallApp } from './install-app'

const ICON: Record<string, string> = {
  '/dashboard': 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  '/my-work': 'M9 11l3 3 8-8M20 12v7a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1h11',
  '/tasks': 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  '/outreach': 'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z',
  '/leads': 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM19 8v6M22 11h-6',
  '/meetings': 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z',
  '/content': 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01',
  '/audit': 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.35-4.35M8 11l2 2 4-4',
  '/approvals': 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3zM9 12l2 2 4-4',
  '/help': 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.1 9a3 3 0 015.8 1c0 2-3 3-3 3M12 17h.01',
  '/reports': 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  '/docs': 'M14 3H6a1 1 0 00-1 1v16a1 1 0 001 1h12a1 1 0 001-1V8l-5-5zM14 3v5h5M9 13h6M9 17h6',
  '/team':'M16 19v-1a4 4 0 00-4-4H6a4 4 0 00-4 4v1M9 10a3 3 0 100-6 3 3 0 000 6zM22 19v-1a4 4 0 00-3-3.9M16 4.1a3 3 0 010 5.8',
  '/settings': 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-2.9 1.2V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-2.9-1.2l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.7 1.7 0 003 15H3a2 2 0 110-4h.1a1.7 1.7 0 001.2-2.9l-.1-.1a2 2 0 112.8-2.8l.1.1A1.7 1.7 0 009 3.1V3a2 2 0 114 0v.1a1.7 1.7 0 002.9 1.2l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 001.2 2.9H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  more: 'M4 6h16M4 12h16M4 18h16',
  bell: 'M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
}

function Icon({ d }: { d: string | undefined }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  )
}

function Count({ n, tone, label }: { n: number; tone: string; label: string }) {
  if (n <= 0) return null
  return (
    <span className={`absolute top-1.5 left-1/2 ml-1.5 min-w-[18px] rounded-full px-1 text-center text-[10px] font-semibold leading-[18px] ring-2 ring-surface ${tone}`}>
      {n > 99 ? '99+' : n}<span className="sr-only"> {label}</span>
    </span>
  )
}

/** Bell shown in the phone header (desktop has it in AppNav). */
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
