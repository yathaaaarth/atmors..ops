// Leads: what Harvey (the cold-email agent on the founder's laptop) found,
// drafted and heard back. Everyone reads; admins approve drafts.  Tags: LEADS
import { requireContext } from '@/lib/auth/context'
import { loadSyncState } from '@/lib/leads/load'
import { PageHeader } from '@/components/ui/states'
import { LeadsTabs } from './tabs'
import { SyncBanner } from './ui'

export default async function LeadsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext(['admin', 'reviewer'])
  const state = await loadSyncState(ctx.organization.id)
  return (
    <>
      <PageHeader title="Leads" description="Founders Harvey found, the emails it drafted, and who replied." />
      <SyncBanner state={state} now={Date.now()} />
      <LeadsTabs />
      <div className="mt-5">{children}</div>
    </>
  )
}
