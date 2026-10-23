'use client'
// Sign in with email + password (no email needed), or request a one-time link.
// Tags: FR-001 SEC-AUTHN
//  * Sign-ups are disabled and shouldCreateUser:false, so unknown emails can't self-register.
//  * Both paths give the same response for unknown emails (no account enumeration).
//  * Passwords are verified and stored (bcrypt) by Supabase Auth, never by this app;
//    Supabase rate-limits sign-in attempts per IP.
import { useState } from 'react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { Notice } from '@/components/ui/states'

type Mode = 'password' | 'link'

export function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const [mode, setMode] = useState<Mode>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(linkError ? 'That sign-in link is invalid or expired. Request a new one or use your password.' : null)

  async function signInWithPassword(e: React.FormEvent) {
    e.preventDefault()
    setState('busy')
    setError(null)
    const { error } = await getBrowserClient().auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    if (error) {
      setState('idle')
      setPassword('')
      setError(error.status === 429
        ? 'Too many attempts. Wait a few minutes and try again.'
        : 'Email or password is incorrect. No password yet? Use “Email me a sign-in link”.')
      return
    }
    window.location.assign(next)
  }

  async function sendLink(e: React.FormEvent) {
    e.preventDefault()
    setState('busy')
    setError(null)
    const redirect = new URL('/auth/callback', window.location.origin)
    redirect.searchParams.set('next', next)
    const { error } = await getBrowserClient().auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: false, emailRedirectTo: redirect.toString() },
    })
    // Only surface rate-limit/network problems; "user not found" looks like success.
    if (error && error.status !== 400 && error.status !== 422) {
      setState('idle')
      setError('We couldn’t send the link right now. Wait a minute and try again.')
      return
    }
    setState('sent')
  }

  if (state === 'sent') {
    return (
      <div className="space-y-3">
        <Notice tone="success">
          If <strong>{email}</strong> has access, a sign-in link is on its way (check spam too). It works once and expires shortly.
        </Notice>
        <p className="hint">Tip: after signing in, set a password under <strong>Settings</strong> so you won’t need email links next time.</p>
      </div>
    )
  }

  const emailField = (
    <div>
      <label htmlFor="email" className="label">Work email</label>
      <input id="email" type="email" required autoComplete="username" maxLength={320} className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
    </div>
  )

  return (
    <div className="card space-y-4">
      {error && <Notice tone="error">{error}</Notice>}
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
