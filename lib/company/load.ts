// Loads the caller's company profile with their own access (RLS: admins and
// reviewers). Server only.  Tags: LEADS SEC-AUTHZ
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '@/lib/api/errors'
import type { Company } from '@/lib/company/profile'

export type CompanyProfileRow = { tagline: string; knowledge: string; booking_url: string; updated_at: string }

export const AI_OFF_MESSAGE = 'AI features switch on once Atmors approves your company. Everything else works already.'

export async function loadCompany(supabase: SupabaseClient, organizationId: string): Promise<Company & { ai_enabled: boolean }> {
  const [{ data: org }, { data: profile }] = await Promise.all([
    supabase.from('organizations').select('name, ai_enabled').eq('id', organizationId).maybeSingle<{ name: string; ai_enabled: boolean }>(),
    supabase.from('company_profiles').select('tagline, knowledge, booking_url').eq('organization_id', organizationId)
      .maybeSingle<Pick<CompanyProfileRow, 'tagline' | 'knowledge' | 'booking_url'>>(),
  ])
  return {
    name: org?.name ?? '', ai_enabled: org?.ai_enabled ?? false,
    tagline: profile?.tagline ?? '', knowledge: profile?.knowledge ?? '', booking_url: profile?.booking_url ?? '',
  }
}

/** The company, for an AI call: refused until the company is approved. */
export async function loadAiCompany(supabase: SupabaseClient, organizationId: string) {
  const company = await loadCompany(supabase, organizationId)
  if (!company.ai_enabled) throw new ApiError(403, 'forbidden', AI_OFF_MESSAGE)
  return company
}
