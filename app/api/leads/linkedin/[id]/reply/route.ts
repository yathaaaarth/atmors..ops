// POST /api/leads/linkedin/:id/reply — the person pastes the prospect's LinkedIn
// reply; Gemini 3.8 Flash judges it and drafts an answer; both are saved and
// the prospect moves to Interested (qualified) or Replied. The prospect is read
// with the caller's own access (RLS): admins and reviewers of its organization.
// Tags: LEADS SEC-AUTHZ SEC-INPUT
import { route, unwrap } from '@/lib/api/handler'
import { ApiError } from '@/lib/api/errors'
import { requireUuid } from '@/lib/api/params'
import { judgeReply } from '@/lib/linkedin/reply'
import type { LinkedinLead } from '@/lib/linkedin/message'
import { linkedinReplySchema } from '@/lib/validation/schemas'

export const maxDuration = 90

export const POST = route<{ id: string }, typeof linkedinReplySchema>({ body: linkedinReplySchema, limit: 30 }, async ({ params, body, supabase }) => {
  const id = requireUuid(params.id)
  const { data: lead } = await supabase.from('linkedin_leads')
    .select('id, organization_id, name, headline, company, about, recent_posts, buying_signal, message, status')
    .eq('id', id).maybeSingle<Pick<LinkedinLead, 'id' | 'organization_id' | 'name' | 'headline' | 'company' | 'about' | 'recent_posts' | 'buying_signal' | 'message' | 'status'>>()
  if (!lead) throw new ApiError(404, 'not_found', 'Prospect not found.')
  if (!['sent', 'replied', 'interested'].includes(lead.status)) throw new ApiError(409, 'conflict', 'Mark the note as sent first.')
  const { data: settings } = await supabase.from('linkedin_settings').select('pitch').eq('organization_id', lead.organization_id).maybeSingle<{ pitch: string }>()

  const result = await judgeReply(lead, body.reply, settings?.pitch ?? '')
  if (!result.ok) throw new ApiError(result.status, result.status === 429 ? 'rate_limited' : result.status === 422 ? 'validation' : 'server_error', result.message)
  return unwrap(await supabase.rpc('save_linkedin_reply', {
    p_id: id, p_reply: body.reply, p_verdict: result.verdict, p_reason: result.reason, p_draft: result.reply,
  }))
})
