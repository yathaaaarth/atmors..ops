// Lincoln (LinkedIn outreach, copy and paste): add a prospect from LinkedIn, Claude
// drafts a connection note under 300 characters, an admin approves it, and a
// person sends it by hand. OPS never logs in to or sends from LinkedIn.
// Profile text and notes are untrusted and shown as plain text only.
// Tags: LEADS SEC-XSS UX-RESPONSIVE
import Link from 'next/link'
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { loadLinkedinLeads, loadSettings } from '@/lib/linkedin/load'
import { loadIds } from '@/lib/outreach/load'
import { providerReady } from '@/lib/linkedin/ai'
import { countByView, DAILY_SOFT_CAP, MAX_CHARS, MODELS, pickView, STATUS_LABEL, VIEWS, type LinkedinLead } from '@/lib/linkedin/message'
import { dateInZone } from '@/lib/dates'
import { EmptyState, Notice } from '@/components/ui/states'
import { Pill, PlainText } from '../ui'
import { LeadActions, ModelForm, PitchForm, ProspectDialog } from './controls'
import { PasteDialog, WriteAll } from './paste-dialog'

export const metadata: Metadata = { title: 'Lincoln · LinkedIn' }

const TONE: Record<LinkedinLead['status'], string> = {
  new: 'neutral', draft: 'warn', approved: 'info', sent: 'neutral', replied: 'info', interested: 'success', skipped: 'neutral',
}

export default async function LinkedinPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const ctx = await requireContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const isAdmin = ctx.role === 'admin'
  const [leads, settings, ids, sp] = await Promise.all([loadLinkedinLeads(org), loadSettings(org), loadIds(org), searchParams])
  const { pitch, model, readModel } = settings
  const writer = MODELS.find((m) => m.id === model)!
  const reader = MODELS.find((m) => m.id === readModel)!
  const keyFor = (m: (typeof MODELS)[number]) => (m.provider === 'google' ? 'GEMINI_API_KEY' : 'ANTHROPIC_API_KEY')
  const writerReady = providerReady(model)
  const readerReady = providerReady(readModel)
  const canWrite = writerReady && Boolean(pitch)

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
      <nav aria-label="Lincoln" className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
        {VIEWS.map((v) => (
          <Link key={v.key} href={`/leads/linkedin?show=${v.key}`} aria-current={v.key === view ? 'page' : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${v.key === view ? 'border-brand text-brand' : 'border-transparent text-ink-soft hover:text-ink'}`}>
            {v.label} <span className="tabular-nums text-ink-soft">{counts[v.key]}</span>
          </Link>
        ))}
      </nav>

      <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="muted max-w-2xl">
          Lincoln drafts a LinkedIn note under {MAX_CHARS} characters for each prospect with a buying signal. Approve it,
          then copy it and send it yourself on LinkedIn. Nothing is sent automatically.
        </p>
        <div className="flex flex-wrap gap-2">
          <PasteDialog senders={senders} claudeReady={canWrite} canRead={readerReady} />
          <ProspectDialog senders={senders} trigger="Add prospect" autoWrite={canWrite} />
        </div>
      </div>
      {view === 'write' && canWrite && <div className="mb-3"><WriteAll ids={shown.map((l) => l.id)} /></div>}

      <div className="mb-4 space-y-2">
        {!pitch && <Notice tone="warn">Lincoln needs to know what you offer before it can write notes.{isAdmin ? ' Add it below.' : ' An admin adds it.'}</Notice>}
        {!writerReady && <Notice tone="info">{writer.label} isn’t connected yet ({keyFor(writer)} in Vercel). Until then, write the notes yourself or pick another model in Lincoln settings.</Notice>}
        {writerReady && !readerReady && <Notice tone="info">{reader.label} isn’t connected yet ({keyFor(reader)} in Vercel), so Paste from Sales Navigator won’t work until you add it or pick another reading model.</Notice>}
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
        <details className="card" open={!pitch && isAdmin}>
          <summary className="cursor-pointer text-sm font-medium">
            Lincoln settings <span className="font-normal text-ink-soft">· {writer.label} writes, {reader.label} reads{pitch ? '' : ' · pitch missing'}</span>
          </summary>
          <div className="mt-3 grid gap-5 md:grid-cols-2">
            <div>
              <h3 className="label">What you offer <span className="font-normal text-ink-soft">(used in every note)</span></h3>
              {isAdmin ? <PitchForm pitch={pitch} /> : <p className="text-sm">{pitch || 'Not set yet.'}</p>}
            </div>
            <div>
              <h3 className="label">Models</h3>
              {isAdmin
                ? <ModelForm model={model} readModel={readModel} />
                : <p className="text-sm">{writer.label} writes the notes; {reader.label} reads pasted pages.</p>}
            </div>
          </div>
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-ink-soft">What each model does</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="table">
                <thead><tr><th>Model</th><th>Good for</th><th>Free tier</th><th>Paid, per note</th><th>Status</th></tr></thead>
                <tbody>
                  {MODELS.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap font-medium">{m.label}</td>
                      <td className="min-w-64">{m.what}</td>
                      <td>{m.free ? 'Yes' : 'No'}</td>
                      <td className="whitespace-nowrap">{m.cost}</td>
                      <td>{'status' in m ? m.status : 'Stable'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint mt-2">Free tier: $0 with a free Gemini key, but with daily request limits, and Google may use what is sent (prospects’ names and posts) to improve its products. The paid tier doesn’t. Costs are rough estimates.</p>
            </div>
          </details>
        </details>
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
                          {l.message.length}/{MAX_CHARS} characters · {l.message_source === 'claude' ? 'written by Lincoln' : 'written by hand'}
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

                  <LeadActions lead={l} isAdmin={isAdmin} claudeReady={canWrite} />
                </article>
              </li>
            ))}
          </ul>
        )}
    </>
  )
}
