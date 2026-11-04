// POST /api/leads/linkedin/:id/reply — the person pastes the prospect's newest
// LinkedIn reply; Gemini 3.8 Flash reads the whole conversation, judges it and
// drafts our next message; all three are saved together. The prospect is read
// with the caller's own access (RLS): admins and reviewers of its organization.
// Tags: LEADS SEC-AUTHZ SEC-INPUT
import { route, unwrap } from '@/lib/api/handler'
import { ApiError } from '@/lib/api/errors'
import { requireUuid } from '@/lib/api/params'
import { judgeThread } from '@/lib/linkedin/reply'
import type { LinkedinLead, ThreadMessage } from '@/lib/linkedin/message'
import { linkedinReplySchema } from '@/lib/validation/schemas'

export const maxDuration = 90

export const POST = route<{ id: string }, typeof linkedinReplySchema>({ body: linkedinReplySchema, limit: 60 }, async ({ params, body, supabase }) => {
  const id = requireUuid(params.id)
  const { data: lead } = await supabase.from('linkedin_leads').select('id, organization_id, name, headline, company, about, recent_posts, buying_signal, status')
    .eq('id', id).maybeSingle<Pick<LinkedinLead, 'id' | 'organization_id' | 'name' | 'headline' | 'company' | 'about' | 'recent_posts' | 'buying_signal' | 'status'>>()
  if (!lead) throw new ApiError(404, 'not_found', 'Prospect not found.')
  if (!['messaged', 'replied', 'interested'].includes(lead.status)) throw new ApiError(409, 'conflict', 'Send them a DM first.')
  const [{ data: settings }, { data: thread }] = await Promise.all([
    supabase.from('linkedin_settings').select('pitch').eq('organization_id', lead.organization_id).maybeSingle<{ pitch: string }>(),
    supabase.from('linkedin_messages').select('direction, body').eq('lead_id', id).order('created_at').limit(200).returns<Pick<ThreadMessage, 'direction' | 'body'>[]>(),
  ])

  const result = await judgeThread(lead, [...(thread ?? []), { direction: 'in', body: body.reply }], settings?.pitch ?? '')
  if (!result.ok) throw new ApiError(result.status, result.status === 429 ? 'rate_limited' : result.status === 422 ? 'validation' : 'server_error', result.message)
  return unwrap(await supabase.rpc('add_linkedin_reply', {
    p_id: id, p_body: body.reply, p_verdict: result.verdict, p_reason: result.reason, p_draft: result.reply,
  }))
})
