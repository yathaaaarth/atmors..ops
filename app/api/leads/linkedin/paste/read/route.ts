// POST /api/leads/linkedin/paste/read — the reading model lists the people on a Sales
// Navigator page the person copied themselves. Nothing is saved yet; people
// already in Lincoln are marked so they can be left out.  Tags: LEADS SEC-AUTHZ SEC-INPUT
import { route } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { ApiError } from '@/lib/api/errors'
import { extractLeads } from '@/lib/linkedin/extract'
import { linkedinPasteReadSchema } from '@/lib/validation/schemas'
import { DEFAULT_READ_MODEL, pickModel } from '@/lib/linkedin/message'

export const maxDuration = 120

export const POST = route({ body: linkedinPasteReadSchema, limit: 10 }, async ({ body, supabase }) => {
  const ctx = await apiContext(['admin', 'reviewer'])
  const { data: settings } = await supabase.from('linkedin_settings').select('read_model').eq('organization_id', ctx.organization.id).maybeSingle<{ read_model: string }>()
  const result = await extractLeads(body.text, pickModel(settings?.read_model, DEFAULT_READ_MODEL))
  if (!result.ok) throw new ApiError(result.status, result.status === 429 ? 'rate_limited' : result.status === 422 ? 'validation' : 'server_error', result.message)
  if (!result.leads.length) throw new ApiError(422, 'validation', 'No people with a profile link were found. Copy the page straight from Sales Navigator (Ctrl+A, Ctrl+C) and paste again.')
  const { data } = await supabase.from('linkedin_leads').select('profile_url').eq('organization_id', ctx.organization.id)
    .in('profile_url', result.leads.map((l) => l.profile_url)).returns<{ profile_url: string }[]>()
  const have = new Set((data ?? []).map((r) => r.profile_url))
  return { leads: result.leads.map((l) => ({ ...l, already: have.has(l.profile_url) })) }
})
