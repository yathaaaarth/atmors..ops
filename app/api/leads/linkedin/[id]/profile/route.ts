// POST /api/leads/linkedin/:id/profile — save (or clear) a prospect's normal
// profile link (linkedin.com/in/…), found with "Find on LinkedIn". From then
// on Lincoln's buttons open it directly in any account.  Tags: LEADS SEC-AUTHZ SEC-INPUT
import { route, unwrap } from '@/lib/api/handler'
import { requireUuid } from '@/lib/api/params'
import { linkedinPublicUrlSchema } from '@/lib/validation/schemas'

export const POST = route<{ id: string }, typeof linkedinPublicUrlSchema>({ body: linkedinPublicUrlSchema, limit: 120 }, async ({ params, body, supabase }) =>
  unwrap(await supabase.rpc('save_linkedin_public_url', { p_id: requireUuid(params.id), p_url: body.url })))
