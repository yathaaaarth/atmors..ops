'use client'
// Scout's board for one platform. The server sends the posts once; status
// tabs and the fit filter work here in the browser, and a status change
// updates this copy at once (a fresh server render replaces it). Gemini scores
// new posts in the background while the page is open. Post text is untrusted:
// shown as plain text only, links only to the platform itself.
// Tags: LEADS SEC-XSS UX-RESPONSIVE UX-STATES
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'
import { useRefresh } from '@/lib/client/use-refresh'
import { EmptyState, Notice } from '@/components/ui/states'
import { ago, contactUrl, fitBand, profileUrl, SCOUT_STATUSES, type ScoutLead, type ScoutPlatform, type ScoutSearch, type ScoutStatus } from '@/lib/scout/types'
import { Pill, PlainText } from '../ui'
import { Searches } from './searches'

type Props = { platform: ScoutPlatform; leads: ScoutLead[]; searches: ScoutSearch[]; unscored: number; hasProfile: boolean; isAdmin: boolean; now: number }
type FitFilter = 'good' | 'all'

const PAGE = 30

/** A copy of server data that local changes can update; a fresh server render replaces it. */
function useLocalCopy<T>(fromServer: T) {
  const [base, setBase] = useState(fromServer)
  const [value, setValue] = useState(fromServer)
  if (base !== fromServer) { setBase(fromServer); setValue(fromServer) }
  return [value, setValue] as const
}

export function ScoutBoard({ platform, leads: fromServer, searches, unscored, hasProfile, isAdmin, now }: Props) {
  const [leads, setLeads] = useLocalCopy(fromServer)
  const [view, setView] = useState<ScoutStatus>('new')
  const [fit, setFit] = useState<FitFilter>('good')
  const [shown, setShown] = useState(PAGE)
  const [, refresh] = useRefresh()
  const name = platform === 'x' ? 'X' : 'Reddit'

  const counts = useMemo(() => {
    const c = Object.fromEntries(SCOUT_STATUSES.map((s) => [s.id, 0])) as Record<ScoutStatus, number>
    for (const l of leads) c[l.status] += 1
    return c
  }, [leads])

  const inView = useMemo(() => leads.filter((l) => l.status === view), [leads, view])
  const low = inView.filter((l) => fitBand(l.fit) === 'low')
  const list = useMemo(() => {
    const xs = view === 'new' && fit === 'good' ? inView.filter((l) => fitBand(l.fit) !== 'low') : inView
    // New: best fit first (unscored after scored), then newest. Others: most recently moved.
    return [...xs].sort(view === 'new'
      ? (a, b) => (b.fit ?? -1) - (a.fit ?? -1) || b.found_at.localeCompare(a.found_at)
      : (a, b) => (b.status_at ?? '').localeCompare(a.status_at ?? ''))
  }, [inView, view, fit])

  async function move(ids: string[], status: ScoutStatus, quiet = false) {
    const before = leads
    const at = new Date().toISOString()
    setLeads((ls) => ls.map((l) => (ids.includes(l.id) ? { ...l, status, status_at: at } : l)))
    const res = await api('/api/leads/scout/status', 'POST', { ids, status })
    if (!res.ok) { setLeads(before); toast(res.message, 'error'); return }
    if (!quiet) toast(ids.length === 1 ? `Moved to ${label(status)}` : `${ids.length} moved to ${label(status)}`)
  }

  const patch = (id: string, change: Partial<ScoutLead>) => setLeads((ls) => ls.map((l) => (l.id === id ? { ...l, ...change } : l)))

  return (
    <div className="space-y-4">
      <Searches platform={platform} searches={searches} open={searches.length === 0} />

      {!hasProfile && (
        <Notice tone="warn">
          Gemini can&apos;t judge posts until it knows what your company sells. {isAdmin ? 'Add it' : 'An admin adds it'} in Settings → Company profile.
        </Notice>
      )}
      {hasProfile && <AutoScore unscored={unscored} onDone={refresh} />}

      <nav aria-label="Status" className="-mx-1 flex gap-1 overflow-x-auto px-1">
        {SCOUT_STATUSES.map((s) => {
          const active = s.id === view
          return (
            <button key={s.id} type="button" aria-pressed={active} title={s.hint} onClick={() => { setView(s.id); setShown(PAGE) }}
              className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-medium ${active ? 'border-brand bg-brand/10 text-brand' : 'border-line bg-surface text-ink-soft hover:text-ink'}`}>
              {s.label} <span className="font-normal opacity-80">{counts[s.id]}</span>
            </button>
          )
        })}
      </nav>

      {view === 'new' && inView.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={fit === 'all'} onChange={(e) => { setFit(e.target.checked ? 'all' : 'good'); setShown(PAGE) }} />
            Show low fit ({low.length})
          </label>
          {low.length > 0 && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => void move(low.map((l) => l.id), 'skipped')}>
              Skip all {low.length} low fit
            </button>
          )}
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState title={emptyTitle(view, inView.length, name)}>
          {view === 'new'
            ? inView.length ? 'Only low-fit posts are left here. Tick “Show low fit” to look through them.'
              : searches.length ? `New posts from ${name} show up here after the laptop's next run.` : 'Add what to look for above, then press Run now.'
            : SCOUT_STATUSES.find((s) => s.id === view)!.hint + '.'}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {list.slice(0, shown).map((l) => (
            <li key={l.id}><LeadCard lead={l} now={now} onMove={(s) => void move([l.id], s)} onPatch={(c) => patch(l.id, c)} /></li>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <div className="text-center">
          <button type="button" className="btn-secondary btn-sm" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button>
        </div>
      )}
    </div>
  )
}

const label = (s: ScoutStatus) => SCOUT_STATUSES.find((x) => x.id === s)!.label

function emptyTitle(view: ScoutStatus, inView: number, name: string) {
  if (view === 'new') return inView ? 'No good-fit posts right now' : `No new ${name} posts`
  return `Nothing in ${label(view)}`
}

/** While the page is open, Gemini scores new posts in batches until none are left. */
function AutoScore({ unscored, onDone }: { unscored: number; onDone: () => void }) {
  const [left, setLeft] = useState(unscored)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const started = useRef(false)

  async function run() {
    setRunning(true)
    setError(null)
    let rounds = 0
    let n = left
    while (n > 0 && rounds < 25) {
      rounds += 1
      const res = await api<{ scored: number; left: number }>('/api/leads/scout/score', 'POST', {}, { timeoutMs: 130_000 })
      if (!res.ok) { setError(res.message); break }
      n = res.data.left
      setLeft(n)
      if (res.data.scored > 0) onDone()
    }
    setRunning(false)
  }

  useEffect(() => {
    setLeft(unscored)
    if (unscored > 0 && !started.current) { started.current = true; void run() }
  }, [unscored])

  if (left === 0 && !error) return null
  return (
    <div role="status" className={`flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2 text-sm ${error ? 'tone-warn' : 'border-line bg-surface'}`}>
      {error ? <span>Scoring stopped: {error}</span> : <span>{running ? `Gemini is reading ${left} new post${left === 1 ? '' : 's'}…` : `${left} post${left === 1 ? '' : 's'} not scored yet.`}</span>}
      {!running && <button type="button" className="btn-secondary btn-sm" onClick={() => void run()}>{error ? 'Try again' : 'Score now'}</button>}
    </div>
  )
}

const FIT_PILL = {
  hot: { tone: 'success', text: (f: number) => `Hot lead · ${f}` },
  maybe: { tone: 'info', text: (f: number) => `Maybe · ${f}` },
  low: { tone: 'neutral', text: (f: number) => `Low fit · ${f}` },
} as const

function LeadCard({ lead: l, now, onMove, onPatch }: { lead: ScoutLead; now: number; onMove: (s: ScoutStatus) => void; onPatch: (c: Partial<ScoutLead>) => void }) {
  const [expanded, setExpanded] = useState(false)
  const [msg, setMsg] = useState(l.message)
  const [note, setNote] = useState(l.note)
  const [saving, setSaving] = useState(false)
  // Gemini's draft arriving (a fresh server copy) replaces what's in the box.
  const [baseMsg, setBaseMsg] = useState(l.message)
  if (baseMsg !== l.message) { setBaseMsg(l.message); setMsg(l.message) }
  const band = fitBand(l.fit)
  const contact = contactUrl(l)
  const profile = profileUrl(l)
  const long = l.body.length > 500
  const e = l.engagement

  async function save(field: 'message' | 'note', value: string) {
    if ((field === 'message' ? l.message : l.note) === value) return
    setSaving(true)
    const res = await api(`/api/leads/scout/leads/${l.id}`, 'PATCH', { [field]: value })
    setSaving(false)
    if (!res.ok) return toast(res.message, 'error')
    onPatch(field === 'message' ? { message: value, message_edited: true } : { note: value })
  }

  async function copy(open?: string) {
    try {
      await navigator.clipboard.writeText(msg)
      toast(open ? 'Message copied. Paste it in the chat that just opened.' : 'Message copied')
    } catch {
      toast('Copy failed: select the message and copy it by hand.', 'error')
    }
    if (open) window.open(open, '_blank', 'noopener,noreferrer')
  }

  return (
    <article className="card space-y-3" aria-label={l.title || `Post by ${l.author}`}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
        {band === 'unscored' ? <Pill tone="neutral">Not scored yet</Pill> : <Pill tone={FIT_PILL[band].tone}>{FIT_PILL[band].text(l.fit!)}</Pill>}
        {l.platform === 'reddit' && l.community && <span className="font-medium text-ink">r/{l.community}</span>}
        {l.author && (profile
          ? <a className="hover:underline" href={profile} target="_blank" rel="noopener noreferrer nofollow">{l.platform === 'reddit' ? 'u/' : '@'}{l.author}</a>
          : <span>{l.author}</span>)}
        {(l.posted_at || l.found_at) && <span>· {l.posted_at ? `posted ${ago(l.posted_at, now)}` : `found ${ago(l.found_at, now)}`}</span>}
        {e.score !== undefined && <span>· {e.score} upvotes</span>}
        {e.likes !== undefined && <span>· {e.likes} likes</span>}
        {e.comments !== undefined && <span>· {e.comments} {e.comments === 1 ? 'comment' : 'comments'}</span>}
      </header>

      <div>
        {l.title && <h3 className="font-semibold break-words">{l.title}</h3>}
        {l.body && (
          <div className={`mt-1 text-ink-soft ${long && !expanded ? 'line-clamp-6' : ''}`}><PlainText text={l.body} /></div>
        )}
        {long && <button type="button" className="link mt-1 text-sm" onClick={() => setExpanded((x) => !x)}>{expanded ? 'Show less' : 'Show all'}</button>}
      </div>

      {(l.need || l.why) && (
        <div className="rounded-lg bg-canvas px-3 py-2 text-sm">
          {l.need && <p><span className="font-medium">Needs:</span> {l.need}</p>}
          {l.why && <p className="text-ink-soft">{l.why}</p>}
        </div>
      )}

      {(l.message || band !== 'low') && l.status !== 'skipped' && (
        <div>
          <label className="label" htmlFor={`m-${l.id}`}>First message {l.message_edited && <span className="font-normal text-ink-soft">(edited)</span>}</label>
          <textarea id={`m-${l.id}`} className="input min-h-24" value={msg} maxLength={2000} placeholder={l.scored_at ? 'Write your own first message.' : 'Gemini drafts one once it has read the post.'}
            onChange={(ev) => setMsg(ev.target.value)} onBlur={() => void save('message', msg)} />
          <p className="hint">Personal and helpful beats salesy. Many subreddits ban promotion in comments, so a private message is usually safer.</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {l.url && <a className="btn-secondary btn-sm" href={l.url} target="_blank" rel="noopener noreferrer nofollow">Open post ↗</a>}
        {contact && msg.trim() && l.status !== 'skipped' && (
          <button type="button" className="btn-primary btn-sm" onClick={() => void copy(contact)}>
            Copy &amp; {l.platform === 'reddit' ? 'message' : 'open profile'} ↗
          </button>
        )}
        {msg.trim() && <button type="button" className="btn-ghost btn-sm" onClick={() => void copy()}>Copy message</button>}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
        <span className="mr-1 text-xs text-ink-soft">Move to:</span>
        {SCOUT_STATUSES.filter((s) => s.id !== l.status && s.id !== 'new').map((s) => (
          <button key={s.id} type="button" className={`btn-sm ${s.id === 'skipped' ? 'btn-ghost text-ink-soft' : 'btn-secondary'}`} onClick={() => onMove(s.id)}>{s.label}</button>
        ))}
        {l.status !== 'new' && <button type="button" className="btn-ghost btn-sm" onClick={() => onMove('new')}>Back to New</button>}
      </div>

      {(l.status !== 'new' || l.note) && (
        <details className="text-sm" open={Boolean(l.note)}>
          <summary className="cursor-pointer text-ink-soft">Note</summary>
          <textarea className="input mt-2 min-h-16" value={note} maxLength={2000} aria-label="Note" placeholder="What happened, next step…"
            onChange={(ev) => setNote(ev.target.value)} onBlur={() => void save('note', note)} />
        </details>
      )}
    </article>
  )
}
