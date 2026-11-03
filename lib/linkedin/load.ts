// LinkedIn outreach reads (RLS: admins and reviewers of the organization).  Tags: LEADS
import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { DEFAULT_READ_MODEL, pickModel, type LinkedinLead } from '@/lib/linkedin/message'

const COLS = 'id, organization_id, name, profile_url, company, headline, about, recent_posts, buying_signal, outreach_id, notes, message, message_source, status, approved_at, sent_at, replied_at, created_at'

export async function loadLinkedinLeads(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('linkedin_leads').select(COLS).eq('organization_id', orgId)
    .order('created_at', { ascending: false }).limit(2000).returns<LinkedinLead[]>()
  return data ?? []
}

export async function loadSettings(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('linkedin_settings').select('pitch, model, read_model').eq('organization_id', orgId)
    .maybeSingle<{ pitch: string; model: string; read_model: string }>()
  return { pitch: data?.pitch ?? '', model: pickModel(data?.model), readModel: pickModel(data?.read_model, DEFAULT_READ_MODEL) }
}

/** Counts for the Leads overview's "Waiting on you". */
export async function linkedinWaiting(orgId: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('linkedin_leads').select('status').eq('organization_id', orgId)
    .in('status', ['draft', 'approved']).limit(5000).returns<{ status: string }[]>()
  const rows = data ?? []
  return { toApprove: rows.filter((r) => r.status === 'draft').length, toSend: rows.filter((r) => r.status === 'approved').length }
}
