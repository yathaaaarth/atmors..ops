// <details> that is a tap-to-expand panel on phones and always open from md up
// (e.g. list filters that would otherwise push results below the fold).
// Tags: UX-RESPONSIVE
'use client'
import { useEffect, useRef } from 'react'

export function PhoneCollapsible({ summary, defaultOpen, className = '', children }: { summary: React.ReactNode; defaultOpen?: boolean; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 48rem)')
    const sync = () => { if (mq.matches && ref.current) ref.current.open = true }
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  return (
    <details ref={ref} open={defaultOpen} className={`group ${className}`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-medium md:hidden [&::-webkit-details-marker]:hidden">
        {summary}
        <span aria-hidden="true" className="text-ink-soft transition group-open:rotate-180">▾</span>
      </summary>
      {children}
    </details>
  )
}
