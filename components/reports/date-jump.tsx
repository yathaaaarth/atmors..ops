// Calendar picker that jumps straight to any day's report (instead of tapping
// "Prev" repeatedly). Native date input = the phone's own calendar.
// Tags: FR-011 UX-RESPONSIVE
'use client'
import { useRouter } from 'next/navigation'

export function ReportDateJump({ value, max }: { value?: string; max: string }) {
  const router = useRouter()
  return (
    <label className="inline-flex items-center gap-2">
      <span aria-hidden="true">📅</span>
      <span className="sr-only">Go to report for date</span>
      <input
        type="date"
        className="input w-auto"
        defaultValue={value}
        max={max}
        onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) router.push(`/reports/${e.target.value}`) }}
      />
    </label>
  )
}
