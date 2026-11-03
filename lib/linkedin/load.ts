// LinkedIn outreach reads (RLS: admins and reviewers of the organization).  Tags: LEADS
import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { LinkedinLead } from '@/lib/linkedin/message'

const COLS = 'id, organization_id, name, profile_url, company, headline, about, recent_posts, buying_signal, outreach_id, notes, message, message_source, status, approved_at, sent_at, replied_at, created_at, their_reply, reply_verdict, reply_reason, reply_draft'

export async function loadLinkedinLeads(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('linkedin_leads').select(COLS).eq('organization_id', orgId)
    .order('created_at', { ascending: false }).limit(2000).returns<LinkedinLead[]>()
  return data ?? []
}

export async function loadSettings(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('linkedin_settings').select('pitch').eq('organization_id', orgId).maybeSingle<{ pitch: string }>()
  return { pitch: data?.pitch ?? '' }
}

/** Counts for the Leads overview's "Waiting on you". */
export async function linkedinWaiting(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('linkedin_leads').select('status').eq('organization_id', orgId)
    .in('status', ['draft', 'approved']).limit(5000).returns<{ status: string }[]>()
  const rows = data ?? []
  return { toApprove: rows.filter((r) => r.status === 'draft').length, toSend: rows.filter((r) => r.status === 'approved').length }
}
