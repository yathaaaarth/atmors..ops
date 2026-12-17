// Leads: up to three channels. Harvey (the cold-email agent on the founder's
// laptop, where connected), Lincoln (LinkedIn notes Gemini drafts and a person
// sends by hand) and Scout (people asking for help on Reddit and X). Each
// button shows how much is waiting on you. Admins and reviewers only.  Tags: LEADS
import { requireContext } from '@/lib/auth/context'
import { harveyConnected, harveyWaiting } from '@/lib/leads/load'
import { linkedinWaiting } from '@/lib/linkedin/load'
import { scoutWaiting } from '@/lib/scout/load'
import { PageHeader } from '@/components/ui/states'
import { ChannelSwitch } from './channels'

export default async function LeadsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const [hasHarvey, harvey, lincoln, scout] = await Promise.all([harveyConnected(org), harveyWaiting(org), linkedinWaiting(org), scoutWaiting(org)])
  return (
    <>
      <PageHeader title="Leads" description={hasHarvey
        ? 'Harvey sends cold emails. Lincoln writes LinkedIn notes that you send by hand. Scout finds people asking for help on Reddit and X.'
        : 'Lincoln finds what to say to each prospect on LinkedIn. Scout finds people asking for help on Reddit and X. You send everything by hand.'} />
      <ChannelSwitch harvey={hasHarvey ? harvey : null} lincoln={lincoln.firstDms + lincoln.replies} scout={scout} />
      <div className="mt-5">{children}</div>
    </>
  )
}
