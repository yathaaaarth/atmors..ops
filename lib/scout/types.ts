// Scout (Reddit / X lead finding): shared shapes and small pure helpers,
// safe on the server and in the browser.  Tags: LEADS
export type ScoutPlatform = 'reddit' | 'x'
export type ScoutStatus = 'new' | 'saved' | 'contacted' | 'replied' | 'won' | 'skipped'

export type ScoutSearch = {
  id: string
  platform: ScoutPlatform
  kind: 'search' | 'subreddit'
  query: string
  active: boolean
  created_at: string
  last_run_at: string | null
  last_found: number
  last_error: string | null
}

export type ScoutLead = {
  id: string
  platform: ScoutPlatform
  external_id: string
  search_id: string | null
  url: string
  author: string
  community: string
  title: string
  body: string
  posted_at: string | null
  engagement: { score?: number; comments?: number; likes?: number; reposts?: number }
  found_at: string
  fit: number | null
  need: string
  why: string
  message: string
  message_edited: boolean
  scored_at: string | null
  score_tries: number
  status: ScoutStatus
  status_at: string | null
  note: string
}

export type ScoutState = {
  last_run_at: string | null
  last_error: string | null
  runner: { version?: string; reddit?: string; x?: string }
  run_count: number
  run_requested_at: string | null
}

export const SCOUT_STATUSES: { id: ScoutStatus; label: string; hint: string }[] = [
  { id: 'new', label: 'New', hint: 'Found, not looked at yet' },
  { id: 'saved', label: 'Saved', hint: 'Worth contacting' },
  { id: 'contacted', label: 'Contacted', hint: 'You sent a message' },
  { id: 'replied', label: 'Replied', hint: 'They wrote back' },
  { id: 'won', label: 'Won', hint: 'Became a call or a client' },
  { id: 'skipped', label: 'Skipped', hint: 'Not a lead' },
]

/** A post Gemini couldn't score after this many goes is left unscored. */
export const MAX_SCORE_TRIES = 3

export type FitBand = 'hot' | 'maybe' | 'low' | 'unscored'
export function fitBand(fit: number | null): FitBand {
  if (fit === null) return 'unscored'
  if (fit >= 70) return 'hot'
  if (fit >= 40) return 'maybe'
  return 'low'
}

/** Where to reach the author: Reddit's message page or the X profile (DMs open from there). */
export function contactUrl(lead: Pick<ScoutLead, 'platform' | 'author'>): string {
  const a = lead.author.trim()
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(a) || a === '[deleted]') return ''
  return lead.platform === 'reddit' ? `https://www.reddit.com/message/compose/?to=${encodeURIComponent(a)}` : `https://x.com/${encodeURIComponent(a)}`
}

export function profileUrl(lead: Pick<ScoutLead, 'platform' | 'author'>): string {
  const a = lead.author.trim()
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(a)) return ''
  return lead.platform === 'reddit' ? `https://www.reddit.com/user/${encodeURIComponent(a)}` : `https://x.com/${encodeURIComponent(a)}`
}

/** "3h ago", "2d ago", for the card header. */
export function ago(iso: string | null, now: number): string {
  if (!iso) return ''
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000)
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  if (s < 86400 * 60) return `${Math.round(s / 86400)}d ago`
  return `${Math.round(s / (86400 * 30))}mo ago`
}

/** Has the laptop run recently enough? (Runs hourly by default.) */
export function scoutHealth(lastRunAt: string | null, now: number): { tone: 'success' | 'warn' | 'danger'; label: string } {
  if (!lastRunAt) return { tone: 'danger', label: 'The Scout laptop hasn’t connected yet' }
  const mins = (now - new Date(lastRunAt).getTime()) / 60000
  const when = mins < 1 ? 'just now' : mins < 60 ? `${Math.round(mins)} min ago` : mins < 48 * 60 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} days ago`
  if (mins <= 150) return { tone: 'success', label: `Last run ${when}` }
  if (mins <= 24 * 60) return { tone: 'warn', label: `Last run ${when}` }
  return { tone: 'danger', label: `Last run ${when}` }
}
