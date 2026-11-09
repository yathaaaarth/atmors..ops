// Leads: two channels. Harvey (the cold-email agent on the founder's laptop)
// and Lincoln (LinkedIn notes Gemini drafts and a person sends by hand). Each
// button shows how much is waiting on you. Admins and reviewers only.  Tags: LEADS
import { requireContext } from '@/lib/auth/context'
import { harveyConnected, harveyWaiting } from '@/lib/leads/load'
import { linkedinWaiting } from '@/lib/linkedin/load'
import { PageHeader } from '@/components/ui/states'
import { ChannelSwitch } from './channels'

export default async function LeadsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const [hasHarvey, harvey, lincoln] = await Promise.all([harveyConnected(org), harveyWaiting(org), linkedinWaiting(org)])
  return (
    <>
      <PageHeader title="Leads" description={hasHarvey
        ? 'Harvey sends cold emails. Lincoln writes LinkedIn notes that you send by hand.'
        : 'Lincoln finds what to say to each prospect on LinkedIn; you send it by hand.'} />
      {hasHarvey && <ChannelSwitch harvey={harvey} lincoln={lincoln.firstDms + lincoln.replies} />}
      <div className="mt-5">{children}</div>
    </>
  )
}
