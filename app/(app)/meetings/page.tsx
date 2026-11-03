// Meetings by day: every Calendly booking on the chosen date (org time zone).
// Tags: MEETINGS
import Link from 'next/link'
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { addDays, dateInZone } from '@/lib/dates'
import { harveyPeople, loadMeetingsBetween } from '@/lib/meetings/load'
import { isoDate } from '@/lib/validation/schemas'
import { EmptyState } from '@/components/ui/states'
import { DayPicker } from './controls'
import { MeetingCard, dayRange } from './ui'

export const metadata: Metadata = { title: 'Meetings' }

const fmtDay = (d: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T00:00:00Z`))

export default async function MeetingsByDay({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const ctx = await requireContext(['admin', 'reviewer'])
  const tz = ctx.organization.timezone
  const today = dateInZone(tz)
  const raw = (await searchParams).date
  const date = raw && isoDate.safeParse(raw).success ? raw : today
  const { from, to } = dayRange(date, tz)
  const [meetings, people] = await Promise.all([loadMeetingsBetween(ctx.organization.id, from, to), harveyPeople(ctx.organization.id)])
  const live = meetings.filter((m) => m.status === 'booked')
  const isPast = date < today
  const sub = date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : date === addDays(today, -1) ? 'Yesterday' : ''

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/meetings?date=${addDays(date, -1)}`} className="btn-secondary btn-sm px-2.5" aria-label="Previous day">‹</Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-semibold tracking-[-0.02em]">{fmtDay(date)}</p>
          <p className="muted">{sub}{sub && ' · '}{live.length} {live.length === 1 ? 'meeting' : 'meetings'}</p>
        </div>
        <DayPicker date={date} />
        {date !== today && <Link href="/meetings" className="btn-secondary btn-sm">Today</Link>}
        <Link href={`/meetings?date=${addDays(date, 1)}`} className="btn-secondary btn-sm px-2.5" aria-label="Next day">›</Link>
      </div>
      {meetings.length === 0
        ? <EmptyState title="No meetings booked for this day." />
        : <ul className="space-y-3">{meetings.map((m) => <MeetingCard key={m.id} m={m} timeZone={tz} people={people} showOutcome={isPast || date === today} />)}</ul>}
    </>
  )
}
