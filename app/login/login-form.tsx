'use client'
// Sign in with email + password (no email needed), or request a one-time link.
// Tags: FR-001 SEC-AUTHN
//  * Sign-ups are disabled; links are sent by /api/auth/link only to members and
//    invited people. Others are told plainly that they're not on the team
//    (product decision — rate-limited server-side).
//  * Passwords are verified and stored (bcrypt) by Supabase Auth, never by this app;
//    Supabase rate-limits sign-in attempts per IP.
import { useState } from 'react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { Notice } from '@/components/ui/states'

type Mode = 'password' | 'link'
type LinkReply = { status: 'sent' | 'member' | 'invited' | 'not_invited' | 'invite_expired' | 'deactivated' | 'rate_limited' | 'error'; title?: string; message?: string }

async function askServer(email: string, extra: Record<string, unknown>): Promise<LinkReply> {
  try {
    const res = await fetch('/api/auth/link', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, ...extra }),
    })
    return (await res.json()) as LinkReply
  } catch {
    return { status: 'error', message: 'Network error — check your connection and try again.' }
  }
}

export function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const [mode, setMode] = useState<Mode>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(linkError ? 'That sign-in link is invalid or expired. Request a new one or use your password.' : null)
  const [denied, setDenied] = useState<{ title: string; message: string } | null>(null)

  async function signInWithPassword(e: React.FormEvent) {
    e.preventDefault()
    setState('busy')
    setError(null)
    const { error } = await getBrowserClient().auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    if (error) {
      setState('idle')
      setPassword('')
      if (error.status === 429) return setError('Too many attempts. Wait a few minutes and try again.')
      // Say plainly when the address isn't on the team, instead of a vague error.
      const check = await askServer(email.trim().toLowerCase(), { check_only: true })
      if (check.status === 'not_invited' || check.status === 'invite_expired' || check.status === 'deactivated') return setDenied({ title: check.title ?? 'Not part of the team', message: check.message ?? '' })
      setError('Email or password is incorrect. No password yet? Use “Email me a sign-in link”.')
      return
    }
    window.location.assign(next)
  }

  async function sendLink(e: React.FormEvent) {
    e.preventDefault()
    setState('busy')
    setError(null)
    setDenied(null)
    const r = await askServer(email.trim().toLowerCase(), { next })
    if (r.status === 'sent') return setState('sent')
    setState('idle')
    if (r.status === 'not_invited' || r.status === 'invite_expired' || r.status === 'deactivated') return setDenied({ title: r.title ?? 'Not part of the team', message: r.message ?? '' })
    setError(r.message ?? 'We couldn’t send the link right now. Try again in a minute.')
  }

  if (state === 'sent') {
    return (
      <div className="space-y-3">
        <Notice tone="success">
          A sign-in link is on its way to <strong>{email}</strong>. Check your inbox (and spam). It works once and expires shortly.
        </Notice>
        <button type="button" className="btn-ghost w-full" onClick={() => setState('idle')}>Use a different email</button>
        <p className="hint">Tip: after signing in, set a password under <strong>Settings</strong> so you won’t need email links next time.</p>
      </div>
    )
  }

  const emailField = (
    <div>
      <label htmlFor="email" className="label">Work email</label>
      <input id="email" type="email" required autoComplete="username" maxLength={320} className="input" value={email} onChange={(e) => { setEmail(e.target.value); setDenied(null) }} />
    </div>
  )

  return (
    <div className="card space-y-4">
      {error && <Notice tone="error">{error}</Notice>}
      {denied && (
        <div role="alert" className="tone-warn rounded-lg border px-3 py-2.5 text-sm">
          <p className="font-semibold">{denied.title}</p>
          <p className="mt-0.5">{denied.message}</p>
        </div>
      )}
      {mode === 'password' ? (
        <form onSubmit={signInWithPassword} className="space-y-4">
          {emailField}
          <div>
            <label htmlFor="password" className="label">Password</label>
            <input id="password" type="password" required autoComplete="current-password" maxLength={72} className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button className="btn-primary w-full" disabled={state === 'busy'} aria-busy={state === 'busy'}>
            {state === 'busy' ? 'Signing in…' : 'Sign in'}
          </button>
          <button type="button" className="btn-ghost w-full" onClick={() => { setMode('link'); setError(null) }}>
            Email me a sign-in link instead
          </button>
        </form>
      ) : (
        <form onSubmit={sendLink} className="space-y-4">
          {emailField}
          <button className="btn-primary w-full" disabled={state === 'busy'} aria-busy={state === 'busy'}>
            {state === 'busy' ? 'Sending…' : 'Send sign-in link'}
          </button>
          <p className="hint">Use this the first time, or if you forgot your password — then set a new one in Settings.</p>
          <button type="button" className="btn-ghost w-full" onClick={() => { setMode('password'); setError(null) }}>
            Sign in with password instead
          </button>
        </form>
      )}
      <p className="hint">Access is by invitation only. Ask your admin if you need an account.</p>
    </div>
  )
}
