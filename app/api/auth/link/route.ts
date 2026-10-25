// POST /api/auth/link — public. Checks the email against the team (members and
// pending invitations) and, if allowed, sends the sign-in link from the server
// (next to the database, so the page answers quickly). Unknown, expired or
// removed addresses get a specific message instead of a link.
// This intentionally reveals whether an address is on the team (product
// decision); it is rate-limited per IP and per email to blunt probing.
// Tags: FR-001 SEC-ABUSE SEC-CSRF
import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { publicEnv } from '@/lib/env'
import { isSameOrigin } from '@/lib/api/origin'
import { rateLimit } from '@/lib/api/rate-limit'
import { serverEnv } from '@/lib/server-env'
import { safeNextPath } from '@/lib/validation/schemas'
import { ACCESS_MESSAGE, ACCESS_TITLE, decideAccess } from '@/lib/auth/access'

export const dynamic = 'force-dynamic'

const body = z.object({
  email: z.email().max(320).transform((e) => e.trim().toLowerCase()),
  next: z.string().max(500).optional(),
  check_only: z.boolean().optional(),
})

const reply = (data: Record<string, unknown>, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: NextRequest) {
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  if (!isSameOrigin(req.headers.get('origin'), req.headers.get('sec-fetch-site'), serverEnv().APP_URL, host)) {
    return reply({ status: 'error', message: 'Cross-site request rejected.' }, 403)
  }
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return reply({ status: 'error', message: 'Enter a valid email address.' }, 422)
  const { email, next, check_only } = parsed.data

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim() || 'unknown'
  if (!rateLimit(`auth-link:ip:${ip}`, 10) || !rateLimit(`auth-link:email:${email}`, 5)) {
    return reply({ status: 'rate_limited', message: 'Too many attempts. Wait a minute and try again.' }, 429)
  }
  if (!serverEnv().SUPABASE_SERVICE_ROLE_KEY) return reply({ status: 'error', message: 'Sign-in links are not available right now.' }, 503)

  const admin = createAdminClient()
  const { data: profile } = await admin.from('profiles').select('user_id,is_active').eq('email', email).maybeSingle<{ user_id: string; is_active: boolean }>()
  const [{ data: memberships }, { data: invitations }] = await Promise.all([
    profile
      ? admin.from('memberships').select('status').eq('user_id', profile.user_id).returns<{ status: 'active' | 'deactivated' }[]>()
      : Promise.resolve({ data: [] as { status: 'active' | 'deactivated' }[] }),
    admin.from('invitations').select('expires_at,accepted_at,revoked_at').eq('email', email)
      .returns<{ expires_at: string; accepted_at: string | null; revoked_at: string | null }[]>(),
  ])
  const access = decideAccess({ profile, memberships: memberships ?? [], invitations: invitations ?? [] })
  if (access !== 'member' && access !== 'invited') return reply({ status: access, title: ACCESS_TITLE[access], message: ACCESS_MESSAGE[access] })
  if (check_only) return reply({ status: access })

  const origin = new URL(req.url).origin
  const callback = new URL('/auth/callback', origin)
  callback.searchParams.set('next', access === 'invited' && !profile ? '/onboarding' : safeNextPath(next))

  // Existing account → one-time link. Invited but never signed up → (re)send the invitation.
  const { error } = profile
    ? await createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
        .auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: callback.toString() } })
    : await admin.auth.admin.inviteUserByEmail(email, { redirectTo: callback.toString() })
  if (error) {
    console.error('[auth-link] send failed:', error.status, error.code)
    return error.status === 429
      ? reply({ status: 'rate_limited', message: 'Too many emails were sent recently. Wait a few minutes, or sign in with your password.' }, 429)
      : reply({ status: 'error', message: 'We couldn’t send the link right now. Try again in a minute.' }, 502)
  }
  return reply({ status: 'sent' })
}
