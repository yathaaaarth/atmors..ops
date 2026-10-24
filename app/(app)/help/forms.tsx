'use client'
// Tags: team help
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'
import { Notice } from '@/components/ui/states'

const OTHER = '__other'

/** Opens (and scrolls to) the request a notification linked to: /help#h-<id>. */
export function OpenFromHash() {
  useEffect(() => {
    const open = () => {
      const el = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null
      if (el instanceof HTMLDetailsElement) { el.open = true; el.scrollIntoView({ block: 'start' }) }
    }
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [])
  return null
}

export function AskHelpForm({ people, tasks, defaultTask }: { people: { id: string; name: string }[]; tasks: { id: string; title: string }[]; defaultTask?: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  // Every request says what it's about: one of your tasks, or a topic you type.
  const [about, setAbout] = useState(defaultTask ?? (tasks.length ? '' : OTHER))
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
        const other = about === OTHER
        const r = await api('/api/help', 'POST', {
          helper_id: fd.get('helper_id'),
          message: fd.get('message'),
          task_id: other ? null : about,
          about: other ? fd.get('about') ?? '' : undefined,
        })
        setBusy(false)
        if (!r.ok) return setMsg({ tone: 'error', text: r.details?.[0]?.message ?? r.message })
        form.reset()
        setAbout(tasks.length ? '' : OTHER)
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
        <label htmlFor="h-task" className="label">About</label>
        <select id="h-task" required className="input" value={about} onChange={(e) => setAbout(e.target.value)}>
          <option value="" disabled>Choose what it’s about</option>
          {tasks.length > 0 && (
            <optgroup label="One of your tasks">
              {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </optgroup>
          )}
          <option value={OTHER}>Something else — I’ll type it</option>
        </select>
        {about === OTHER && (
          <>
            <label htmlFor="h-about" className="sr-only">What is it about?</label>
            <input id="h-about" name="about" required maxLength={200} className="input mt-2" placeholder="e.g. Brand guidelines, client call, laptop setup" />
          </>
        )}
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

type Msg = { id: string; author: string; name: string; body: string; at: string; edited: boolean; deleted: boolean }

/** Chat-style thread: bubbles, edit/delete your own messages, slim send bar. */
export function HelpThread({ id, solved, about, me, first, replies }: { id: string; solved: boolean; about: string | null; me: string; first: Msg; replies: Msg[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function call(path: string, method: 'POST' | 'PATCH' | 'DELETE', body: Record<string, unknown> = {}) {
    setBusy(true)
    setError(null)
    const r = await api(path, method, body)
    setBusy(false)
    if (!r.ok) { setError(r.details?.[0]?.message ?? r.message); return false }
    router.refresh()
    return true
  }

  return (
    <div className="space-y-3 border-t border-line px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
        <span className="min-w-0 truncate">{about && <>📌 {about}</>}</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => call(`/api/help/${id}/status`, 'POST', { solved: !solved })}
          className={`shrink-0 rounded-full border px-3 py-1 font-medium ${solved ? 'border-line text-ink-soft' : 'border-success/40 text-success'}`}
        >
          {solved ? '↺ Reopen' : '✓ Mark solved'}
        </button>
      </div>

      <ul className="space-y-2">
        <Bubble m={first} mine={first.author === me} busy={busy}
          onEdit={(text) => call(`/api/help/${id}`, 'PATCH', { message: text })}
          onDelete={() => call(`/api/help/${id}`, 'DELETE')}
          deleteLabel="Delete request" />
        {replies.map((m) => (
          <Bubble key={m.id} m={m} mine={m.author === me} busy={busy}
            onEdit={(text) => call(`/api/help/replies/${m.id}`, 'PATCH', { message: text })}
            onDelete={() => call(`/api/help/replies/${m.id}`, 'DELETE')}
            deleteLabel="Delete" />
        ))}
      </ul>

      {error && <Notice tone="error">{error}</Notice>}

      {solved ? (
        <p className="text-center text-xs text-ink-soft">Marked solved — reopen to keep talking.</p>
      ) : (
        <form
          className="flex items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            if (await call(`/api/help/${id}/replies`, 'POST', { body: new FormData(form).get('body') })) form.reset()
          }}
        >
          <label htmlFor={`r-${id}`} className="sr-only">Message</label>
          <input id={`r-${id}`} name="body" required maxLength={2000} autoComplete="off" className="input min-w-0 flex-1 rounded-full px-4" placeholder="Message…" />
          <button aria-label="Send" disabled={busy} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-white disabled:opacity-50">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z" /></svg>
          </button>
        </form>
      )}
    </div>
  )
}

function Bubble({ m, mine, busy, onEdit, onDelete, deleteLabel }: {
  m: Msg; mine: boolean; busy: boolean; onEdit: (text: string) => Promise<boolean>; onDelete: () => Promise<boolean>; deleteLabel: string
}) {
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const side = mine ? 'items-end' : 'items-start'

  if (m.deleted) {
    return (
      <li className={`flex flex-col ${side}`}>
        <p className="rounded-2xl border border-dashed border-line px-3 py-1.5 text-sm italic text-ink-soft">Message deleted</p>
      </li>
    )
  }
  return (
    <li className={`flex flex-col ${side}`}>
      {!mine && <span className="mb-0.5 px-1 text-xs font-medium text-ink-soft">{m.name}</span>}
      {editing ? (
        <form
          className="flex w-full max-w-[85%] items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await onEdit(String(new FormData(e.currentTarget).get('text') ?? ''))) setEditing(false)
          }}
        >
          <label htmlFor={`e-${m.id}`} className="sr-only">Edit message</label>
          <input id={`e-${m.id}`} name="text" defaultValue={m.body} required maxLength={2000} autoFocus className="input min-w-0 flex-1 rounded-full px-4" />
          <button disabled={busy} className="text-sm font-medium text-brand">Save</button>
          <button type="button" className="text-sm text-ink-soft" onClick={() => setEditing(false)}>Cancel</button>
        </form>
      ) : (
        <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${mine ? 'rounded-br-md bg-brand text-white' : 'rounded-bl-md bg-canvas text-ink'}`}>
          {m.body}
        </p>
      )}
      <span className="mt-0.5 flex items-center gap-2 px-1 text-[11px] text-ink-soft">
        {m.at}{m.edited && ' · edited'}
        {mine && !editing && (confirming ? (
          <>
            <button type="button" disabled={busy} className="font-medium text-danger" onClick={async () => { if (!(await onDelete())) setConfirming(false) }}>{deleteLabel}?</button>
            <button type="button" onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : (
          <>
            <button type="button" className="-my-1 px-1 py-1 underline-offset-2 hover:underline" onClick={() => setEditing(true)}>Edit</button>
            <button type="button" className="-my-1 px-1 py-1 underline-offset-2 hover:underline" onClick={() => setConfirming(true)}>Delete</button>
          </>
        ))}
      </span>
    </li>
  )
}
