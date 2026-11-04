// POST /api/leads/linkedin/:id/draft — Lincoln writes the next DM: the first
// one (Gemini 3.6 Flash) for someone who just accepted, or, mid-conversation, a
// fresh draft of our reply (Gemini 3.8 Flash, reading the whole thread).
// PATCH saves a person's own edit of the draft. The prospect is read with the
// caller's own access (RLS): admins and reviewers of its organization.
// Tags: LEADS SEC-AUTHZ SEC-SECRETS
import { route, unwrap } from '@/lib/api/handler'
import { ApiError } from '@/lib/api/errors'
import { requireUuid } from '@/lib/api/params'
import { draftFirstDm } from '@/lib/linkedin/draft'
import { judgeThread } from '@/lib/linkedin/reply'
import type { LinkedinLead, ThreadMessage } from '@/lib/linkedin/message'
import { linkedinDraftSchema } from '@/lib/validation/schemas'

export const maxDuration = 120

const fail = (r: { status: number; message: string }) =>
  new ApiError(r.status, r.status === 429 ? 'rate_limited' : r.status === 422 ? 'validation' : 'server_error', r.message)

export const POST = route<{ id: string }>({ limit: 60 }, async ({ params, supabase }) => {
  const id = requireUuid(params.id)
  const { data: lead } = await supabase.from('linkedin_leads').select('id, organization_id, name, headline, company, about, recent_posts, buying_signal, status')
    .eq('id', id).maybeSingle<Pick<LinkedinLead, 'id' | 'organization_id' | 'name' | 'headline' | 'company' | 'about' | 'recent_posts' | 'buying_signal' | 'status'>>()
  if (!lead) throw new ApiError(404, 'not_found', 'Prospect not found.')
  if (!['accepted', 'replied', 'interested'].includes(lead.status)) throw new ApiError(409, 'conflict', 'No DM is due for this person.')
  const { data: settings } = await supabase.from('linkedin_settings').select('pitch').eq('organization_id', lead.organization_id).maybeSingle<{ pitch: string }>()
  const pitch = settings?.pitch ?? ''
  if (!pitch.trim()) throw new ApiError(422, 'validation', 'Add what you offer (Lincoln settings) first.')

  let text: string
  if (lead.status === 'accepted') {
    const r = await draftFirstDm(lead, pitch)
    if (!r.ok) throw fail(r)
    text = r.message
  } else {
    const { data: thread } = await supabase.from('linkedin_messages').select('direction, body').eq('lead_id', id)
      .order('created_at').limit(200).returns<Pick<ThreadMessage, 'direction' | 'body'>[]>()
    const r = await judgeThread(lead, thread ?? [], pitch)
    if (!r.ok) throw fail(r)
    text = r.reply
  }
  return unwrap(await supabase.rpc('save_linkedin_draft', { p_id: id, p_draft: text, p_source: 'claude' }))
})

export const PATCH = route<{ id: string }, typeof linkedinDraftSchema>({ body: linkedinDraftSchema, limit: 120 }, async ({ params, body, supabase }) =>
  unwrap(await supabase.rpc('save_linkedin_draft', { p_id: requireUuid(params.id), p_draft: body.draft, p_source: 'manual' })))
