// Scout reads (RLS: admins and reviewers of the organization).  Tags: LEADS
import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { MAX_SCORE_TRIES, type ScoutLead, type ScoutPlatform, type ScoutSearch, type ScoutState } from '@/lib/scout/types'

export const LEAD_COLS = 'id, platform, external_id, search_id, url, author, community, title, body, posted_at, engagement, found_at, fit, need, why, message, message_edited, scored_at, score_tries, status, status_at, note'

export async function loadScoutState(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('scout_state').select('last_run_at, last_error, runner, run_count, run_requested_at')
    .eq('organization_id', orgId).maybeSingle<ScoutState>()
  return data
}

export async function loadScoutKey(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('scout_keys').select('key_hint, created_at, last_used_at').eq('organization_id', orgId)
    .is('revoked_at', null).maybeSingle<{ key_hint: string; created_at: string; last_used_at: string | null }>()
  return data
}

export async function loadSearches(orgId: string, platform: ScoutPlatform) {
  const supabase = await createClient()
  const { data } = await supabase.from('scout_searches').select('id, platform, kind, query, active, created_at, last_run_at, last_found, last_error')
    .eq('organization_id', orgId).eq('platform', platform).order('created_at').limit(100).returns<ScoutSearch[]>()
  return data ?? []
}

/** Every open post plus the latest closed ones (won / skipped), newest first. */
export async function loadLeads(orgId: string, platform: ScoutPlatform) {
  const supabase = await createClient()
  const [open, closed] = await Promise.all([
    supabase.from('scout_leads').select(LEAD_COLS).eq('organization_id', orgId).eq('platform', platform)
      .in('status', ['new', 'saved', 'contacted', 'replied']).order('found_at', { ascending: false }).limit(2000).returns<ScoutLead[]>(),
    supabase.from('scout_leads').select(LEAD_COLS).eq('organization_id', orgId).eq('platform', platform)
      .in('status', ['won', 'skipped']).order('status_at', { ascending: false, nullsFirst: false }).limit(300).returns<ScoutLead[]>(),
  ])
  return [...(open.data ?? []), ...(closed.data ?? [])]
}

/** New posts on each platform (the Scout button's count). */
export async function scoutWaiting(orgId: string) {
  const supabase = await createClient()
  const { count } = await supabase.from('scout_leads').select('id', { count: 'exact', head: true })
    .eq('organization_id', orgId).eq('status', 'new').or('fit.gte.70,fit.is.null')
  return count ?? 0
}

export async function unscoredCount(orgId: string) {
  const supabase = await createClient()
  const { count } = await supabase.from('scout_leads').select('id', { count: 'exact', head: true })
    .eq('organization_id', orgId).is('scored_at', null).lt('score_tries', MAX_SCORE_TRIES).neq('status', 'skipped')
  return count ?? 0
}
