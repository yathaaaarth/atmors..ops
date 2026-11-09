// PATCH /api/platform/companies/:id — platform admins: turn a company's AI on
// or off, or set its monthly AI actions (checked again in the database).
// Tags: SEC-AUTHZ
import { z } from 'zod'
import { route, unwrap } from '@/lib/api/handler'
import { requireUuid } from '@/lib/api/params'

const schema = z.union([
  z.object({ ai_enabled: z.boolean() }).strict(),
  z.object({ ai_monthly_limit: z.number().int().min(0).max(1_000_000).nullable() }).strict(),
])

export const PATCH = route<{ id: string }, typeof schema>({ body: schema, limit: 30 }, async ({ params, body, supabase }) => {
  const id = requireUuid(params.id)
  if ('ai_enabled' in body) unwrap(await supabase.rpc('set_company_ai', { p_organization_id: id, p_enabled: body.ai_enabled }))
  else unwrap(await supabase.rpc('set_company_ai_limit', { p_organization_id: id, p_limit: body.ai_monthly_limit }))
  return { ok: true }
})
