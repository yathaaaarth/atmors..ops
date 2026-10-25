// "Clear finished tasks": removes every approved/cancelled task from the lists
// (archived — reports and history keep them; restorable).  Tags: FR-013
'use client'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'
import { ActionDialog } from '@/components/ui/action-dialog'

export function ClearFinishedTasks() {
  const router = useRouter()
  return (
    <ActionDialog
      trigger="Clear finished"
      triggerClass="btn-secondary"
      title="Clear finished tasks?"
      description="Every approved and cancelled task disappears from your lists. Past daily reports and task history keep them, and you can restore any of them from Show deleted."
      confirmLabel="Clear finished"
      onConfirm={async () => {
        const r = await api<{ archived: number }>('/api/tasks/archive-finished')
        if (!r.ok) return r.message
        router.refresh()
        return null
      }}
    />
  )
}
