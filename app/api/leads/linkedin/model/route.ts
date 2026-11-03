// POST /api/leads/linkedin/model — admins pick the models Lincoln uses: one
// reads pasted pages, one writes the notes (Gemini or Claude).  Tags: LEADS SEC-AUTHZ
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { linkedinModelSchema } from '@/lib/validation/schemas'

export const POST = route({ body: linkedinModelSchema, limit: 30 }, async ({ body, supabase }) => {
  const ctx = await apiContext(['admin'])
  return unwrap(await supabase.rpc('save_linkedin_models', { p_organization_id: ctx.organization.id, p_model: body.model, p_read_model: body.read_model }))
})
