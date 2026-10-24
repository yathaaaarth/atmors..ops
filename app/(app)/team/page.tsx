// Team: members, roles, invitations, deactivation (admin actions).
// Tags: FR-002 §3.2 (PRD §8 Team)
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { getMembers } from '@/lib/data/members'
import { formatDateTime } from '@/lib/dates'
import { PageHeader } from '@/components/ui/states'
import { InviteForm, MemberControls, RevokeInvite } from './controls'

const gmail = (to: string) => `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}`

function EmailLink({ email }: { email: string }) {
  if (!email) return null
  return <a href={gmail(email)} target="_blank" rel="noopener noreferrer" className="link break-all" title="Write in Gmail">✉ {email}</a>
}

export const metadata: Metadata = { title: 'Team' }

export default async function TeamPage() {
  const ctx = await requireContext()
  const isAdmin = ctx.role === 'admin'
  const supabase = await createClient()
  const [members, { data: invites }] = await Promise.all([
    getMembers(ctx.organization.id),
    isAdmin
      ? supabase.from('invitations').select('id,email,role,expires_at').eq('organization_id', ctx.organization.id).is('accepted_at', null).is('revoked_at', null).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role: string; expires_at: string }[] }),
  ])
  const visible = isAdmin ? members : members.filter((m) => m.status === 'active')

  return (
    <>
      <PageHeader title="Team" description={`${members.filter((m) => m.status === 'active').length} active members`} />
      {isAdmin && (
        <section className="card mb-6" aria-labelledby="invite-h">
          <h2 id="invite-h" className="h2 mb-3">Invite someone</h2>
          <InviteForm />
        </section>
      )}
      <section aria-label="Members">
      <ul className="card divide-y divide-line p-0 md:hidden">
        {visible.map((m) => (
          <li key={m.user_id} className="p-3">
            <p className="font-medium">{m.name}{m.user_id === ctx.userId && <span className="muted"> (you)</span>}</p>
            <p className="text-sm"><EmailLink email={m.email} /></p>
            <p className="mt-1 text-sm">
              <span className="capitalize">{m.role}</span> · {m.status === 'active' ? 'Active' : <span className="font-medium text-danger">Deactivated</span>}
            </p>
            {isAdmin && m.user_id !== ctx.userId && <div className="mt-2 -ml-2"><MemberControls userId={m.user_id} role={m.role} status={m.status} name={m.name} /></div>}
          </li>
        ))}
      </ul>
      <div className="card hidden overflow-x-auto p-0 md:block">
        <table className="table">
          <thead>
            <tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Status</th>{isAdmin && <th scope="col"><span className="sr-only">Actions</span></th>}</tr>
          </thead>
          <tbody>
            {visible.map((m) => (
              <tr key={m.user_id}>
                <td>{m.name}{m.user_id === ctx.userId && <span className="muted"> (you)</span>}</td>
                <td><EmailLink email={m.email} /></td>
                <td className="capitalize">{m.role}</td>
                <td>{m.status === 'active' ? 'Active' : <span className="font-medium text-danger">Deactivated</span>}</td>
                {isAdmin && (
                  <td>{m.user_id !== ctx.userId && <MemberControls userId={m.user_id} role={m.role} status={m.status} name={m.name} />}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </section>
      {isAdmin && !!invites?.length && (
        <section className="card mt-6" aria-labelledby="pending-inv-h">
          <h2 id="pending-inv-h" className="h2 mb-2">Pending invitations</h2>
          <ul className="divide-y divide-line text-sm">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{i.email} · <span className="capitalize">{i.role}</span> · expires {formatDateTime(i.expires_at, ctx.organization.timezone)}</span>
                <RevokeInvite id={i.id} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
