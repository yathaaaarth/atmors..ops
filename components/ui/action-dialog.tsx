// Accessible confirmation dialog for consequential actions (cancel, reopen,
// close day...) built on native <dialog> (focus trap + Esc for free).
// Tags: UX-CONFIRM (PRD §8 "Confirm destructive or consequential actions")
'use client'
import { useId, useRef, useState } from 'react'

type Field = { name: string; label: string; type?: 'textarea' | 'url' | 'date' | 'select'; required?: boolean; options?: { value: string; label: string }[]; placeholder?: string; defaultValue?: string }

export function ActionDialog({
  trigger,
  triggerClass = 'btn-secondary',
  title,
  description,
  confirmLabel,
  confirmClass = 'btn-primary',
  fields = [],
  onConfirm,
}: {
  trigger: string
  triggerClass?: string
  title: string
  description?: string
  confirmLabel: string
  confirmClass?: string
  fields?: Field[]
  onConfirm: (values: Record<string, string>) => Promise<string | null>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    const values = Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>
    const err = await onConfirm(values)
    setBusy(false)
    if (err) setError(err)
    else ref.current?.close()
  }

  return (
    <>
      <button type="button" className={triggerClass} onClick={() => { setError(null); ref.current?.showModal() }}>
        {trigger}
      </button>
      <dialog ref={ref} aria-labelledby={`${id}-t`} className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-line p-0 backdrop:bg-black/40">
        <form onSubmit={submit} className="space-y-4 p-5">
          <h2 id={`${id}-t`} className="h2">{title}</h2>
          {description && <p className="muted">{description}</p>}
          {fields.map((f) => (
            <div key={f.name}>
              <label htmlFor={`${id}-${f.name}`} className="label">
                {f.label}{f.required && <span className="text-danger"> *</span>}
              </label>
              {f.type === 'textarea' ? (
                <textarea id={`${id}-${f.name}`} name={f.name} required={f.required} rows={4} maxLength={5000} className="input" placeholder={f.placeholder} defaultValue={f.defaultValue} />
              ) : f.type === 'select' ? (
                <select id={`${id}-${f.name}`} name={f.name} required={f.required} className="input" defaultValue={f.defaultValue}>
                  {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <input id={`${id}-${f.name}`} name={f.name} type={f.type ?? 'text'} required={f.required} className="input" placeholder={f.placeholder} defaultValue={f.defaultValue} maxLength={2000} />
              )}
            </div>
          ))}
          {error && <p role="alert" className="field-error text-sm">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => ref.current?.close()}>Cancel</button>
            <button type="submit" className={confirmClass} disabled={busy} aria-busy={busy}>
              {busy ? 'Working…' : confirmLabel}
            </button>
          </div>
        </form>
      </dialog>
    </>
  )
}
