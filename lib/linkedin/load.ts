// Lincoln reads (RLS: admins and reviewers of the organization).  Tags: LEADS
import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { fetchAll } from '@/lib/supabase/paged'
import { followupDue, type LinkedinLead, type Niche, type ThreadMessage } from '@/lib/linkedin/message'

const COLS = 'id, organization_id, name, profile_url, company, headline, about, recent_posts, buying_signal, outreach_id, notes, public_url, niche_id, draft, draft_source, status, requested_at, accepted_at, last_message_at, first_reply_at, reply_verdict, reply_reason, created_at, attempt, first_dm_at, followups_sent, replied_this_attempt, cooldown_until, tried_ids'

/** Most prospects the board loads (all niches together): 25,000 a niche, several niches. */
export const MAX_LEADS = 100_000

export async function loadLinkedinLeads(orgId: string) {
  const supabase = await createClient()
  return fetchAll((from, to) => supabase.from('linkedin_leads').select(COLS).eq('organization_id', orgId)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to).returns<LinkedinLead[]>(), MAX_LEADS)
}

/** The conversations of these prospects, oldest message first. */
export async function loadThreads(orgId: string, leadIds: string[]) {
  const threads = new Map<string, ThreadMessage[]>()
  if (!leadIds.length) return threads
  const supabase = await createClient()
  // The whole organization's messages, kept for these leads (thousands of ids
  // would not fit in a request URL). Only people past the request stage have any.
  const want = new Set(leadIds)
  const data = await fetchAll((from, to) => supabase.from('linkedin_messages').select('lead_id, direction, body, created_at, attempt, kind').eq('organization_id', orgId)
    .order('created_at').order('id').range(from, to).returns<ThreadMessage[]>(), 4 * MAX_LEADS)
  for (const m of data) if (want.has(m.lead_id)) threads.set(m.lead_id, [...(threads.get(m.lead_id) ?? []), m])
  return threads
}

export async function loadNiches(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('linkedin_niches').select('id, name').eq('organization_id', orgId).order('name').limit(200).returns<Niche[]>()
  return data ?? []
}

/** Messages waiting to be sent (the Lincoln button's count): first DMs and replies. */
export async function linkedinWaiting(orgId: string) {
  const supabase = await createClient()
  const rows = await fetchAll((from, to) => supabase.from('linkedin_leads').select('status, first_dm_at, followups_sent, replied_this_attempt').eq('organization_id', orgId)
    .in('status', ['accepted', 'replied', 'interested', 'messaged']).order('id').range(from, to)
    .returns<Pick<LinkedinLead, 'status' | 'first_dm_at' | 'followups_sent' | 'replied_this_attempt'>[]>(), MAX_LEADS)
  const now = Date.now()
  return {
    firstDms: rows.filter((r) => r.status === 'accepted').length,
    replies: rows.filter((r) => r.status === 'replied' || r.status === 'interested').length + rows.filter((r) => followupDue(r, now)).length,
  }
}
