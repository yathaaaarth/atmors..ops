#!/usr/bin/env node
// scout: finds people asking for help on Reddit and X and sends their posts to
// OPS → Leads → Scout. Runs on a laptop next to Agent Reach
// (https://github.com/Panniantong/Agent-Reach), which does the reading with
// the laptop's own logged-in (spare) accounts. Nothing on the laptop is
// exposed, and nothing is posted, liked or sent anywhere.
//
//   1. pull the searches set up in OPS
//   2. run each one through Agent Reach, slowly (a pause between searches)
//   3. push the posts it found; OPS keeps new ones and Gemini scores them there
//
// Between runs it checks OPS every 30 s for a "Run now" press.
//
// Usage:  npm run scout              (loop, every SCOUT_INTERVAL minutes, default 60)
//         npm run scout -- --once    (one run, then exit)
//         npm run scout -- --dry-run (run the searches and print counts; pushes nothing)
//
// Rules: never logs post text, names or the scout key.  Tags: LEADS SEC-SECRETS
import { execFile } from 'node:child_process'
import { commandFor, parseEnvelope, normalize } from './scout-lib.mjs'

const args = new Set(process.argv.slice(2))
const ONCE = args.has('--once') || args.has('--dry-run')
const DRY = args.has('--dry-run')

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '')
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
const SCOUT_KEY = process.env.SCOUT_KEY || ''
const BIN = process.env.AGENT_REACH_BIN || 'agent-reach'
const INTERVAL_MIN = Math.max(15, Number(process.env.SCOUT_INTERVAL) || 60)
const LIMIT = Math.max(1, Math.min(50, Number(process.env.SCOUT_LIMIT) || 20))
const PAUSE_S = Math.max(2, Number(process.env.SCOUT_PAUSE) || 8) // between searches: go easy on the accounts
const TIMEOUT_S = Math.max(30, Number(process.env.SCOUT_TIMEOUT) || 150)
const POLL_S = 30

const log = (msg) => console.log(`[scout ${new Date().toLocaleTimeString()}] ${msg}`)
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
class Fatal extends Error {}

function checkConfig() {
  const problems = []
  if (!/^https:\/\/[^\s/]+/.test(SUPABASE_URL) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(SUPABASE_URL)) problems.push('NEXT_PUBLIC_SUPABASE_URL must be the https:// project URL')
  if (!ANON_KEY) problems.push('NEXT_PUBLIC_SUPABASE_ANON_KEY is missing')
  if (!/^ssk_[0-9a-f]{64}$/.test(SCOUT_KEY)) problems.push('SCOUT_KEY is missing or malformed (create one in OPS → Leads → Scout → Laptop setup)')
  if (problems.length) throw new Fatal(problems.join('\n  - '))
}

async function rpc(name, body) {
  const headers = { apikey: ANON_KEY, 'Content-Type': 'application/json', Accept: 'application/json' }
  if (!ANON_KEY.startsWith('sb_')) headers.Authorization = `Bearer ${ANON_KEY}`
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* below */ }
  if (!res.ok) {
    const code = json?.code ?? res.status
    if (code === 'OT401') throw new Fatal('OPS refused the scout key (revoked or wrong). Create a new one in OPS → Leads → Scout.')
    throw new Error(`${name} failed (${code}${json?.message ? `: ${String(json.message).slice(0, 160)}` : ''})`)
  }
  return json
}

/** Run Agent Reach once; resolves with its stdout (never rejects). */
function agentReach(argv) {
  return new Promise((resolve) => {
    execFile(BIN, argv, { timeout: TIMEOUT_S * 1000, maxBuffer: 20 * 1024 * 1024, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } },
      (err, stdout) => {
        if (err && err.code === 'ENOENT') return resolve({ missing: true, stdout: '' })
        if (err && err.killed) return resolve({ stdout: '', timedOut: true })
        resolve({ stdout: String(stdout ?? '') }) // exit 1 still prints a JSON error envelope
      })
  })
}

async function runnerInfo() {
  const v = await agentReach(['version'])
  if (v.missing) throw new Fatal(`Agent Reach isn't installed (or isn't on PATH as "${BIN}"). See docs/SCOUT.md.`)
  let version = ''
  try { const j = JSON.parse(v.stdout); version = String(j.result?.version ?? j.version ?? '').slice(0, 30) } catch { version = v.stdout.trim().slice(0, 30) }
  return { version }
}

async function runOnce() {
  const { searches } = await rpc('scout_pull', { p_key: SCOUT_KEY })
  const runner = await runnerInfo()
  if (!searches.length) {
    log('No searches set up yet. Add some in OPS → Leads → Scout.')
    if (!DRY) await rpc('scout_push', { p_key: SCOUT_KEY, p_payload: { runner, results: [] } })
    return
  }
  log(`Running ${searches.length} search${searches.length === 1 ? '' : 'es'} (Agent Reach ${runner.version || '?'})`)
  const results = []
  const health = {}
  for (const [i, s] of searches.entries()) {
    if (i > 0) await sleep(PAUSE_S * 1000)
    const r = await agentReach(commandFor(s, LIMIT))
    let out
    if (r.timedOut) out = { ok: false, items: [], error: `Agent Reach took longer than ${TIMEOUT_S} s` }
    else out = parseEnvelope(r.stdout)
    const items = out.items.map((it) => normalize(it, s.platform)).filter(Boolean)
    health[s.platform] = out.ok ? (health[s.platform] ?? 'ok') : 'error'
    results.push({ search_id: s.id, ok: out.ok, error: out.error, items })
    log(`  ${s.platform === 'x' ? 'X' : 'Reddit'} ${s.kind === 'subreddit' ? 'r/…' : 'search'} #${i + 1}: ${out.ok ? `${items.length} post${items.length === 1 ? '' : 's'}` : `failed (${out.error})`}`)
  }
  const failed = results.filter((r) => !r.ok).length
  const payload = { runner: { ...runner, ...health, error: failed === results.length ? 'Every search failed. Run `agent-reach doctor` on the laptop.' : '' }, results }
  if (DRY) { log(`Dry run: ${results.reduce((n, r) => n + r.items.length, 0)} posts found; nothing sent.`); return }
  const pushed = await rpc('scout_push', { p_key: SCOUT_KEY, p_payload: payload })
  log(`Sent to OPS: ${pushed?.new ?? 0} new post${pushed?.new === 1 ? '' : 's'}.`)
}

async function main() {
  try { checkConfig() } catch (e) { console.error(`[scout] Can't start:\n  - ${e.message}`); process.exit(1) }
  let next = 0
  for (;;) {
    let due = Date.now() >= next
    if (!due) {
      try { due = (await rpc('scout_poll', { p_key: SCOUT_KEY }))?.run_requested === true; if (due) log('Run requested from OPS') } catch (e) {
        if (e instanceof Fatal) { console.error(`[scout] ${e.message}`); process.exit(1) }
      }
    }
    if (due) {
      try { await runOnce() } catch (e) {
        if (e instanceof Fatal) { console.error(`[scout] ${e.message}`); process.exit(1) }
        log(`Run failed: ${e.message}`)
        if (ONCE) process.exit(1)
      }
      if (ONCE) return
      next = Date.now() + INTERVAL_MIN * 60_000
      log(`Next run in ${INTERVAL_MIN} min (or when someone presses Run now).`)
    }
    await sleep(POLL_S * 1000)
  }
}

main()
