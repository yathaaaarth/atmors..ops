// POST /api/tasks/archive-finished → "Clear finished tasks" (approved + cancelled; admin)
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'

export const POST = route({ limit: 10 }, async ({ supabase }) => {
  const ctx = await apiContext(['admin'])
  return { archived: unwrap(await supabase.rpc('archive_finished_tasks', { p_organization_id: ctx.organization.id })) }
})
