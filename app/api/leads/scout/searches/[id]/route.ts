// PATCH  /api/leads/scout/searches/:id — pause or resume a search.
// DELETE /api/leads/scout/searches/:id — remove it (the posts it found stay).
// Tags: LEADS SEC-AUTHZ
import { route, unwrap } from '@/lib/api/handler'
import { requireUuid } from '@/lib/api/params'
import { scoutSearchActiveSchema } from '@/lib/validation/schemas'

export const PATCH = route<{ id: string }, typeof scoutSearchActiveSchema>({ body: scoutSearchActiveSchema, limit: 60 }, async ({ params, body, supabase }) =>
  unwrap(await supabase.rpc('set_scout_search', { p_id: requireUuid(params.id), p_active: body.active })))

export const DELETE = route<{ id: string }>({ limit: 60 }, async ({ params, supabase }) =>
  unwrap(await supabase.rpc('delete_scout_search', { p_id: requireUuid(params.id) })))
