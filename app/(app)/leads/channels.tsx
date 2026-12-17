'use client'
// The Leads channels as big buttons: Harvey (cold email, only where it's
// connected), Lincoln (LinkedIn) and Scout (finds leads on Reddit and X).
// Counts are "waiting on you"; colour is never the only signal.
// Tags: LEADS UX-RESPONSIVE UX-A11Y
import { HoverLink as Link } from '@/components/ui/hover-link'
import { usePathname } from 'next/navigation'

export function ChannelSwitch({ harvey, lincoln, scout }: { harvey: number | null; lincoln: number; scout: number }) {
  const path = usePathname()
  const onLincoln = path.startsWith('/leads/linkedin')
  const onScout = path.startsWith('/leads/scout')
  const items = [
    ...(harvey === null ? [] : [{ href: '/leads', name: 'Miller', what: 'Cold email', icon: '✉', waiting: harvey, active: !onLincoln && !onScout }]),
    { href: '/leads/linkedin', name: 'Lincoln', what: 'LinkedIn', icon: 'in', waiting: lincoln, active: onLincoln },
    { href: '/leads/scout', name: 'Scout', what: 'Reddit · X', icon: '⌕', waiting: scout, active: onScout, unit: 'new' },
  ]
  return (
    <nav aria-label="Lead channels" className={`grid gap-2 sm:gap-3 ${items.length === 3 ? 'grid-cols-3 sm:max-w-3xl' : 'grid-cols-2 sm:max-w-xl'}`}>
      {items.map((c) => (
        <Link
          key={c.name}
          href={c.href}
          aria-current={c.active ? 'page' : undefined}
          className={`flex items-center gap-3 rounded-xl border p-3 transition-colors ${c.active ? 'border-brand bg-brand/10' : 'border-line bg-surface hover:bg-canvas'}`}
        >
          <span aria-hidden="true" className={`hidden size-9 shrink-0 place-items-center rounded-lg text-sm font-bold sm:grid ${c.active ? 'bg-brand text-white' : 'bg-canvas text-ink-soft'}`}>{c.icon}</span>
          <span className="min-w-0">
            <span className={`block font-semibold ${c.active ? 'text-brand' : 'text-ink'}`}>{c.name}</span>
            <span className="block truncate text-xs text-ink-soft">
              {c.what}{c.waiting > 0 ? <> · <span className="font-medium text-warn">{c.waiting} {'unit' in c ? c.unit : 'to do'}</span></> : ''}
            </span>
          </span>
        </Link>
      ))}
    </nav>
  )
}
