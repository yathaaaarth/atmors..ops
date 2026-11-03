// POST /api/leads/linkedin/model — admins pick which Claude model Lincoln uses
// (Haiku, Sonnet or Opus).  Tags: LEADS SEC-AUTHZ
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { linkedinModelSchema } from '@/lib/validation/schemas'

export const POST = route({ body: linkedinModelSchema, limit: 30 }, async ({ body, supabase }) => {
  const ctx = await apiContext(['admin'])
  return unwrap(await supabase.rpc('save_linkedin_model', { p_organization_id: ctx.organization.id, p_model: body.model }))
})
