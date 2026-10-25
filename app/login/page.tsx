// Login (passwordless magic link). Sign-ups are disabled: only invited users
// can sign in.  Tags: FR-001 SEC-AUTHN (PRD §8 Login / invitation)
import type { Metadata } from 'next'
import { LoginForm } from './login-form'
import { safeNextPath } from '@/lib/validation/schemas'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
      <img src="/brand/logo.png" alt="Atmors" width={640} height={607} className="mb-6 h-auto w-24 dark:invert" />
      <h1 className="h1 mb-1">Ops Tracker</h1>
      <p className="muted mb-6">Sign in with your work email and password, or get a one-time link by email.</p>
      <LoginForm next={safeNextPath(sp.next)} linkError={sp.error === 'link'} />
    </main>
  )
}
