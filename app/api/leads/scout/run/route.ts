// POST /api/leads/scout/run — "Run now": leaves a request the Scout laptop
// picks up within 30 s. Never reaches Reddit or X from the server.  Tags: LEADS SEC-AUTHZ
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'

export const POST = route({ limit: 20 }, async ({ supabase }) => {
  const ctx = await apiContext(['admin', 'reviewer'])
  return unwrap(await supabase.rpc('request_scout_run', { p_organization_id: ctx.organization.id }))
})
