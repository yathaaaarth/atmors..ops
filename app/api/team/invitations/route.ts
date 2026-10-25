// POST /api/team/invitations — admin invites a member.  Tags: FR-002 SEC-AUTHZ
// 1) The database authorizes the admin and records the invitation (audited).
// 2) Only then is the service-role client used to send the Supabase invite
//    email (sign-ups are disabled, so invitations are the only way in).
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { inviteSchema } from '@/lib/validation/schemas'
import { createAdminClient } from '@/lib/supabase/admin'
import { serverEnv } from '@/lib/server-env'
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
    const { error } = await createAdminClient().auth.admin.inviteUserByEmail(body.email, {
      // The site the admin is on (same as sign-in links), so a stale APP_URL can't break invites.
      redirectTo: `${new URL(req.url).origin}/auth/callback?next=/onboarding`,
    })
    emailSent = !error
    if (error) {
      lastError = `${error.status ?? '?'} ${error.code ?? ''}`.trim()
      // "Already registered" is fine: that person signs in normally and accepts in-app.
      emailIssue = /already|registered|exists/i.test(error.message)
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
