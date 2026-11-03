// POST /api/meetings/link — admin: this organization uses the server's Calendly account.
// Tags: MEETINGS SEC-AUTHZ (checked in link_calendly)
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { syncCalendly } from '@/lib/meetings/sync'

export const POST = route({ limit: 6 }, async ({ supabase }) => {
  const ctx = await apiContext(['admin'])
  unwrap(await supabase.rpc('link_calendly', { p_organization_id: ctx.organization.id }))
  return await syncCalendly()
})
