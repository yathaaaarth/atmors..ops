// Organization (admin) + personal settings, including password sign-in.
// Tags: RPT-TZ §8 Settings §13 preferences SEC-AUTHN
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { PageHeader } from '@/components/ui/states'
import { OrgSettingsForm, ProfileForm } from './forms'
import { PasswordForm } from './password-form'
import { DesktopNotificationSetting } from '@/components/layout/notification-popups'
import { InstallApp } from '@/components/layout/install-app'
import { PhoneOnly } from '@/components/ui/phone-only'
import { ThemeSwitcher } from '@/components/layout/theme'
import { PushDevices } from '@/components/layout/push-devices'
import { serverEnv } from '@/lib/server-env'
import { createClient } from '@/lib/supabase/server'
import { formatDateTime } from '@/lib/dates'
import { LINK_LIMITS } from '@/lib/auth/access'

export const metadata: Metadata = { title: 'Settings' }

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const ctx = await requireContext()
  const welcome = (await searchParams).welcome === '1'
  const zones = Intl.supportedValuesOf('timeZone')
  // Admins: recent sign-in-link attempts from emails that aren't on the team.
  const refused = ctx.role === 'admin'
    ? ((await (await createClient()).rpc('recent_refused_sign_ins', { p_limit: 15 })).data as { email_masked: string | null; outcome: string; attempts: number; last_at: string }[] | null) ?? []
    : []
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
          <p className="muted mb-3">In-app pop-ups always appear while Atmors Ops is open. Turn on pop-ups on each phone or computer you use to get alerts there even when the app is closed. Without them, you’ll get an email instead.</p>
          <DesktopNotificationSetting vapidKey={serverEnv().VAPID_PUBLIC_KEY ?? null} />
          <PushDevices vapidKey={serverEnv().VAPID_PUBLIC_KEY ?? null} />
        </section>
        <section className="card" aria-labelledby="look-h">
          <h2 id="look-h" className="h2 mb-1">Appearance</h2>
          <p className="muted mb-3">System follows your phone or computer’s dark mode.</p>
          <ThemeSwitcher />
        </section>
        <PhoneOnly>
          <section id="install" className="card" aria-labelledby="install-h">
            <h2 id="install-h" className="h2 mb-3">Install on your phone</h2>
            <p className="muted mb-3">Add Ops Tracker to your home screen to open it full-screen, like an app.</p>
            <InstallApp />
          </section>
        </PhoneOnly>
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
        {ctx.role === 'admin' && (
          <section id="security" className="card scroll-mt-24" aria-labelledby="sec-h">
            <h2 id="sec-h" className="h2 mb-1">Sign-in security</h2>
            <p className="muted mb-3">
              Emails that asked for a sign-in link but aren’t on the team (last 7 days). A network is locked out for an hour after {LINK_LIMITS.unknownEmailsPerNetwork} unknown
              emails, and you’re alerted if many are tried at once.
            </p>
            {refused.length === 0 ? (
              <p className="text-sm text-ink-soft">No refused attempts.</p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                {refused.map((r) => (
                  <li key={`${r.email_masked}-${r.last_at}`} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="min-w-0 truncate font-medium">{r.email_masked ?? 'Unknown'}</span>
                    <span className="shrink-0 text-xs text-ink-soft">
                      {r.attempts} {r.attempts === 1 ? 'try' : 'tries'}{r.outcome === 'blocked' ? ' · blocked' : ''} · {formatDateTime(r.last_at, ctx.organization.timezone)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </>
  )
}
