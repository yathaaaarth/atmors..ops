// Runs a Calendly sync into the linked organization. Server-only: uses the
// Calendly token and the service-role client (writes go through the
// calendly_sync_meetings function only).  Tags: MEETINGS SEC-SECRETS
import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { serverEnv } from '@/lib/server-env'
import { CalendlyError, fetchCalendly } from '@/lib/meetings/calendly'

export type SyncResult =
  | { ok: true; skipped?: string; rows?: number; new?: number; events?: number }
  | { ok: false; error: string }

/** @param minAgeMs skip if the last sync is newer than this (on-view refreshes). */
export async function syncCalendly({ minAgeMs = 0 }: { minAgeMs?: number } = {}): Promise<SyncResult> {
  const token = serverEnv().CALENDLY_TOKEN
  if (!token) return { ok: true, skipped: 'CALENDLY_TOKEN is not set' }
  if (!serverEnv().SUPABASE_SERVICE_ROLE_KEY) return { ok: true, skipped: 'service role key is not set' }
  const db = createAdminClient()
  const { data: state } = await db.from('calendly_sync_state').select('organization_id, last_synced_at').maybeSingle<{ organization_id: string; last_synced_at: string | null }>()
  if (!state) return { ok: true, skipped: 'Calendly is not linked to an organization yet' }
  if (minAgeMs && state.last_synced_at && Date.now() - new Date(state.last_synced_at).getTime() < minAgeMs) return { ok: true, skipped: 'fresh' }

  const { data: stored } = await db.from('meetings').select('calendly_event_uri, calendly_updated_at').eq('organization_id', state.organization_id)
    .gte('start_at', new Date(Date.now() - 31 * 86400_000).toISOString()).limit(10000)
    .returns<{ calendly_event_uri: string; calendly_updated_at: string | null }[]>()
  const known = new Map<string, string | null>((stored ?? []).map((m) => [m.calendly_event_uri, m.calendly_updated_at]))

  try {
    const r = await fetchCalendly(token, known)
    const { data, error } = await db.rpc('calendly_sync_meetings', {
      p_organization_id: state.organization_id, p_rows: r.rows, p_account_name: r.accountName, p_error: null,
    })
    if (error) throw new Error(error.message)
    const res = data as { rows: number; new: number }
    return { ok: true, rows: res.rows, new: res.new, events: r.events }
  } catch (e) {
    const message = e instanceof CalendlyError ? e.message : 'Calendly sync failed; will retry on the next sync.'
    // Never log the token; the message is ours.
    console.error('[calendly]', message, e instanceof CalendlyError ? '' : (e as Error).message)
    await db.rpc('calendly_sync_meetings', { p_organization_id: state.organization_id, p_rows: [], p_account_name: '', p_error: message })
    return { ok: false, error: message }
  }
}

/** Refresh in the background of a page render, but never hold the page more than `waitMs`. */
export async function refreshIfStale(waitMs = 5000) {
  await Promise.race([
    syncCalendly({ minAgeMs: 2 * 60_000 }).catch(() => null),
    new Promise((r) => setTimeout(r, waitMs)),
  ])
}
