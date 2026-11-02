// POST /api/leads/meetings/:id/cancel — the meeting won't happen (cancelled or no-show).
// Tags: LEADS SEC-AUTHZ (checked in cancel_lead_meeting)
import { route, unwrap } from '@/lib/api/handler'
import { requireUuid } from '@/lib/api/params'

export const POST = route<{ id: string }>({ limit: 60 }, async ({ params, supabase }) =>
  unwrap(await supabase.rpc('cancel_lead_meeting', { p_id: requireUuid(params.id) })))
