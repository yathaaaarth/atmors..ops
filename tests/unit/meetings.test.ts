// Calendly → meeting rows mapping, change detection and the Harvey tag.  Tags: MEETINGS
import { describe, expect, it } from 'vitest'
import { bookedByHarvey, eventsToRefresh, toRows, type CalendlyEvent } from '@/lib/meetings/calendly'

const event: CalendlyEvent = {
  uri: 'https://api.calendly.com/scheduled_events/E1', name: '20 Minute Meeting', status: 'active',
  start_time: '2026-11-20T10:00:00.000000Z', end_time: '2026-11-20T10:20:00.000000Z', updated_at: '2026-11-03T08:00:00Z',
  location: { type: 'google_conference', join_url: 'https://meet.google.com/xyz' },
}

describe('toRows', () => {
  it('maps one row per invitee with tracking, answers and status', () => {
    const rows = toRows(event, [
      { uri: 'https://api.calendly.com/scheduled_events/E1/invitees/I1', name: 'Pat Founder', email: 'Pat@Acme.io', status: 'active',
        questions_and_answers: [{ question: 'Company', answer: 'Acme' }], tracking: { utm_source: 'Harvey' }, created_at: '2026-11-03T07:00:00Z' },
      { uri: 'https://api.calendly.com/scheduled_events/E1/invitees/I2', email: 'x@y.z', status: 'canceled', cancellation: { reason: 'Busy' }, rescheduled: true },
    ])
    expect(rows[0]).toMatchObject({ email: 'pat@acme.io', utm_source: 'harvey', status: 'booked', join_url: 'https://meet.google.com/xyz',
      answers: [{ question: 'Company', answer: 'Acme' }], booked_at: '2026-11-03T07:00:00Z', event_name: '20 Minute Meeting' })
    expect(rows[1]).toMatchObject({ status: 'cancelled', cancel_reason: 'Busy', rescheduled: true, name: '', utm_source: '' })
  })

  it('a cancelled event cancels its invitees; non-http locations are not links', () => {
    const [r] = toRows({ ...event, status: 'canceled', location: { type: 'physical', location: 'Office, 2nd floor' } },
      [{ uri: 'https://api.calendly.com/scheduled_events/E1/invitees/I3', status: 'active' }])
    expect(r).toMatchObject({ status: 'cancelled', join_url: '' })
  })
})

describe('eventsToRefresh', () => {
  it('fetches invitees only for new or changed events', () => {
    const stored = new Map<string, string | null>([[event.uri, '2026-11-03T08:00:00Z']])
    expect(eventsToRefresh([event], stored)).toEqual([])
    expect(eventsToRefresh([{ ...event, updated_at: '2026-11-03T09:00:00Z' }], stored)).toHaveLength(1)
    expect(eventsToRefresh([{ ...event, uri: 'https://api.calendly.com/scheduled_events/E2' }], stored)).toHaveLength(1)
  })
})

describe('booked by Harvey', () => {
  it('from the tracked link or an email Harvey found', () => {
    const harvey = new Set(['pat@acme.io'])
    expect(bookedByHarvey({ utm_source: 'harvey', invitee_email: 'other@x.io' }, harvey)).toBe(true)
    expect(bookedByHarvey({ utm_source: '', invitee_email: 'Pat@Acme.io' }, harvey)).toBe(true)
    expect(bookedByHarvey({ utm_source: 'linkedin', invitee_email: 'someone@else.io' }, harvey)).toBe(false)
    expect(bookedByHarvey({ utm_source: '', invitee_email: '' }, harvey)).toBe(false)
  })
})
