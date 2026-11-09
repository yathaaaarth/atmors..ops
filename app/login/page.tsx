// Login: members and invited people sign in here; new companies use /signup.  Tags: FR-001 SEC-AUTHN (PRD §8 Login / invitation)
import type { Metadata } from 'next'
import Link from 'next/link'
import { LoginForm } from './login-form'
import { safeNextPath } from '@/lib/validation/schemas'
import { AuthShell } from '@/components/layout/auth-shell'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams
  return (
    <AuthShell title="Sign in" intro="Use your work email and password, or get a one-time link by email.">
      <LoginForm next={safeNextPath(sp.next)} linkError={sp.error === 'link'} />
      <p className="muted mt-8 border-t border-line pt-5">New to Atmors Operations? <Link className="link" href="/signup">Create your company</Link></p>
    </AuthShell>
  )
}
