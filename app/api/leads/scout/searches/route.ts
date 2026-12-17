// POST /api/leads/scout/searches — add a keyword search (Reddit / X) or a
// subreddit to watch. Checked again in add_scout_search.  Tags: LEADS SEC-AUTHZ SEC-INPUT
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { scoutSearchSchema } from '@/lib/validation/schemas'

export const POST = route({ body: scoutSearchSchema, limit: 60 }, async ({ body, supabase }) => {
  const ctx = await apiContext(['admin', 'reviewer'])
  return unwrap(await supabase.rpc('add_scout_search', {
    p_organization_id: ctx.organization.id, p_platform: body.platform, p_kind: body.kind, p_query: body.query,
  }))
})
