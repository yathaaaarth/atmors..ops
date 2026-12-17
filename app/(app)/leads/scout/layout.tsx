// Scout: finds people asking for help on Reddit and X (LinkedIn later). A
// laptop runs the searches through Agent Reach; OPS shows the posts, Gemini
// scores them, and people reach out by hand.  Tags: LEADS
import { requireContext } from '@/lib/auth/context'
import { loadScoutKey, loadScoutState } from '@/lib/scout/load'
import { scoutHealth } from '@/lib/scout/types'
import { formatDateTime } from '@/lib/dates'
import { createClient } from '@/lib/supabase/server'
import { Pill } from '../ui'
import { ScoutTabs } from './tabs'
import { ScoutRunNow } from './run-now'
import { ScoutSetup } from './setup'

export default async function ScoutLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const isAdmin = ctx.role === 'admin'
  const supabase = await createClient()
  const newCount = (p: 'reddit' | 'x') => supabase.from('scout_leads').select('id', { count: 'exact', head: true })
    .eq('organization_id', org).eq('platform', p).eq('status', 'new').or('fit.gte.70,fit.is.null').then((r) => r.count ?? 0)
  const [state, key, reddit, x] = await Promise.all([loadScoutState(org), isAdmin ? loadScoutKey(org) : null, newCount('reddit'), newCount('x')])
  const tz = ctx.organization.timezone
  const h = scoutHealth(state?.last_run_at ?? null, Date.now())
  const cls = h.tone === 'success' ? 'border-line bg-surface' : h.tone === 'warn' ? 'tone-warn' : 'tone-danger'
  const src = (v?: string) => v === 'ok' ? { tone: 'success', label: 'working' } : v === 'error' ? { tone: 'danger', label: 'failing' } : null
  const rd = src(state?.runner.reddit)
  const xs = src(state?.runner.x)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div role="status" className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-3 py-2 text-sm ${cls}`}>
          <span className="font-medium">{h.label}</span>
          {rd && <Pill tone={rd.tone}>Reddit {rd.label}</Pill>}
          {xs && <Pill tone={xs.tone}>X {xs.label}</Pill>}
          {state?.runner.version && <span className="text-xs text-ink-soft">Agent Reach {state.runner.version}</span>}
          {!state && <span className="text-ink-soft">Set up the laptop below to start finding posts.</span>}
          {state && h.tone !== 'success' && <span className="text-ink-soft">The laptop is probably asleep or off. It catches up when it&apos;s back.</span>}
          {state?.last_error && <span className="basis-full text-ink-soft">{state.last_error}</span>}
        </div>
        {state && <ScoutRunNow lastRunAt={state.last_run_at} />}
      </div>
      <ScoutSetup isAdmin={isAdmin} open={!state}
        active={key ? { hint: key.key_hint, created: formatDateTime(key.created_at, tz), lastUsed: key.last_used_at ? formatDateTime(key.last_used_at, tz) : null } : null} />
      <ScoutTabs counts={{ reddit, x }} />
      <div>{children}</div>
    </div>
  )
}
