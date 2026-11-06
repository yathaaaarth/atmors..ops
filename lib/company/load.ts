// Loads the caller's company profile with their own access (RLS: admins and
// reviewers). Server only.  Tags: LEADS SEC-AUTHZ
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Company } from '@/lib/company/profile'

export type CompanyProfileRow = { tagline: string; knowledge: string; booking_url: string; updated_at: string }

export async function loadCompany(supabase: SupabaseClient, organizationId: string): Promise<Company> {
  const [{ data: org }, { data: profile }] = await Promise.all([
    supabase.from('organizations').select('name').eq('id', organizationId).maybeSingle<{ name: string }>(),
    supabase.from('company_profiles').select('tagline, knowledge, booking_url').eq('organization_id', organizationId)
      .maybeSingle<Pick<CompanyProfileRow, 'tagline' | 'knowledge' | 'booking_url'>>(),
  ])
  return { name: org?.name ?? '', tagline: profile?.tagline ?? '', knowledge: profile?.knowledge ?? '', booking_url: profile?.booking_url ?? '' }
}
