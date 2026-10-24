// Organization (admin) + personal settings, including password sign-in.
// Tags: RPT-TZ §8 Settings §13 preferences SEC-AUTHN
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { PageHeader } from '@/components/ui/states'
import { OrgSettingsForm, ProfileForm } from './forms'
import { PasswordForm } from './password-form'
import { DesktopNotificationSetting } from '@/components/layout/notification-popups'
import { InstallApp } from '@/components/layout/install-app'

export const metadata: Metadata = { title: 'Settings' }

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const ctx = await requireContext()
  const welcome = (await searchParams).welcome === '1'
  const zones = Intl.supportedValuesOf('timeZone')
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <section id="password" className={`card ${welcome ? 'border-brand ring-2 ring-brand/30' : ''}`} aria-labelledby="pw-h">
          <h2 id="pw-h" className="h2 mb-3">Password</h2>
          <PasswordForm email={ctx.email} highlight={welcome} />
        </section>
        <section className="card" aria-labelledby="pop-h">
          <h2 id="pop-h" className="h2 mb-3">Pop-up notifications</h2>
          <p className="muted mb-3">In-app pop-ups always appear while Atmors Ops is open. System pop-ups also alert you on your phone or computer when the app is in the background.</p>
          <DesktopNotificationSetting />
        </section>
        <section id="install" className="card" aria-labelledby="install-h">
          <h2 id="install-h" className="h2 mb-3">Install on your phone</h2>
          <p className="muted mb-3">Add Ops Tracker to your home screen to open it full-screen, like an app.</p>
          <InstallApp />
        </section>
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
