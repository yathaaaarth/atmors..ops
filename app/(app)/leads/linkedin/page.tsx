// Lincoln (LinkedIn, DM flow): paste prospects from Sales Navigator, send them
// blank connection requests, mark who accepts; Lincoln writes the first DM and
// then each reply from the whole conversation. People send everything by hand;
// OPS never logs in to or sends from LinkedIn. Profile text and their replies
// are untrusted and shown as plain text only.  Tags: LEADS SEC-XSS UX-RESPONSIVE
import Link from 'next/link'
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { loadLinkedinLeads, loadNiches, loadThreads } from '@/lib/linkedin/load'
import { loadIds } from '@/lib/outreach/load'
import { geminiReady } from '@/lib/linkedin/ai'
import { countByView, DAILY_SOFT_CAP, pickView, profileLink, STATUS_LABEL, VERDICT_LABEL, VIEWS, type LinkedinLead, type ViewKey } from '@/lib/linkedin/message'
import { dateInZone } from '@/lib/dates'
import { EmptyState, Notice } from '@/components/ui/states'
import { Pill, PlainText } from '../ui'
import { AddNiche, BulkMove, BulkStep, DmBox, LeadActions, NicheAdmin, ProspectDialog, RememberSender } from './controls'
import { PasteDialog, WriteAll } from './paste-dialog'
import { PasteReplyDialog } from './reply-dialog'

export const metadata: Metadata = { title: 'Lincoln · LinkedIn' }

const VERDICT_TONE: Record<NonNullable<LinkedinLead['reply_verdict']>, string> = { qualified: 'success', maybe: 'warn', not_qualified: 'neutral' }
const TONE: Record<LinkedinLead['status'], string> = {
  new: 'neutral', requested: 'neutral', accepted: 'warn', messaged: 'info', replied: 'warn', interested: 'success', skipped: 'neutral',
}
/** One line under the tabs: what to do on this tab. */
const HOW: Record<ViewKey, string> = {
  connect: 'Press “Find on LinkedIn” (it searches in the account you’re logged into), send a connection request with no note, then press “Request sent” (or tick several below).',
  requested: 'When someone accepts on LinkedIn, press “Accepted” (or tick several below). Lincoln then writes their first DM.',
  accepted: 'Check Lincoln’s first DM, copy it into the LinkedIn chat, send it, then press “Sent”.',
  messaged: 'Waiting for them. When they answer on LinkedIn, press “Paste their reply”.',
  replied: 'Lincoln judged their reply and drafted your answer. Edit if needed, copy, send, then press “Sent”.',
  interested: 'Qualified and interested. Keep the conversation going toward a call.',
  skipped: 'People you chose not to contact. Restore anyone to put them back.',
}

export default async function LinkedinPage({ searchParams }: { searchParams: Promise<{ show?: string; niche?: string; sender?: string }> }) {
  const ctx = await requireContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const isAdmin = ctx.role === 'admin'
  const [allLeads, ids, niches, sp] = await Promise.all([loadLinkedinLeads(org), loadIds(org), loadNiches(org), searchParams])
  // Filters: ?niche=<id>|none and ?sender=<sending ID>|none|all (empty = all).
  const niche = niches.find((n) => n.id === sp.niche) ?? null
  const nicheKey = niche ? niche.id : sp.niche === 'none' ? 'none' : ''
  const sender = ids.find((i) => i.id === sp.sender) ?? null
  const senderKey = sender ? sender.id : sp.sender === 'none' ? 'none' : ''
  const inNiche = (l: LinkedinLead) => nicheKey === '' || (nicheKey === 'none' ? l.niche_id === null : l.niche_id === nicheKey)
  const fromSender = (l: LinkedinLead) => senderKey === '' || (senderKey === 'none' ? l.outreach_id === null : l.outreach_id === senderKey)
  const leads = allLeads.filter((l) => inNiche(l) && fromSender(l))
  // Each bar counts within the other bar's choice.
  const perNiche = new Map<string, number>()
  for (const l of allLeads.filter(fromSender)) perNiche.set(l.niche_id ?? 'none', (perNiche.get(l.niche_id ?? 'none') ?? 0) + 1)
  const perSender = new Map<string, number>()
  for (const l of allLeads.filter(inNiche)) perSender.set(l.outreach_id ?? 'none', (perSender.get(l.outreach_id ?? 'none') ?? 0) + 1)
  const nicheName = new Map(niches.map((n) => [n.id, n.name]))
  const q = (show: string | null, nk: string, sk: string = senderKey || 'all') => {
    const u = new URLSearchParams()
    if (show) u.set('show', show)
    if (nk) u.set('niche', nk)
    if (sk) u.set('sender', sk)
    const s = u.toString()
    return `/leads/linkedin${s ? `?${s}` : ''}`
  }
  const ready = geminiReady()
  const canWrite = ready

  const counts = countByView(leads)
  const view = pickView(sp.show, counts)
  const statuses = VIEWS.find((v) => v.key === view)!.statuses as readonly string[]
  const shown = leads.filter((l) => statuses.includes(l.status))
  const threads = await loadThreads(org, shown.filter((l) => !['new', 'requested', 'skipped'].includes(l.status)).map((l) => l.id))

  const senders = ids.filter((i) => i.status === 'active').map((i) => ({ id: i.id, code: i.code, person: i.person }))
  const codeOf = new Map(ids.map((i) => [i.id, i.person]))
  // Connection requests sent today, per sending ID (safe pace is about 20 a day).
  const today = dateInZone(ctx.organization.timezone)
  const requestedToday = new Map<string, number>()
  for (const l of leads) {
    if (l.requested_at && dateInZone(ctx.organization.timezone, new Date(l.requested_at)) === today) {
      const k = l.outreach_id ?? ''
      requestedToday.set(k, (requestedToday.get(k) ?? 0) + 1)
    }
  }
  const people = shown.map((l) => ({ id: l.id, name: l.name }))

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Niches" className="flex flex-wrap gap-2">
          {[{ key: '', label: 'All niches', n: allLeads.filter(fromSender).length }, ...niches.map((x) => ({ key: x.id, label: x.name, n: perNiche.get(x.id) ?? 0 })),
            ...((perNiche.get('none') ?? 0) > 0 ? [{ key: 'none', label: 'No niche', n: perNiche.get('none') ?? 0 }] : [])].map((x) => (
            <Link key={x.key || 'all'} href={q(null, x.key)} aria-current={x.key === nicheKey ? 'page' : undefined}
              className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm font-medium ${x.key === nicheKey ? 'border-brand bg-brand/10 text-brand' : 'border-line text-ink-soft hover:text-ink'}`}>
              {x.label} <span className="tabular-nums">{x.n}</span>
            </Link>
          ))}
        </nav>
        <AddNiche />
        {isAdmin && niche && <NicheAdmin niche={niche} />}
      </div>

      <RememberSender current={sp.sender ?? null} valid={[...ids.map((i) => i.id), 'none', 'all']} />
      <nav aria-label="Sending IDs" className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
        {[{ key: 'all', label: 'All IDs', n: allLeads.filter(inNiche).length },
          ...ids.filter((i) => i.status === 'active' || (perSender.get(i.id) ?? 0) > 0).map((i) => ({ key: i.id, label: i.person, n: perSender.get(i.id) ?? 0 })),
          ...((perSender.get('none') ?? 0) > 0 ? [{ key: 'none', label: 'No ID', n: perSender.get('none') ?? 0 }] : [])].map((x) => {
          const active = x.key === (senderKey || 'all')
          return (
            <Link key={x.key} href={q(null, nicheKey, x.key)} aria-current={active ? 'page' : undefined}
              className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm font-medium ${active ? 'border-brand bg-brand/10 text-brand' : 'border-line text-ink-soft hover:text-ink'}`}>
              {x.label} <span className="tabular-nums">{x.n}</span>
            </Link>
          )
        })}
      </nav>

      <nav aria-label="Lincoln" className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
        {VIEWS.map((v) => (
          <Link key={v.key} href={q(v.key, nicheKey)} aria-current={v.key === view ? 'page' : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${v.key === view ? 'border-brand text-brand' : 'border-transparent text-ink-soft hover:text-ink'}`}>
            {v.label} <span className="tabular-nums text-ink-soft">{counts[v.key]}</span>
          </Link>
        ))}
      </nav>

      <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="muted max-w-2xl">{HOW[view]}</p>
        <div className="flex flex-wrap gap-2">
          <PasteDialog senders={senders} canRead={ready} niches={niches} defaultNiche={niche?.id ?? null} defaultSender={sender?.id ?? null} />
          <ProspectDialog senders={senders} niches={niches} defaultNiche={niche?.id ?? null} defaultSender={sender?.id ?? null} trigger="Add prospect" />
        </div>
      </div>

      <div className="mb-4 space-y-2">
        {!ready && <Notice tone="info">Gemini isn’t connected yet (GEMINI_API_KEY in Vercel). Until then, write DMs yourself; pasting pages and judging replies need it.</Notice>}
        {requestedToday.size > 0 && (
          <ul className="flex flex-wrap gap-2 text-sm" aria-label="Requests sent today">
            {[...requestedToday.entries()].map(([k, n]) => (
              <li key={k || 'none'}>
                <Pill tone={n >= DAILY_SOFT_CAP ? 'warn' : 'neutral'}>
                  {k ? codeOf.get(k) ?? 'Unknown ID' : 'No ID'}: {n} requests today{n >= DAILY_SOFT_CAP ? ' — that’s a full day, stop here' : ''}
                </Pill>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(view === 'connect' || view === 'requested') && people.length > 0 && (
        <div className="mb-3 flex flex-wrap items-start gap-2">
          {view === 'connect' && <BulkMove people={shown.map((l) => ({ id: l.id, name: l.name, sender: l.outreach_id }))} senders={senders} />}
          {view === 'connect' && <BulkStep people={people} step="request" label="Mark several as requested" aiReady={canWrite} />}
          {view === 'requested' && <BulkStep people={people} step="accept" label="Mark several as accepted" aiReady={canWrite} />}
        </div>
      )}
      {view === 'accepted' && canWrite && <div className="mb-3"><WriteAll ids={shown.filter((l) => !l.draft).map((l) => l.id)} /></div>}

      {shown.length === 0
        ? <EmptyState title={leads.length ? 'Nobody here right now.' : 'No LinkedIn prospects yet.'}>
            {leads.length ? 'Pick another tab above.' : niche ? `No prospects in ${niche.name} yet. Press “Paste from Sales Navigator” to bring in a page of 25.` : 'Press “Paste from Sales Navigator” to bring in a page of 25.'}
          </EmptyState>
        : (
          <ul className="space-y-3">
            {shown.map((l) => {
              const thread = threads.get(l.id) ?? []
              const link = profileLink(l)
              const isSalesNav = l.profile_url.includes('/sales/')
              const dmDue = l.status === 'accepted' || l.status === 'replied' || l.status === 'interested'
              return (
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
                          {isSalesNav
                            ? <a href={l.profile_url} target="_blank" rel="noopener noreferrer" className="link">Sales Navigator ↗</a>
                            : <a href={link.href} target="_blank" rel="noopener noreferrer" className="link">Profile ↗</a>}
                        </p>
                        <p className="mt-1 text-sm"><span className="font-medium">Signal:</span> {l.buying_signal}{!niche && l.niche_id && nicheName.get(l.niche_id) ? <span className="text-ink-soft"> · {nicheName.get(l.niche_id)}</span> : null}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Pill tone={TONE[l.status]}>{STATUS_LABEL[l.status]}</Pill>
                        {l.reply_verdict && <Pill tone={VERDICT_TONE[l.reply_verdict]}>{VERDICT_LABEL[l.reply_verdict]}</Pill>}
                        <ProspectDialog lead={l} senders={senders} niches={niches} trigger="Edit details" triggerClass="btn-ghost btn-sm" />
                      </div>
                    </header>

                    {thread.length > 0 && (
                      <section aria-label="Conversation" className="space-y-2">
                        {l.reply_reason && <p className="text-sm text-ink-soft">Lincoln: {l.reply_reason}</p>}
                        <ol className="max-h-96 space-y-2 overflow-y-auto">
                          {thread.map((m, i) => (
                            <li key={i} className={`rounded-lg p-2.5 text-sm ${m.direction === 'out' ? 'ml-6 bg-brand/5' : 'mr-6 bg-canvas'}`}>
                              <p className="mb-1 text-xs font-medium text-ink-soft">{m.direction === 'out' ? 'You' : l.name}</p>
                              <PlainText text={m.body} />
                            </li>
                          ))}
                        </ol>
                      </section>
                    )}

                    {dmDue && (l.draft
                      ? <DmBox key={l.draft} id={l.id} draft={l.draft} profileUrl={link.href} direct={link.direct}
                          label={l.status === 'accepted' ? 'First DM (Lincoln’s draft — edit freely)' : 'Your reply (Lincoln’s draft — edit freely)'} />
                      : <DmBox key={`empty-${l.id}`} id={l.id} draft="" profileUrl={link.href} direct={link.direct}
                          label={l.status === 'accepted' ? 'First DM (write it, or press “Write with Lincoln”)' : 'Your reply'} />)}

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

                    <div className="flex flex-wrap items-center gap-2">
                      {(l.status === 'messaged' || l.status === 'replied' || l.status === 'interested') && (
                        <PasteReplyDialog id={l.id} name={l.name} again={l.status !== 'messaged'} ready={ready} />
                      )}
                      <LeadActions lead={l} isAdmin={isAdmin} aiReady={canWrite} />
                    </div>
                  </article>
                </li>
              )
            })}
          </ul>
        )}
    </>
  )
}
