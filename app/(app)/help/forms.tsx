'use client'
// Tags: team help
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/client/api'
import { Notice } from '@/components/ui/states'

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

export function AskHelpForm({ people, task }: { people: { id: string; name: string }[]; task?: { id: string; title: string } }) {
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
        const r = await api('/api/help', 'POST', {
          helper_id: fd.get('helper_id'),
          message: fd.get('message'),
          task_id: task?.id ?? null,
          about: String(fd.get('about') ?? ''),
        })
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
        <label htmlFor="h-about" className="label">About <span className="font-normal text-ink-soft">(optional)</span></label>
        <input id="h-about" name="about" maxLength={200} defaultValue={task?.title} className="input" placeholder="e.g. Brand guidelines, client call" />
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

type Msg = { id: string; author: string; name: string; body: string; at: string; createdAt: string; edited: boolean; deleted: boolean }

/** Chat-style thread: bubbles, ⋯ edit/delete on your own messages, Sent/Seen, slim send bar. */
export function HelpThread({ id, solved, about, me, unread, canMarkRead, otherReadAt, canDelete, first, replies }: {
  id: string; solved: boolean; about: string | null; me: string; unread: boolean; canMarkRead: boolean
  otherReadAt: string | null; canDelete: boolean; first: Msg; replies: Msg[]
}) {
  const router = useRouter()
  const root = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function call(path: string, method: 'POST' | 'PATCH' | 'DELETE', body: Record<string, unknown> = {}) {
    setBusy(true)
    setError(null)
    const r = await api(path, method, body)
    setBusy(false)
    if (!r.ok) { setError(r.details?.[0]?.message ?? r.message); return false }
    router.refresh()
    return true
  }

  // Opening a thread with new messages marks it seen (powers the other side's "Seen").
  useEffect(() => {
    const details = root.current?.closest('details')
    if (!details || !canMarkRead) return
    const mark = () => { if (details.open && unread) void api(`/api/help/${id}/read`).then(() => router.refresh()) }
    mark()
    details.addEventListener('toggle', mark)
    return () => details.removeEventListener('toggle', mark)
  }, [id, unread, canMarkRead, router])

  const all = [first, ...replies]
  const lastMine = [...all].reverse().find((m) => m.author === me && !m.deleted)
  const seen = !!lastMine && !!otherReadAt && otherReadAt >= lastMine.createdAt

  return (
    <div ref={root} className="space-y-3 border-t border-line px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
        <span className="min-w-0 truncate">{about && <>📌 {about}</>}</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => call(`/api/help/${id}/status`, 'POST', { solved: !solved })}
          className={`shrink-0 rounded-full border px-3 py-1 font-medium active:scale-95 ${solved ? 'border-line text-ink-soft' : 'border-success/40 text-success'}`}
        >
          {solved ? '↺ Reopen' : '✓ Mark solved'}
        </button>
      </div>

      <ul className="space-y-2">
        {all.map((m, i) => (
          <Bubble key={m.id} m={m} mine={m.author === me} busy={busy}
            onEdit={(text) => call(i === 0 ? `/api/help/${id}` : `/api/help/replies/${m.id}`, 'PATCH', { message: text })}
            onDelete={i === 0 ? undefined : () => call(`/api/help/replies/${m.id}`, 'DELETE')}
            receipt={m === lastMine ? (seen ? 'Seen' : 'Sent') : null} />
        ))}
      </ul>

      {error && <Notice tone="error">{error}</Notice>}

      {solved ? (
        <div className="space-y-2 text-center">
          <p className="text-xs text-ink-soft">Marked solved — reopen to keep talking.</p>
          {canDelete && (confirmDelete ? (
            <div className="flex justify-center gap-2">
              <button type="button" className="btn-danger" disabled={busy} onClick={() => call(`/api/help/${id}`, 'DELETE')}>Delete for everyone</button>
              <button type="button" className="btn-ghost" onClick={() => setConfirmDelete(false)}>Keep</button>
            </div>
          ) : (
            <button type="button" className="btn-ghost text-danger" onClick={() => setConfirmDelete(true)}>🗑 Delete conversation</button>
          ))}
        </div>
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
          <input id={`r-${id}`} name="body" required maxLength={2000} autoComplete="off" enterKeyHint="send" className="input min-w-0 flex-1 rounded-full px-4" placeholder="Message…" />
          <button aria-label="Send" disabled={busy} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-white shadow-sm transition active:scale-90 disabled:opacity-50">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z" /></svg>
          </button>
        </form>
      )}
      {!solved && canDelete && (
        <p className="text-center">
          {confirmDelete ? (
            <span className="inline-flex gap-3 text-xs">
              <button type="button" className="font-medium text-danger" disabled={busy} onClick={() => call(`/api/help/${id}`, 'DELETE')}>Delete this request?</button>
              <button type="button" className="text-ink-soft" onClick={() => setConfirmDelete(false)}>Keep</button>
            </span>
          ) : (
            <button type="button" className="text-xs text-ink-soft underline-offset-2 hover:underline" onClick={() => setConfirmDelete(true)}>Delete request</button>
          )}
        </p>
      )}
    </div>
  )
}

function Bubble({ m, mine, busy, onEdit, onDelete, receipt }: {
  m: Msg; mine: boolean; busy: boolean; onEdit: (text: string) => Promise<boolean>; onDelete?: () => Promise<boolean>; receipt: 'Sent' | 'Seen' | null
}) {
  const [mode, setMode] = useState<'view' | 'menu' | 'edit' | 'confirm'>('view')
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
      {mode === 'edit' ? (
        <form
          className="flex w-full max-w-[88%] items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await onEdit(String(new FormData(e.currentTarget).get('text') ?? ''))) setMode('view')
          }}
        >
          <label htmlFor={`e-${m.id}`} className="sr-only">Edit message</label>
          <input id={`e-${m.id}`} name="text" defaultValue={m.body} required maxLength={2000} autoFocus className="input min-w-0 flex-1 rounded-full px-4" />
          <button disabled={busy} className="text-sm font-semibold text-brand">Save</button>
          <button type="button" className="text-sm text-ink-soft" onClick={() => setMode('view')}>Cancel</button>
        </form>
      ) : (
        <div className={`flex max-w-[88%] items-end gap-1 ${mine ? 'flex-row-reverse' : ''}`}>
          <p className={`min-w-0 whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[15px] leading-snug shadow-sm ${mine ? 'rounded-br-md bg-brand text-white' : 'rounded-bl-md bg-bubble text-ink'}`}>
            {m.body}
          </p>
          {mine && (
            <button
              type="button"
              aria-label="Message options"
              aria-expanded={mode !== 'view'}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-canvas"
              onClick={() => setMode(mode === 'view' ? 'menu' : 'view')}
            >
              ⋯
            </button>
          )}
        </div>
      )}
      {mine && (mode === 'menu' || mode === 'confirm') && (
        <div role="menu" className="mt-1 flex gap-1 rounded-full border border-line bg-surface p-1 shadow-md">
          {mode === 'menu' ? (
            <>
              <button role="menuitem" type="button" className="rounded-full px-3 py-1.5 text-sm font-medium hover:bg-canvas" onClick={() => setMode('edit')}>✏️ Edit</button>
              {onDelete && <button role="menuitem" type="button" className="rounded-full px-3 py-1.5 text-sm font-medium text-danger hover:bg-canvas" onClick={() => setMode('confirm')}>🗑 Delete</button>}
            </>
          ) : (
            <>
              <button role="menuitem" type="button" disabled={busy} className="rounded-full bg-danger px-3 py-1.5 text-sm font-medium text-white" onClick={async () => { if (onDelete && !(await onDelete())) setMode('view') }}>Delete for everyone</button>
              <button role="menuitem" type="button" className="rounded-full px-3 py-1.5 text-sm" onClick={() => setMode('view')}>Keep</button>
            </>
          )}
        </div>
      )}
      <span className="mt-0.5 px-1 text-[11px] text-ink-soft">
        {m.at}{m.edited && ' · edited'}
        {receipt && <span className={receipt === 'Seen' ? 'font-medium text-brand' : ''}> · {receipt === 'Seen' ? '✓✓ Seen' : '✓ Sent'}</span>}
      </span>
    </li>
  )
}
