// Sign up: a new company's founder starts here. A confirmation email opens
// "Create your company"; AI features switch on once Atmors approves it.
// Tags: FR-001
import type { Metadata } from 'next'
import Link from 'next/link'
import { SignupForm } from './signup-form'
import { AuthShell } from '@/components/layout/auth-shell'

export const metadata: Metadata = { title: 'Create your company' }

export default function SignupPage() {
  return (
    <AuthShell title="Create your company" intro="We'll email you a link to finish setting up. It takes about two minutes.">
      <SignupForm />
      <p className="muted mt-8 border-t border-line pt-5">Already on a team? <Link className="link" href="/login">Sign in</Link></p>
    </AuthShell>
  )
}
