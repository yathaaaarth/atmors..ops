// Small shared pieces for the outreach tracker pages (server-safe).  Tags: OUTREACH
import Link from 'next/link'
import { addDays } from '@/lib/dates'
import { fmtLong, STATUS_META, type IdStatus } from '@/lib/outreach/metrics'
import { DateJump } from './controls'

export function Chip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={on ? 'true' : undefined}
      className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium md:min-h-8 ${on ? 'border-ink bg-ink text-surface' : 'border-line bg-surface text-ink-soft hover:text-ink'}`}
    >
      {children}
    </Link>
  )
}

export function StatusPill({ status }: { status: IdStatus }) {
  const m = STATUS_META[status]
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${m.tone}`}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {m.label}
    </span>
  )
}

export function Bar({ value, className = '' }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-line ${className}`} role="presentation">
      <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
    </div>
  )
}

/** Previous / next day with a date picker; keeps the page's other query params. */
export function DateBar({ base, date, today, params = {} }: { base: string; date: string; today: string; params?: Record<string, string> }) {
  const href = (d: string) => `${base}?${new URLSearchParams({ ...params, date: d })}`
  const isToday = date === today
  const sub = isToday ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : date.slice(0, 4)
  return (
    <div className="mb-4 flex items-center gap-2">
      <Link href={href(addDays(date, -1))} className="btn-secondary btn-sm px-2.5" aria-label="Previous day">‹</Link>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xl font-semibold tracking-[-0.02em]">{fmtLong(date)}</p>
        <p className="muted">{sub}</p>
      </div>
      <DateJump base={base} date={date} today={today} params={params} />
      {!isToday && <Link href={href(today)} className="btn-secondary btn-sm">Today</Link>}
      {isToday
        ? <span className="btn-secondary btn-sm px-2.5 opacity-40" aria-disabled="true">›</span>
        : <Link href={href(addDays(date, 1))} className="btn-secondary btn-sm px-2.5" aria-label="Next day">›</Link>}
    </div>
  )
}
