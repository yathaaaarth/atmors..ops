// POST /api/meetings/sync — admin/reviewer "Sync now": fetch Calendly immediately.
// Tags: MEETINGS SEC-AUTHZ
import { route } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { ApiError } from '@/lib/api/errors'
import { syncCalendly } from '@/lib/meetings/sync'

export const POST = route({ limit: 6 }, async () => {
  await apiContext(['admin', 'reviewer'])
  const r = await syncCalendly()
  if (!r.ok) throw new ApiError(502, 'server_error', r.error)
  return r
})
