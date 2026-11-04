'use client'
// One Lincoln prospect as a single row; the chevron (or the name) opens the
// details underneath (conversation, DM box, profile notes).  Tags: LEADS UX-RESPONSIVE UX-A11Y
import { useId, useState } from 'react'
import { IconChevronDown } from '@/components/ui/icons'

export function LeadRow({ name, cells, actions, children, hint }: {
  name: React.ReactNode; cells: React.ReactNode; actions: React.ReactNode; children: React.ReactNode; hint?: string
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <li className="border-b border-line last:border-b-0">
      <div className="flex flex-col gap-2 px-3 py-2.5 md:flex-row md:items-center md:gap-3">
        <button type="button" className="flex min-w-0 items-start gap-2 text-left md:w-64 md:shrink-0" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <IconChevronDown className={`mt-0.5 size-4 shrink-0 text-ink-soft transition-transform ${open ? 'rotate-180' : ''}`} />
          <span className="min-w-0">{name}</span>
        </button>
        <div className="min-w-0 flex-1 pl-6 md:pl-0">{cells}</div>
        <div className="flex flex-wrap items-center gap-1.5 pl-6 md:justify-end md:pl-0">
          {hint && !open && <button type="button" className="text-xs font-medium text-brand" onClick={() => setOpen(true)}>{hint}</button>}
          {actions}
        </div>
      </div>
      {open && <div id={id} className="space-y-3 border-t border-line bg-canvas/40 px-3 py-3 md:pl-9">{children}</div>}
    </li>
  )
}
