// Report history + quick links.  Tags: FR-011
import Link from 'next/link'
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { addDays, dateInZone, formatDate, formatDateTime } from '@/lib/dates'
import { summarize } from '@/lib/reports/metrics'
import type { DailyReport } from '@/lib/types'
import { EmptyState, PageHeader } from '@/components/ui/states'

export const metadata: Metadata = { title: 'Reports' }

export default async function ReportsPage() {
  const ctx = await requireContext(['admin', 'reviewer'])
  const supabase = await createClient()
  const today = dateInZone(ctx.organization.timezone)
  const { data } = await supabase
    .from('daily_reports')
    .select('*')
    .eq('organization_id', ctx.organization.id)
    .order('report_date', { ascending: false })
    .limit(60)
    .returns<DailyReport[]>()

  return (
    <>
      <PageHeader title="Daily reports" description="Closing a day freezes a snapshot that later changes cannot rewrite.">
        <Link href={`/reports/${today}`} className="btn-primary">Today</Link>
        <Link href={`/reports/${addDays(today, -1)}`} className="btn-secondary">Yesterday</Link>
      </PageHeader>
      {!data?.length ? (
        <EmptyState title="No reports yet." action={{ href: `/reports/${today}`, label: "Open today's report" }} />
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th scope="col">Date</th><th scope="col">Status</th><th scope="col">Approved</th><th scope="col">Overdue</th><th scope="col">Closed</th></tr></thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id}>
                  <td><Link className="link" href={`/reports/${r.report_date}`}>{formatDate(r.report_date)}</Link></td>
                  <td>{r.status === 'closed' ? `✓ Closed (v${r.version})` : r.version > 0 ? `↺ Reopened (v${r.version} kept)` : 'Open'}</td>
                  <td className="tabular-nums">{r.status === 'closed' ? summarize(r.metrics).approvalCompletion.label : '—'}</td>
                  <td className="tabular-nums">{r.status === 'closed' ? r.metrics.overdue : '—'}</td>
                  <td>{formatDateTime(r.closed_at, r.timezone)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
