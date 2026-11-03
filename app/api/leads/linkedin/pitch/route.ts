// POST /api/leads/linkedin/pitch — admins set what we offer (Claude uses it in
// every LinkedIn note).  Tags: LEADS SEC-AUTHZ
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { linkedinPitchSchema } from '@/lib/validation/schemas'

export const POST = route({ body: linkedinPitchSchema, limit: 30 }, async ({ body, supabase }) => {
  const ctx = await apiContext(['admin'])
  return unwrap(await supabase.rpc('save_linkedin_pitch', { p_organization_id: ctx.organization.id, p_pitch: body.pitch }))
})
