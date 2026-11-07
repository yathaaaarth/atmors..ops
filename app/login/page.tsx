// Login: members and invited people sign in here; new companies use /signup.  Tags: FR-001 SEC-AUTHN (PRD §8 Login / invitation)
import type { Metadata } from 'next'
import Link from 'next/link'
import { LoginForm } from './login-form'
import { safeNextPath } from '@/lib/validation/schemas'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
      <img src="/brand/logo.png" alt="Atmors" width={640} height={607} className="mb-6 h-auto w-24 dark:invert" />
      <h1 className="h1 mb-1">Atmors Operations</h1>
      <p className="muted mb-6">Sign in with your work email and password, or get a one-time link by email.</p>
      <LoginForm next={safeNextPath(sp.next)} linkError={sp.error === 'link'} />
      <p className="muted mt-6 text-sm">New to Atmors Operations? <Link className="link" href="/signup">Create your company</Link></p>
    </main>
  )
}
