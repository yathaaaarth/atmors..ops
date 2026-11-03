// POST /api/leads/linkedin/:id/status — approve, mark sent / replied /
// interested, undo, skip or restore. The database allows only the next or
// previous step, and only admins approve.  Tags: LEADS SEC-AUTHZ
import { route, unwrap } from '@/lib/api/handler'
import { requireUuid } from '@/lib/api/params'
import { linkedinStatusSchema } from '@/lib/validation/schemas'

export const POST = route<{ id: string }, typeof linkedinStatusSchema>({ body: linkedinStatusSchema, limit: 120 }, async ({ params, body, supabase }) =>
  unwrap(await supabase.rpc('set_linkedin_status', { p_id: requireUuid(params.id), p_status: body.status })))
