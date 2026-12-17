'use client'
// Scout's three sources: Reddit, X and LinkedIn (LinkedIn comes later).  Tags: LEADS UX-RESPONSIVE
import { HoverLink as Link } from '@/components/ui/hover-link'
import { usePathname } from 'next/navigation'

export function ScoutTabs({ counts }: { counts: { reddit: number; x: number } }) {
  const path = usePathname()
  const tabs = [
    { href: '/leads/scout/reddit', label: 'Reddit', n: counts.reddit },
    { href: '/leads/scout/x', label: 'X', n: counts.x },
    { href: '/leads/scout/linkedin', label: 'LinkedIn', n: 0, later: true },
  ]
  return (
    <nav aria-label="Scout sources" className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
      {tabs.map((t) => {
        const active = path.startsWith(t.href)
        return (
          <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined}
            className={`-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${active ? 'border-brand text-brand' : 'border-transparent text-ink-soft hover:text-ink'}`}>
            {t.label}
            {t.n > 0 && <span className="rounded-full bg-warn-soft px-1.5 text-xs font-semibold text-warn">{t.n}</span>}
            {t.later && <span className="text-xs font-normal text-ink-soft">later</span>}
          </Link>
        )
      })}
    </nav>
  )
}
