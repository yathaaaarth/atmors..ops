'use client'
// Tags: RPT-TZ §13 preferences
import { useState } from 'react'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'
import { Notice } from '@/components/ui/states'
import { useRefresh } from '@/lib/client/use-refresh'

function useSave() {
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [working, setBusy] = useState(false)
  const [refreshing, refresh] = useRefresh()
  const busy = working || refreshing
  const save = async (path: string, body: Record<string, unknown>) => {
    setBusy(true)
    const r = await api(path, 'PATCH', body)
    setBusy(false)
    setMsg(r.ok ? null : { tone: 'error', text: r.details?.[0]?.message ?? r.message })
    if (r.ok) { toast('Settings saved'); refresh() }
  }
  return { msg, busy, save }
}

export function ProfileForm({ fullName, email, notifyEmail }: { fullName: string; email: string; notifyEmail: boolean }) {
  const { msg, busy, save } = useSave()
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        void save('/api/settings/profile', { full_name: fd.get('full_name'), notify_email: fd.get('notify_email') === 'on' })
      }}
    >
      <p className="muted">Signed in as {email}</p>
      <div>
        <label htmlFor="p-name" className="label">Display name</label>
        <input id="p-name" name="full_name" defaultValue={fullName} maxLength={120} className="input" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="notify_email" defaultChecked={notifyEmail} />
        Email me when I don’t have pop-ups turned on on any device (in-app notifications are always on)
      </label>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <button className="btn-primary" disabled={busy}>Save</button>
    </form>
  )
}

export function OrgSettingsForm({ name, timezone, zones }: { name: string; timezone: string; zones: string[] }) {
  const { msg, busy, save } = useSave()
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        void save('/api/settings/organization', { name: fd.get('name'), timezone: fd.get('timezone') })
      }}
    >
      <div>
        <label htmlFor="o-name" className="label">Name</label>
        <input id="o-name" name="name" defaultValue={name} required maxLength={120} className="input" />
      </div>
      <div>
        <label htmlFor="o-tz" className="label">Timezone</label>
        <select id="o-tz" name="timezone" defaultValue={timezone} className="input">
          {(zones.includes(timezone) ? zones : [timezone, ...zones]).map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
        <p className="hint">Defines the business day for reports and how deadlines are displayed.</p>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <button className="btn-primary" disabled={busy}>Save</button>
    </form>
  )
}
