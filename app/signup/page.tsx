// Sign up: a new company's founder starts here. A confirmation email opens
// "Create your company"; AI features switch on once Atmors approves it.
// Tags: FR-001
import type { Metadata } from 'next'
import Link from 'next/link'
import { SignupForm } from './signup-form'

export const metadata: Metadata = { title: 'Create your company' }

export default function SignupPage() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
      <img src="/brand/logo.png" alt="Atmors" width={640} height={607} className="mb-6 h-auto w-24 dark:invert" />
      <h1 className="h1 mb-1">Start with Atmors Operations</h1>
      <p className="muted mb-6">Tasks, daily reports, approvals, meetings and LinkedIn outreach for your agency, in one place.</p>
      <SignupForm />
      <p className="muted mt-6 text-sm">Already on a team? <Link className="link" href="/login">Sign in</Link></p>
    </main>
  )
}
