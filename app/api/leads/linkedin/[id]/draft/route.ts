// POST /api/leads/linkedin/:id/draft — the writing model (Gemini or Claude) writes the note from
// what was copied off the prospect's profile, and it is saved as a draft for
// approval. The prospect is read with the caller's own access (RLS), so only
// admins and reviewers of its organization get here.  Tags: LEADS SEC-AUTHZ SEC-SECRETS
import { route, unwrap } from '@/lib/api/handler'
import { ApiError } from '@/lib/api/errors'
import { requireUuid } from '@/lib/api/params'
import { draftNote } from '@/lib/linkedin/draft'
import { pickModel, type LinkedinLead } from '@/lib/linkedin/message'

export const maxDuration = 120

export const POST = route<{ id: string }>({ limit: 60 }, async ({ params, supabase }) => {
  const id = requireUuid(params.id)
  const { data: lead } = await supabase.from('linkedin_leads')
    .select('id, organization_id, name, headline, company, about, recent_posts, buying_signal, status')
    .eq('id', id).maybeSingle<Pick<LinkedinLead, 'id' | 'organization_id' | 'name' | 'headline' | 'company' | 'about' | 'recent_posts' | 'buying_signal' | 'status'>>()
  if (!lead) throw new ApiError(404, 'not_found', 'Prospect not found.')
  if (!['new', 'draft', 'approved'].includes(lead.status)) throw new ApiError(409, 'conflict', 'This message was already sent.')

  const { data: settings } = await supabase.from('linkedin_settings').select('pitch, model').eq('organization_id', lead.organization_id).maybeSingle<{ pitch: string; model: string }>()
  if (!settings?.pitch.trim()) throw new ApiError(422, 'validation', 'Add what you offer (the pitch) at the top of this page first.')

  const result = await draftNote(lead, settings.pitch, pickModel(settings.model))
  if (!result.ok) throw new ApiError(result.status, result.status === 429 ? 'rate_limited' : result.status === 422 ? 'validation' : 'server_error', result.message)
  return unwrap(await supabase.rpc('save_linkedin_message', { p_id: id, p_message: result.message, p_source: 'claude', p_approve: false }))
})
