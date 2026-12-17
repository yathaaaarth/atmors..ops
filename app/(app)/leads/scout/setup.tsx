'use client'
// Scout → Laptop setup (admins): the laptop key (shown once) and the steps to
// install Agent Reach and start the script. The key only lives in this
// component's state until the page is left.  Tags: LEADS SEC-SECRETS UX-CONFIRM
import { useState } from 'react'
import { api } from '@/lib/client/api'
import { toast } from '@/lib/client/toast'
import { ActionDialog } from '@/components/ui/action-dialog'
import { useRefresh } from '@/lib/client/use-refresh'

export function ScoutSetup({ isAdmin, active, open }: { isAdmin: boolean; active: { hint: string; created: string; lastUsed: string | null } | null; open: boolean }) {
  const [key, setKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [, refresh] = useRefresh()
  const [copied, setCopied] = useState(false)

  async function create() {
    setBusy(true)
    const res = await api<{ key: string }>('/api/leads/scout/key', 'POST')
    setBusy(false)
    if (!res.ok) return toast(res.message, 'error')
    setKey(res.data.key)
    setCopied(false)
    refresh()
  }

  return (
    <details className="card" open={open || key !== null}>
      <summary className="cursor-pointer font-semibold">Laptop setup</summary>
      <div className="mt-3 space-y-4 text-sm">
        <p className="text-ink-soft">
          Scout reads Reddit and X from a laptop, through <a className="link" href="https://github.com/Panniantong/Agent-Reach" target="_blank" rel="noopener noreferrer">Agent Reach</a>,
          logged in with <strong className="text-ink">spare accounts</strong>, never your main ones. OPS itself never logs in to Reddit or X, and nothing is ever posted or sent from there.
        </p>
        {isAdmin && (
          <div className="space-y-3">
            {key ? (
              <div className="rounded-lg border border-warn-line bg-warn-soft p-3">
                <p className="font-medium text-warn">Copy this key now. It won&apos;t be shown again.</p>
                <div className="mt-2 flex gap-2">
                  <input readOnly value={key} aria-label="Scout key" className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                  <button type="button" className="btn-secondary shrink-0" onClick={async () => {
                    try { await navigator.clipboard.writeText(key); setCopied(true) } catch { toast('Copy failed: select the key and copy it by hand.', 'error') }
                  }}>{copied ? 'Copied' : 'Copy'}</button>
                </div>
                <p className="muted mt-2">Put it in <code>.env.local</code> on the laptop as <code>SCOUT_KEY=…</code>, then restart <code>npm run scout</code>.</p>
              </div>
            ) : active ? (
              <p>Active key ending <code className="font-mono">…{active.hint}</code>, created {active.created}{active.lastUsed ? `, last used ${active.lastUsed}` : ', not used yet'}.</p>
            ) : (
              <p className="text-ink-soft">No laptop key yet.</p>
            )}
            <div className="flex flex-wrap gap-2">
              {active ? (
                <ActionDialog trigger="Replace key" title="Replace the Scout key?" description="The current key stops working at once. Update .env.local on the laptop with the new one."
                  confirmLabel="Replace key" onConfirm={async () => { await create(); return null }} />
              ) : (
                <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create laptop key'}</button>
              )}
              {active && (
                <ActionDialog trigger="Revoke" triggerClass="btn-ghost btn-sm text-danger" title="Revoke the Scout key?"
                  description="Scout stops finding new posts until you create a new key. Posts already here stay."
                  confirmLabel="Revoke key" confirmClass="btn-danger"
                  onConfirm={async () => {
                    const res = await api('/api/leads/scout/key', 'DELETE')
                    if (!res.ok) return res.message
                    setKey(null)
                    toast('Scout key revoked')
                    refresh()
                    return null
                  }} />
              )}
            </div>
          </div>
        )}
        <ol className="list-decimal space-y-1.5 pl-5 text-ink-soft">
          <li>Install Agent Reach (it needs Python, Node and Chrome): <code>uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip</code>, then <code>agent-reach setup</code>. Don&apos;t install the <code>agent-reach</code> package from PyPI: it&apos;s a different project.</li>
          <li>Turn on the sources: <code>agent-reach add reddit</code> and <code>agent-reach add twitter</code>.</li>
          <li>Log in with the spare accounts: <code>agent-reach login reddit</code> and <code>agent-reach login twitter</code>. Check with <code>agent-reach doctor --text</code>.</li>
          <li>In this repo&apos;s <code>.env.local</code> on the laptop, set <code>NEXT_PUBLIC_SUPABASE_URL</code>, <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> and <code>SCOUT_KEY</code>.</li>
          <li>Start it: <code>npm run scout</code>. It runs every hour and when someone presses Run now; leave it running. <code>npm run scout -- --dry-run</code> tests the searches without sending anything.</li>
        </ol>
        <p className="muted">Full guide: <code>docs/SCOUT.md</code>.</p>
      </div>
    </details>
  )
}
