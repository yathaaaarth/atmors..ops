'use client'
// Tags: FR-002 UX-CONFIRM
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'
import { ASSIGNABLE_ROLES, type Role } from '@/lib/types'
import { ActionDialog } from '@/components/ui/action-dialog'
import { Notice } from '@/components/ui/states'

export function InviteForm() {
  const router = useRouter()
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const fd = new FormData(form)
    setBusy(true)
    const r = await api<{
      email_sent: boolean
      email_issue: 'not_configured' | 'bad_key' | 'already_registered' | 'send_failed' | null
      diagnostics?: { configured_key: string; supabase_error: string | null }
    }>(
      '/api/team/invitations', 'POST', { email: fd.get('email'), role: fd.get('role') })
    setBusy(false)
    if (!r.ok) return setMsg({ tone: 'error', text: r.details?.[0]?.message ?? r.message })
    const text = {
      sent: 'Invitation email sent.',
      already_registered: 'Invitation recorded. This person already has an account — they can sign in from the login page and accept it.',
      not_configured: 'Invitation recorded, but NO email was sent: the server is missing SUPABASE_SERVICE_ROLE_KEY. Fix it in Vercel → Settings → Environment Variables, redeploy, then revoke and re-invite.',
      bad_key: 'Invitation recorded, but NO email was sent: the server’s SUPABASE_SERVICE_ROLE_KEY is wrong (Supabase refused it). In Vercel, paste the service_role / secret key from Supabase → Project Settings → API Keys, redeploy, then revoke and re-invite.',
      send_failed: 'Invitation recorded, but the email could not be sent. Check Supabase → Logs → Auth and your SMTP settings, then revoke and re-invite.',
    }[r.data.email_sent ? 'sent' : r.data.email_issue ?? 'send_failed']
    const d = r.data.diagnostics
    const detail = d ? ` [Server has: ${d.configured_key}${d.supabase_error ? ` · Supabase said: ${d.supabase_error}` : ''}]` : ''
    setMsg({ tone: r.data.email_sent || r.data.email_issue === 'already_registered' ? 'success' : 'error', text: text + detail })
    form.reset()
    router.refresh()
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
      <div>
        <label htmlFor="inv-email" className="label">Email</label>
        <input id="inv-email" name="email" type="email" required maxLength={320} className="input" />
      </div>
      <div>
        <label htmlFor="inv-role" className="label">Role</label>
        <select id="inv-role" name="role" className="input" defaultValue="member">
          {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r} className="capitalize">{r}</option>)}
        </select>
      </div>
      <button className="btn-primary" disabled={busy}>{busy ? 'Inviting…' : 'Invite'}</button>
      {msg && <div className="sm:col-span-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
    </form>
  )
}

export function MemberControls({ userId, role, status, name }: { userId: string; role: Role; status: 'active' | 'deactivated'; name: string }) {
  const router = useRouter()
  const patch = async (body: Record<string, string>) => {
    const r = await api(`/api/team/members/${userId}`, 'PATCH', body)
    if (!r.ok) return r.message
    router.refresh()
    return null
  }
  return (
    <div className="flex flex-wrap gap-2 md:justify-end">
      <ActionDialog
        trigger="Change role"
        triggerClass="btn-ghost min-h-10 md:min-h-8 px-2 py-1"
        title={`Change role for ${name}`}
        confirmLabel="Save"
        fields={[{ name: 'role', label: 'Role', type: 'select', defaultValue: role, options: ASSIGNABLE_ROLES.map((r) => ({ value: r, label: r })) }]}
        onConfirm={(v) => patch({ role: v.role ?? role })}
      />
      {status === 'active' ? (
        <ActionDialog
          trigger="Deactivate"
          triggerClass="btn-ghost min-h-10 md:min-h-8 px-2 py-1 text-danger"
          title={`Deactivate ${name}?`}
          description="They immediately lose access to all protected data and actions. Their history is kept. Reassign their open tasks."
          confirmLabel="Deactivate"
          confirmClass="btn-danger"
          onConfirm={() => patch({ status: 'deactivated' })}
        />
      ) : (
        <>
          <ActionDialog
            trigger="Reactivate"
            triggerClass="btn-ghost min-h-10 md:min-h-8 px-2 py-1"
            title={`Reactivate ${name}?`}
            confirmLabel="Reactivate"
            onConfirm={() => patch({ status: 'active' })}
          />
          <ActionDialog
            trigger="Delete"
            triggerClass="btn-ghost min-h-10 md:min-h-8 px-2 py-1 text-danger"
            title={`Delete ${name} from the team list?`}
            description="They disappear from this list. Their past tasks, reports and history keep their name. You can invite them again later."
            confirmLabel="Delete"
            confirmClass="btn-danger"
            onConfirm={async () => {
              const r = await api(`/api/team/members/${userId}`, 'DELETE')
              if (!r.ok) return r.message
              router.refresh()
              return null
            }}
          />
        </>
      )}
    </div>
  )
}

export function RevokeInvite({ id }: { id: string }) {
  const router = useRouter()
  return (
    <ActionDialog
      trigger="Revoke"
      triggerClass="btn-ghost min-h-10 md:min-h-8 px-2 py-1 text-danger"
      title="Revoke this invitation?"
      confirmLabel="Revoke"
      confirmClass="btn-danger"
      onConfirm={async () => {
        const r = await api(`/api/team/invitations/${id}`, 'DELETE')
        if (!r.ok) return r.message
        router.refresh()
        return null
      }}
    />
  )
}
