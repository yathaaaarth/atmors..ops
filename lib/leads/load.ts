// Leads reads (RLS: active members of the organization only).  Tags: LEADS
import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { dateInZone, zonedLocalToUtc } from '@/lib/dates'
import type { LeadCompany, LeadConversation, LeadDecision, LeadOutbox, LeadProspect, SyncState } from '@/lib/leads/metrics'

const PROSPECT_COLS = 'id, harvey_id, company_harvey_id, first_name, last_name, title, email, email_status, linkedin_url, status, score, personalization_notes, timezone'
const COMPANY_COLS = 'id, harvey_id, name, domain, website, industry, location, company_size, description, signals'
const OUTBOX_COLS = 'id, harvey_id, prospect_harvey_id, conversation_harvey_id, step, kind, to_email, subject, body, status, send_at, sent_at, error, harvey_created_at'
const CONVO_COLS = 'id, harvey_id, prospect_harvey_id, channel, intent, stage, status, thread, prospect_messages, last_prospect_at, harvey_updated_at'

export async function loadSyncState(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('harvey_sync_state').select('*').eq('organization_id', orgId).maybeSingle<SyncState>()
  return data
}

/** Harvey has synced for this company at least once (it runs on a laptop; most companies don't have it). */
export async function harveyConnected(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('harvey_sync_state').select('organization_id').eq('organization_id', orgId).maybeSingle()
  return Boolean(data)
}

export async function loadCompanies(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('lead_companies').select(COMPANY_COLS).eq('organization_id', orgId).order('name').limit(10000).returns<LeadCompany[]>()
  return data ?? []
}

export async function loadProspects(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('lead_prospects').select(PROSPECT_COLS).eq('organization_id', orgId)
    .order('score', { ascending: false, nullsFirst: false }).limit(10000).returns<LeadProspect[]>()
  return data ?? []
}

export async function loadPendingOutbox(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('lead_outbox').select(OUTBOX_COLS).eq('organization_id', orgId).eq('status', 'pending_review')
    .order('harvey_created_at').limit(500).returns<LeadOutbox[]>()
  return data ?? []
}

export async function loadOutboxFor(orgId: string, prospectHarveyId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('lead_outbox').select(OUTBOX_COLS).eq('organization_id', orgId).eq('prospect_harvey_id', prospectHarveyId)
    .order('harvey_created_at').limit(100).returns<LeadOutbox[]>()
  return data ?? []
}

/** Latest conversations (newest first). */
export async function loadConversations(orgId: string, limit = 300) {
  const supabase = await createClient()
  const { data } = await supabase.from('lead_conversations').select(CONVO_COLS).eq('organization_id', orgId)
    .order('harvey_updated_at', { ascending: false, nullsFirst: false }).limit(limit).returns<LeadConversation[]>()
  return data ?? []
}

/** Stage/intent per prospect (latest conversation), without the threads. */
export async function loadStages(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('lead_conversations').select('prospect_harvey_id, intent, stage, harvey_updated_at').eq('organization_id', orgId)
    .order('harvey_updated_at', { ascending: true, nullsFirst: true }).limit(20000)
    .returns<Pick<LeadConversation, 'prospect_harvey_id' | 'intent' | 'stage'>[]>()
  const map = new Map<string, { intent: string; stage: string }>()
  for (const c of data ?? []) map.set(c.prospect_harvey_id, { intent: c.intent, stage: c.stage })
  return map
}

/** Decisions per outbox item, newest first. */
export async function loadDecisions(orgId: string, outboxIds: string[]) {
  const map = new Map<string, LeadDecision[]>()
  if (!outboxIds.length) return map
  const supabase = await createClient()
  const { data } = await supabase.from('lead_decisions').select('*').eq('organization_id', orgId).in('outbox_harvey_id', outboxIds.slice(0, 500))
    .order('decided_at', { ascending: false }).limit(2000).returns<LeadDecision[]>()
  for (const d of data ?? []) map.set(d.outbox_harvey_id, [...(map.get(d.outbox_harvey_id) ?? []), d])
  return map
}

/** Today's email numbers in the org's time zone. */
export async function todayNumbers(orgId: string, timeZone: string) {
  const supabase = await createClient()
  const start = zonedLocalToUtc(`${dateInZone(timeZone)}T00:00`, timeZone)
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0
  const [sent, replies, interested] = await Promise.all([
    count(supabase.from('lead_outbox').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).eq('status', 'sent').gte('sent_at', start)),
    count(supabase.from('lead_conversations').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).gte('last_prospect_at', start)),
    count(supabase.from('lead_conversations').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).eq('intent', 'interested').gte('last_prospect_at', start)),
  ])
  return { sent, replies, interested }
}

/** Active sync key metadata (admins only via RLS; never the key itself). */
export async function loadSyncKey(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('harvey_sync_keys').select('key_hint, created_at, last_used_at').eq('organization_id', orgId)
    .is('revoked_at', null).maybeSingle<{ key_hint: string; created_at: string; last_used_at: string | null }>()
  return data
}


/** Harvey drafts waiting for review (the Harvey button's count). */
export async function harveyWaiting(orgId: string) {
  const supabase = await createClient()
  const { count } = await supabase.from('lead_outbox').select('id', { count: 'exact', head: true })
    .eq('organization_id', orgId).eq('status', 'pending_review')
  return count ?? 0
}
