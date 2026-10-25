// POST /api/team/invitations — admin invites a member.  Tags: FR-002 SEC-AUTHZ
// 1) The database authorizes the admin and records the invitation (audited).
// 2) Only then is the service-role client used to send the Supabase invite
//    email (sign-ups are disabled, so invitations are the only way in).
//    Someone who already has an account (e.g. a deactivated or removed member
//    invited back) gets a sign-in link to the accept page instead.
import { createClient } from '@supabase/supabase-js'
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { inviteSchema } from '@/lib/validation/schemas'
import { createAdminClient } from '@/lib/supabase/admin'
import { serverEnv } from '@/lib/server-env'
import { publicEnv } from '@/lib/env'
import { describeSupabaseKey } from '@/lib/supabase/key-info'

export const POST = route({ body: inviteSchema, limit: 20 }, async ({ req, body, supabase }) => {
  const ctx = await apiContext(['admin'])
  const invitation = unwrap(
    await supabase.rpc('invite_member', { p_organization_id: ctx.organization.id, p_email: body.email, p_role: body.role }),
  )
  let emailSent = false
  let emailIssue: 'not_configured' | 'bad_key' | 'already_registered' | 'send_failed' | null = null
  let lastError: string | null = null
  if (!serverEnv().SUPABASE_SERVICE_ROLE_KEY) {
    emailIssue = 'not_configured'
    console.error('[invite] SUPABASE_SERVICE_ROLE_KEY is not set; invitation email not sent')
  } else {
    // The site the admin is on (same as sign-in links), so a stale APP_URL can't break invites.
    const redirectTo = `${new URL(req.url).origin}/auth/callback?next=/onboarding`
    let { error } = await createAdminClient().auth.admin.inviteUserByEmail(body.email, { redirectTo })
    if (error && /already|registered|exists/i.test(error.message)) {
      ;({ error } = await createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
        .auth.signInWithOtp({ email: body.email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } }))
    }
    emailSent = !error
    if (error) {
      lastError = `${error.status ?? '?'} ${error.code ?? ''}`.trim()
      // Link throttled (one per minute per email): they can still sign in and accept in-app.
      emailIssue = error.status === 429 || /already|registered|exists/i.test(error.message)
        ? 'already_registered'
        : error.status === 401 || error.status === 403 || /not allowed|not_admin|invalid api key|jwt/i.test(`${error.code} ${error.message}`)
          ? 'bad_key'
          : 'send_failed'
      console.error('[invite] invitation email failed:', error.status, error.code, error.message)
    }
  }
  // Admin-only diagnostics: key KIND (never the key) + Supabase's status/code.
  const diagnostics = emailIssue && emailIssue !== 'already_registered'
    ? { configured_key: describeSupabaseKey(serverEnv().SUPABASE_SERVICE_ROLE_KEY), supabase_error: lastError }
    : undefined
  return { invitation, email_sent: emailSent, email_issue: emailIssue, diagnostics }
})
