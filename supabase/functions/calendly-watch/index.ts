// calendly-watch: the 30-second Calendly check, run by Supabase (pg_cron ->
// this Edge Function) instead of Vercel, so it doesn't use Vercel's CPU quota.
//
// Each run asks Calendly for the scheduled events (same window as the Vercel
// sync) and compares them with the meetings OPS has stored. Only when an event
// is new or changed does it start the full sync on Vercel
// (/api/cron/calendly, via calendly_trigger_sync), which fetches invitees,
// writes Meetings and sends the booking alerts. Otherwise it just records the
// check (calendly_mark_checked), so Meetings still shows a fresh "last synced".
//
// Without the CALENDLY_TOKEN secret, or if Calendly errors, it starts the
// Vercel sync every time: exactly the old behaviour, so nothing is missed.
// The caller must send the scheduler's Vault token (calendly_cron_token_ok).
// Tags: MEETINGS FR-008 SEC-SECRETS
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const API = 'https://api.calendly.com'
const DAY = 86_400_000

type CalendlyEvent = { uri: string; start_time: string; updated_at?: string }

const db = (path: string, init: RequestInit = {}) =>
  fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  })

async function rpc<T = unknown>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await db(`rpc/${name}`, { method: 'POST', body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${name}: ${res.status}`)
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

async function calendly<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`Calendly ${res.status}`)
  return await res.json() as T
}

let userUri = '' // kept while this worker stays warm

async function changedEvents(token: string, organizationId: string) {
  if (!userUri) userUri = (await calendly<{ resource: { uri: string } }>(`${API}/users/me`, token)).resource.uri
  const now = Date.now()
  const q = new URLSearchParams({
    user: userUri, min_start_time: new Date(now - 30 * DAY).toISOString(), max_start_time: new Date(now + 180 * DAY).toISOString(),
    count: '100', sort: 'start_time:asc',
  })
  const events: CalendlyEvent[] = []
  let url: string | null | undefined = `${API}/scheduled_events?${q}`
  for (let pages = 0; url && pages < 20; pages++) {
    const page: { collection: CalendlyEvent[]; pagination?: { next_page?: string | null } } = await calendly(url, token)
    events.push(...page.collection)
    url = page.pagination?.next_page
  }
  const since = new Date(now - 31 * DAY).toISOString()
  const res = await db(`meetings?select=calendly_event_uri,calendly_updated_at&organization_id=eq.${organizationId}&start_at=gte.${encodeURIComponent(since)}&limit=10000`)
  if (!res.ok) throw new Error(`meetings: ${res.status}`)
  const stored = new Map<string, string | null>()
  for (const m of await res.json() as { calendly_event_uri: string; calendly_updated_at: string | null }[]) stored.set(m.calendly_event_uri, m.calendly_updated_at)
  // Same rule as lib/meetings/calendly.ts eventsToRefresh: new, or changed since stored.
  return events.filter((e) => {
    if (!stored.has(e.uri)) return true
    const was = stored.get(e.uri)
    return !was || !e.updated_at || new Date(e.updated_at).getTime() > new Date(was).getTime()
  }).length
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  const header = req.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token || !(await rpc<boolean>('calendly_cron_token_ok', { p_token: token }).catch(() => false))) {
    return json({ error: 'unauthorized' }, 401)
  }

  const calendlyToken = Deno.env.get('CALENDLY_TOKEN') ?? ''
  if (!calendlyToken) {
    await rpc('calendly_trigger_sync')
    return json({ mode: 'fallback', reason: 'CALENDLY_TOKEN secret not set' })
  }

  const states = await (await db('calendly_sync_state?select=organization_id,last_synced_at&limit=1')).json() as { organization_id: string; last_synced_at: string | null }[]
  const state = states[0]
  if (!state) return json({ mode: 'idle', reason: 'Calendly not linked' })

  try {
    const changed = state.last_synced_at ? await changedEvents(calendlyToken, state.organization_id) : 1
    if (changed > 0) {
      await rpc('calendly_trigger_sync')
      return json({ mode: 'synced', changed })
    }
    await rpc('calendly_mark_checked', { p_organization_id: state.organization_id })
    return json({ mode: 'no-change' })
  } catch (e) {
    // Let the Vercel sync run and record the real error in Meetings.
    console.error('[calendly-watch]', (e as Error).message)
    await rpc('calendly_trigger_sync').catch(() => {})
    return json({ mode: 'fallback', reason: 'check failed' })
  }
})
