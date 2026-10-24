'use client'
// Tags: team help
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'
import { Notice } from '@/components/ui/states'

export function AskHelpForm({ people, tasks, defaultTask }: { people: { id: string; name: string }[]; tasks: { id: string; title: string }[]; defaultTask?: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  if (people.length === 0) return <p className="muted">There’s no one else on the team yet.</p>
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const form = e.currentTarget
        const fd = new FormData(form)
        setBusy(true)
        setMsg(null)
        const r = await api('/api/help', 'POST', { helper_id: fd.get('helper_id'), message: fd.get('message'), task_id: fd.get('task_id') || null })
        setBusy(false)
        if (!r.ok) return setMsg({ tone: 'error', text: r.details?.[0]?.message ?? r.message })
        form.reset()
        setMsg({ tone: 'success', text: 'Sent. They’ve been notified.' })
        router.refresh()
      }}
    >
      <div>
        <label htmlFor="h-who" className="label">Who can help?</label>
        <select id="h-who" name="helper_id" required className="input" defaultValue="">
          <option value="" disabled>Choose a teammate</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="h-task" className="label">About a task (optional)</label>
        <select id="h-task" name="task_id" className="input" defaultValue={defaultTask ?? ''}>
          <option value="">— Not about a specific task —</option>
          {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="h-msg" className="label">What do you need?</label>
        <textarea id="h-msg" name="message" required rows={3} maxLength={2000} className="input" placeholder="e.g. Can you show me how to export the report as PDF?" />
      </div>
      {msg && <div className="sm:col-span-2"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <div className="sm:col-span-2">
        <button className="btn-primary w-full sm:w-auto" disabled={busy}>{busy ? 'Sending…' : 'Ask for help'}</button>
      </div>
    </form>
  )
}

export function HelpActions({ id, solved }: { id: string; solved: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function call(path: string, body: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    const r = await api(`/api/help/${id}/${path}`, 'POST', body)
    setBusy(false)
    if (!r.ok) { setError(r.details?.[0]?.message ?? r.message); return false }
    router.refresh()
    return true
  }
  return (
    <div className="space-y-2">
      {!solved && (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            if (await call('replies', { body: new FormData(form).get('body') })) form.reset()
          }}
        >
          <label htmlFor={`r-${id}`} className="sr-only">Reply</label>
          <input id={`r-${id}`} name="body" required maxLength={2000} className="input flex-1" placeholder="Write a reply…" />
          <button className="btn-secondary" disabled={busy}>Reply</button>
        </form>
      )}
      <button className="btn-ghost px-2" disabled={busy} onClick={() => call('status', { solved: !solved })}>
        {solved ? '↺ Reopen' : '✓ Mark solved'}
      </button>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}
