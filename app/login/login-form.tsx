'use client'
// Tags: FR-001 SEC-AUTHN — shouldCreateUser:false means unknown emails can't
// self-register. The response is identical either way (no account enumeration).
import { useState } from 'react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { Notice } from '@/components/ui/states'

export function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState('sending')
    const redirect = new URL('/auth/callback', window.location.origin)
    redirect.searchParams.set('next', next)
    const { error } = await getBrowserClient().auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: false, emailRedirectTo: redirect.toString() },
    })
    // Only surface rate-limit/network problems; "user not found" looks like success.
    setState(error && error.status !== 400 && error.status !== 422 ? 'error' : 'sent')
  }

  if (state === 'sent') {
    return <Notice tone="success">If <strong>{email}</strong> has access, a sign-in link is on its way. It expires shortly and works once.</Notice>
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4">
      {linkError && <Notice tone="error">That sign-in link is invalid or expired. Request a new one.</Notice>}
      {state === 'error' && <Notice tone="error">We couldn&apos;t send the link right now. Wait a minute and try again.</Notice>}
      <div>
        <label htmlFor="email" className="label">Work email</label>
        <input id="email" type="email" required autoComplete="email" maxLength={320} className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <button className="btn-primary w-full" disabled={state === 'sending'} aria-busy={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send sign-in link'}
      </button>
      <p className="hint">Access is by invitation only. Ask your admin if you need an account.</p>
    </form>
  )
}
