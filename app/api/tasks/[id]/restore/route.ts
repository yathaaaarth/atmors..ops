// POST /api/tasks/:id/restore → public.restore_task() (undo a delete; admin)
import { route, unwrap } from '@/lib/api/handler'
import { requireUuid } from '@/lib/api/params'

export const POST = route<{ id: string }>({ limit: 60 }, async ({ params, supabase }) =>
  unwrap(await supabase.rpc('restore_task', { p_task_id: requireUuid(params.id) })),
)
