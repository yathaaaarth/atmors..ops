// Signed in but no active membership: accept a pending invitation, or see why
// access is unavailable (e.g. deactivated).  Tags: FR-002 §3.2
import { redirect } from 'next/navigation'
import { getContext } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { AcceptInvitation } from './accept'

export const dynamic = 'force-dynamic'

export default async function Onboarding() {
  const ctx = await getContext()
  if (ctx === null) redirect('/login')
  const supabase = await createClient()
  // RLS returns only pending invitations addressed to the caller's own email (admins see their org's).
  const { data: invites } = await supabase
    .from('invitations')
    .select('id, role, expires_at, organization_id')
    .is('accepted_at', null)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .returns<{ id: string; role: string; expires_at: string; organization_id: string }[]>()
  // Already a member (e.g. the bootstrapped admin following their invite link) and nothing to accept.
  if (ctx !== 'no-membership' && !invites?.length) redirect('/')

  return (
    <main id="main" className="mx-auto max-w-lg px-4 py-16">
      <h1 className="h1 mb-2">Welcome</h1>
      {invites && invites.length > 0 ? (
        <div className="space-y-3">
          <p className="muted">You have been invited to join a workspace.</p>
          {invites.map((i) => (
            <div key={i.id} className="card flex items-center justify-between gap-3">
              <span>Role: <strong className="capitalize">{i.role}</strong></span>
              <AcceptInvitation id={i.id} />
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">
          {ctx === 'no-membership'
            ? 'Your account has no active workspace membership. If you were recently deactivated or your invitation expired, ask an admin.'
            : 'You already have access.'}
        </p>
      )}
      <form action="/auth/signout" method="post" className="mt-8">
        <button className="btn-secondary">Sign out</button>
      </form>
    </main>
  )
}
