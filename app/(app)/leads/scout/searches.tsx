'use client'
// What Scout looks for on one platform: keyword searches (Reddit and X) and
// subreddits to watch (Reddit). Each shows when it last ran and what it found.
// Tags: LEADS UX-STATES UX-A11Y
import { useState } from 'react'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'
import { useRefresh } from '@/lib/client/use-refresh'
import { ago, type ScoutPlatform, type ScoutSearch } from '@/lib/scout/types'

const IDEAS: Record<ScoutPlatform, { search: string[]; subreddit?: string[] }> = {
  reddit: {
    search: ['looking for a video editor', 'need help with content', 'recommend a marketing agency', 'hire someone for social media'],
    subreddit: ['smallbusiness', 'Entrepreneur', 'startups', 'forhire', 'SaaS', 'ecommerce'],
  },
  x: { search: ['"looking for a video editor"', '"need a designer"', '"anyone know a good" agency', '"recommend a" marketing agency'] },
}

export function Searches({ platform, searches, open }: { platform: ScoutPlatform; searches: ScoutSearch[]; open: boolean }) {
  const [kind, setKind] = useState<'search' | 'subreddit'>('search')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [refreshing, refresh] = useRefresh()
  const now = Date.now()

  async function add(k: 'search' | 'subreddit', q: string) {
    if (q.trim().length < 2) return
    setBusy('add')
    const res = await api('/api/leads/scout/searches', 'POST', { platform, kind: k, query: q })
    setBusy(null)
    if (!res.ok) return toast(res.message, 'error')
    setQuery('')
    toast(k === 'subreddit' ? 'Subreddit added. It’s searched on the next run.' : 'Search added. It runs on the next run.')
    refresh()
  }

  async function change(s: ScoutSearch, method: 'PATCH' | 'DELETE') {
    setBusy(s.id)
    const res = await api(`/api/leads/scout/searches/${s.id}`, method, method === 'PATCH' ? { active: !s.active } : {})
    setBusy(null)
    if (!res.ok) return toast(res.message, 'error')
    refresh()
  }

  const ideas = IDEAS[platform][kind] ?? []
  const has = (q: string) => searches.some((s) => s.kind === kind && s.query.toLowerCase() === q.toLowerCase())
  const active = searches.filter((s) => s.active).length

  return (
    <details className="card" open={open}>
      <summary className="cursor-pointer">
        <span className="font-semibold">What Scout looks for</span>
        <span className="muted ml-2">{active} active {active === 1 ? 'search' : 'searches'}</span>
      </summary>
      <div className="mt-3 space-y-4">
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); void add(kind, query) }}>
          {platform === 'reddit' && (
            <select className="input sm:w-44" value={kind} aria-label="Type" onChange={(e) => setKind(e.target.value as 'search' | 'subreddit')}>
              <option value="search">Keyword search</option>
              <option value="subreddit">Subreddit</option>
            </select>
          )}
          <input className="input" value={query} maxLength={200} onChange={(e) => setQuery(e.target.value)}
            aria-label={kind === 'subreddit' ? 'Subreddit name' : 'Search words'}
            placeholder={kind === 'subreddit' ? 'smallbusiness (without r/)' : platform === 'x' ? '"looking for a video editor"' : 'looking for a video editor'} />
          <button type="submit" className="btn-primary shrink-0" disabled={busy === 'add' || query.trim().length < 2}>{busy === 'add' ? 'Adding…' : 'Add'}</button>
        </form>
        <p className="hint">
          {kind === 'subreddit'
            ? 'Scout reads the newest posts there and Gemini picks out the ones asking for help.'
            : 'Write it the way a buyer would ask: “looking for…”, “need someone to…”, “can anyone recommend…”.' + (platform === 'x' ? ' Quotes keep the words together.' : '')}
        </p>
        {ideas.some((q) => !has(q)) && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-ink-soft">Ideas:</span>
            {ideas.filter((q) => !has(q)).map((q) => (
              <button key={q} type="button" className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-soft hover:bg-canvas hover:text-ink"
                disabled={busy !== null} onClick={() => void add(kind, q)}>+ {kind === 'subreddit' ? `r/${q}` : q}</button>
            ))}
          </div>
        )}
        {searches.length > 0 ? (
          <ul className="divide-y divide-line rounded-lg border border-line" aria-busy={refreshing}>
            {searches.map((s) => (
              <li key={s.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm ${s.active ? '' : 'opacity-60'}`}>
                <span className="min-w-0 flex-1">
                  <span className="font-medium break-words">{s.kind === 'subreddit' ? `r/${s.query}` : s.query}</span>
                  <span className="block text-xs text-ink-soft">
                    {s.kind === 'subreddit' ? 'Subreddit' : 'Search'}
                    {' · '}
                    {!s.active ? 'paused' : s.last_run_at ? `ran ${ago(s.last_run_at, now)}, ${s.last_found} new` : 'not run yet'}
                  </span>
                  {s.last_error && s.active && <span className="block text-xs text-danger">Last run failed: {s.last_error}</span>}
                </span>
                <button type="button" className="btn-ghost btn-sm" disabled={busy === s.id} onClick={() => void change(s, 'PATCH')}>{s.active ? 'Pause' : 'Resume'}</button>
                <button type="button" className="btn-ghost btn-sm text-danger" disabled={busy === s.id} aria-label={`Remove ${s.query}`}
                  onClick={() => void change(s, 'DELETE')}>Remove</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No searches yet. Add a few above, or tap an idea.</p>
        )}
      </div>
    </details>
  )
}
