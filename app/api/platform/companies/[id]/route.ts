// PATCH /api/platform/companies/:id — platform admins: turn a company's AI on
// or off (checked again in set_company_ai).  Tags: SEC-AUTHZ
import { z } from 'zod'
import { route, unwrap } from '@/lib/api/handler'
import { requireUuid } from '@/lib/api/params'

const schema = z.object({ ai_enabled: z.boolean() }).strict()

export const PATCH = route<{ id: string }, typeof schema>({ body: schema, limit: 30 }, async ({ params, body, supabase }) =>
  unwrap(await supabase.rpc('set_company_ai', { p_organization_id: requireUuid(params.id), p_enabled: body.ai_enabled })) ?? { ok: true })
