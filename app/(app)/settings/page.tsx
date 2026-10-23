// Organization (admin) + personal settings.  Tags: RPT-TZ §8 Settings §13 preferences
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { PageHeader } from '@/components/ui/states'
import { OrgSettingsForm, ProfileForm } from './forms'

export const metadata: Metadata = { title: 'Settings' }

export default async function SettingsPage() {
  const ctx = await requireContext()
  const zones = Intl.supportedValuesOf('timeZone')
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card" aria-labelledby="me-h">
          <h2 id="me-h" className="h2 mb-3">Your profile</h2>
          <ProfileForm fullName={ctx.profile.full_name} email={ctx.email} notifyEmail={ctx.profile.notify_email} />
        </section>
        {ctx.role === 'admin' && (
          <section className="card" aria-labelledby="org-h">
            <h2 id="org-h" className="h2 mb-3">Organization</h2>
            <OrgSettingsForm name={ctx.organization.name} timezone={ctx.organization.timezone} zones={zones} />
          </section>
        )}
      </div>
    </>
  )
}
