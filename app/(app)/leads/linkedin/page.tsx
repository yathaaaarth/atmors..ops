// LinkedIn outreach, copy and paste: add a prospect from LinkedIn, Claude
// drafts a connection note under 300 characters, an admin approves it, and a
// person sends it by hand. OPS never logs in to or sends from LinkedIn.
// Profile text and notes are untrusted and shown as plain text only.
// Tags: LEADS SEC-XSS UX-RESPONSIVE
import Link from 'next/link'
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { loadLinkedinLeads, loadPitch } from '@/lib/linkedin/load'
import { loadIds } from '@/lib/outreach/load'
import { claudeConfigured } from '@/lib/linkedin/draft'
import { countByView, DAILY_SOFT_CAP, MAX_CHARS, pickView, STATUS_LABEL, VIEWS, type LinkedinLead } from '@/lib/linkedin/message'
import { dateInZone } from '@/lib/dates'
import { EmptyState, Notice } from '@/components/ui/states'
import { Pill, PlainText } from '../ui'
import { LeadActions, PitchForm, ProspectDialog } from './controls'

export const metadata: Metadata = { title: 'LinkedIn outreach' }

const TONE: Record<LinkedinLead['status'], string> = {
  new: 'neutral', draft: 'warn', approved: 'info', sent: 'neutral', replied: 'info', interested: 'success', skipped: 'neutral',
}

export default async function LinkedinPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const ctx = await requireContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const isAdmin = ctx.role === 'admin'
  const [leads, pitch, ids, sp] = await Promise.all([loadLinkedinLeads(org), loadPitch(org), loadIds(org), searchParams])
  const claudeReady = claudeConfigured()

  const counts = countByView(leads)
  const view = pickView(sp.show, counts)
  const statuses = VIEWS.find((v) => v.key === view)!.statuses as readonly string[]
  const shown = leads.filter((l) => statuses.includes(l.status))

  const senders = ids.filter((i) => i.status === 'active').map((i) => ({ id: i.id, code: i.code, person: i.person }))
  const codeOf = new Map(ids.map((i) => [i.id, `${i.code} · ${i.person}`]))
  // Sent today from this page, per sending ID (the playbook's safe pace is ~20 a day).
  const today = dateInZone(ctx.organization.timezone)
  const sentToday = new Map<string, number>()
  for (const l of leads) {
    if (l.sent_at && dateInZone(ctx.organization.timezone, new Date(l.sent_at)) === today) {
      const k = l.outreach_id ?? ''
      sentToday.set(k, (sentToday.get(k) ?? 0) + 1)
    }
  }

  return (
    <>
      <section className="card mb-4 space-y-3">
        <p className="muted">
          Add someone from LinkedIn with a buying signal, let Claude draft a note under {MAX_CHARS} characters, approve it,
          then copy it and send it yourself on LinkedIn. Nothing is sent automatically.
        </p>
        {isAdmin
          ? <PitchForm pitch={pitch} />
          : <p className="text-sm"><span className="font-medium">What we offer:</span> {pitch || 'not set yet (an admin adds it)'}</p>}
        {!pitch && <Notice tone="warn">Claude needs the pitch (what you offer) before it can write notes.</Notice>}
        {!claudeReady && <Notice tone="info">Claude isn’t connected yet (ANTHROPIC_API_KEY in Vercel). Until then, write the notes yourself.</Notice>}
        {sentToday.size > 0 && (
          <ul className="flex flex-wrap gap-2 text-sm" aria-label="Sent today">
            {[...sentToday.entries()].map(([k, n]) => (
              <li key={k || 'none'}>
                <Pill tone={n >= DAILY_SOFT_CAP ? 'warn' : 'neutral'}>
                  {k ? codeOf.get(k) ?? 'Unknown ID' : 'No ID'}: {n} sent today{n >= DAILY_SOFT_CAP ? ' — that’s a full day, stop here' : ''}
                </Pill>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter prospects" className="-mx-1 flex gap-1 overflow-x-auto px-1">
          {VIEWS.map((v) => (
            <Link key={v.key} href={`/leads/linkedin?show=${v.key}`} aria-current={v.key === view ? 'page' : undefined}
              className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm font-medium ${v.key === view ? 'border-brand bg-brand/10 text-brand' : 'border-line text-ink-soft hover:text-ink'}`}>
              {v.label} <span className="tabular-nums">{counts[v.key]}</span>
            </Link>
          ))}
        </nav>
        <ProspectDialog senders={senders} trigger="Add prospect" />
      </div>

      {shown.length === 0
        ? <EmptyState title={leads.length ? 'Nobody here right now.' : 'No LinkedIn prospects yet.'}>
            {leads.length ? 'Pick another filter above.' : 'Press “Add prospect” and paste someone’s details from LinkedIn.'}
          </EmptyState>
        : (
          <ul className="space-y-3">
            {shown.map((l) => (
              <li key={l.id}>
                <article className="card space-y-3" aria-label={l.name}>
                  <header className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-semibold break-words">
                        {l.name}{l.headline && <span className="font-normal text-ink-soft"> · {l.headline}</span>}
                      </h2>
                      <p className="muted break-words">
                        {[l.company, l.outreach_id ? `from ${codeOf.get(l.outreach_id) ?? 'unknown ID'}` : null].filter(Boolean).join(' · ') || '—'}
                        {' · '}
                        <a href={l.profile_url} target="_blank" rel="noopener noreferrer" className="link">Profile ↗</a>
                      </p>
                      <p className="mt-1 text-sm"><span className="font-medium">Signal:</span> {l.buying_signal}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Pill tone={TONE[l.status]}>{STATUS_LABEL[l.status]}</Pill>
                      <ProspectDialog lead={l} senders={senders} trigger="Edit details" triggerClass="btn-ghost btn-sm" />
                    </div>
                  </header>

                  {l.message
                    ? (
                      <div>
                        <PlainText text={l.message} className="rounded-md bg-canvas p-3" />
                        <p className="hint">
                          {l.message.length}/{MAX_CHARS} characters · {l.message_source === 'claude' ? 'written by Claude' : 'written by hand'}
                        </p>
                      </div>
                    )
                    : <p className="muted">No note yet.</p>}

                  {(l.about || l.recent_posts || l.notes) && (
                    <details className="text-sm">
                      <summary className="cursor-pointer text-ink-soft">What we know about them</summary>
                      <div className="mt-2 space-y-2">
                        {l.about && <div><p className="font-medium">About</p><PlainText text={l.about} className="max-h-48 overflow-y-auto" /></div>}
                        {l.recent_posts && <div><p className="font-medium">Recent posts</p><PlainText text={l.recent_posts} className="max-h-48 overflow-y-auto" /></div>}
                        {l.notes && <div><p className="font-medium">Notes</p><PlainText text={l.notes} /></div>}
                      </div>
                    </details>
                  )}

                  <LeadActions lead={l} isAdmin={isAdmin} claudeReady={claudeReady && Boolean(pitch)} />
                </article>
              </li>
            ))}
          </ul>
        )}
    </>
  )
}
