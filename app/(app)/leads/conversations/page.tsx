// Conversations: reply threads with intent + stage. Escalations, interested
// prospects and closing deals come first and stand out. Reply text is
// untrusted and shown as plain text.  Tags: LEADS SEC-XSS
import Link from 'next/link'
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { loadCompanies, loadConversations, loadMeetings, loadPendingOutbox, loadProspects } from '@/lib/leads/load'
import { BOOKING_LINK, intentMeta, isDate, isHot, personName, stageLabel, stageTone } from '@/lib/leads/metrics'
import { formatDateTime, utcToZonedLocal } from '@/lib/dates'
import { EmptyState, Notice } from '@/components/ui/states'
import { Pill, PlainText } from '../ui'
import { MeetingControl } from '../meeting'

export const metadata: Metadata = { title: 'Lead conversations' }

export default async function LeadConversations() {
  const ctx = await requireContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const tz = ctx.organization.timezone
  const [convos, prospects, companies, pending, meetings] = await Promise.all([loadConversations(org, 300), loadProspects(org), loadCompanies(org), loadPendingOutbox(org), loadMeetings(org)])
  const people = new Map(prospects.map((p) => [p.harvey_id, p]))
  const firms = new Map(companies.map((c) => [c.harvey_id, c]))
  const draftFor = new Set(pending.filter((o) => o.kind === 'reply').map((o) => o.conversation_harvey_id))
  const ordered = [...convos.filter(isHot), ...convos.filter((c) => !isHot(c))]

  return (
    <>
      <Notice tone="info">
        Harvey can&apos;t see Calendly bookings. When someone books via <span className="font-medium">{BOOKING_LINK}</span>, Calendly emails you: press <b>Mark meeting booked</b> on their conversation so the team sees it.
      </Notice>
      {!ordered.length ? <div className="mt-4"><EmptyState title="No replies yet." /></div> : (
        <ul className="mt-4 space-y-3">
          {ordered.map((c) => {
            const p = people.get(c.prospect_harvey_id)
            const firm = p ? firms.get(p.company_harvey_id) : undefined
            const im = intentMeta(c.intent)
            const hot = isHot(c)
            const last = c.thread.at(-1)
            const mt = meetings.get(c.prospect_harvey_id)
            return (
              <li key={c.id} className={`card ${c.intent === 'escalate' ? 'border-l-4 border-l-danger' : hot ? 'border-l-4 border-l-success' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{personName(p)}{p?.title && <span className="font-normal text-ink-soft">, {p.title}</span>}</p>
                    <p className="muted">{firm?.name ?? 'Unknown company'}{isDate(c.harvey_updated_at) && ` · updated ${formatDateTime(c.harvey_updated_at, tz)}`}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Pill tone={im.tone}>{im.label}</Pill>
                    {c.stage && <Pill tone={stageTone(c.stage)}>{stageLabel(c.stage)}</Pill>}
                    {mt && <Pill tone="success">Meeting {formatDateTime(mt.start_at, tz)}</Pill>}
                  </div>
                </div>
                {(hot || mt) && p && (
                  <div className="mt-2">
                    <MeetingControl compact prospectId={c.prospect_harvey_id}
                      meeting={mt ? { id: mt.id, local: utcToZonedLocal(mt.start_at, tz), label: formatDateTime(mt.start_at, tz), note: mt.note } : null} />
                  </div>
                )}
                {draftFor.has(c.harvey_id) && <Link href="/leads/approvals" className="link mt-2 inline-block text-sm">Harvey drafted a reply — review it →</Link>}
                {last && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm">
                      <span className="text-ink-soft">{last.sender === 'prospect' ? 'They wrote' : 'Harvey wrote'}: </span>
                      {last.content.slice(0, 140)}{last.content.length > 140 ? '…' : ''}
                      <span className="text-ink-soft"> · {c.thread.length} {c.thread.length === 1 ? 'message' : 'messages'}</span>
                    </summary>
                    <ol className="mt-3 space-y-2">
                      {c.thread.map((m, i) => (
                        <li key={i} className={`rounded-lg border p-3 ${m.sender === 'prospect' ? 'border-brand/40 bg-brand/5' : 'border-line'}`}>
                          <p className="mb-1 text-xs text-ink-soft">{m.sender === 'prospect' ? 'Prospect' : 'Harvey'}{isDate(m.timestamp) && ` · ${formatDateTime(m.timestamp, tz)}`}</p>
                          <PlainText text={m.content} />
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
