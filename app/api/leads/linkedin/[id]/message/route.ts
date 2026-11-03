// POST /api/leads/linkedin/:id/message — save a typed or edited note (admins
// may approve it in the same step).  Tags: LEADS SEC-AUTHZ SEC-INPUT
import { route, unwrap } from '@/lib/api/handler'
import { requireUuid } from '@/lib/api/params'
import { linkedinMessageSchema } from '@/lib/validation/schemas'

export const POST = route<{ id: string }, typeof linkedinMessageSchema>({ body: linkedinMessageSchema, limit: 60 }, async ({ params, body, supabase }) =>
  unwrap(await supabase.rpc('save_linkedin_message', {
    p_id: requireUuid(params.id), p_message: body.message, p_source: 'manual', p_approve: body.approve,
  })))
