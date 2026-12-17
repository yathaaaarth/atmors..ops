// POST /api/leads/scout/status — move posts to saved / contacted / replied /
// won / skipped (or back to new). Only posts of the caller's own company
// change (set_scout_status).  Tags: LEADS SEC-AUTHZ
import { route, unwrap } from '@/lib/api/handler'
import { scoutStatusSchema } from '@/lib/validation/schemas'

export const POST = route({ body: scoutStatusSchema, limit: 120 }, async ({ body, supabase }) =>
  ({ changed: unwrap(await supabase.rpc('set_scout_status', { p_ids: body.ids, p_status: body.status })) }))
