// PATCH /api/leads/scout/leads/:id — save a person's own edit of the message
// and/or a private note.  Tags: LEADS SEC-AUTHZ SEC-INPUT
import { route, unwrap } from '@/lib/api/handler'
import { requireUuid } from '@/lib/api/params'
import { scoutLeadSchema } from '@/lib/validation/schemas'

export const PATCH = route<{ id: string }, typeof scoutLeadSchema>({ body: scoutLeadSchema, limit: 120 }, async ({ params, body, supabase }) =>
  unwrap(await supabase.rpc('save_scout_lead', { p_id: requireUuid(params.id), p_message: body.message ?? null, p_note: body.note ?? null })))
