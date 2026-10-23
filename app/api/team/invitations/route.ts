// POST /api/team/invitations — admin invites a member.  Tags: FR-002 SEC-AUTHZ
// 1) The database authorizes the admin and records the invitation (audited).
// 2) Only then is the service-role client used to send the Supabase invite
//    email (sign-ups are disabled, so invitations are the only way in).
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { inviteSchema } from '@/lib/validation/schemas'
import { createAdminClient } from '@/lib/supabase/admin'
import { serverEnv } from '@/lib/server-env'

export const POST = route({ body: inviteSchema, limit: 20 }, async ({ body, supabase }) => {
  const ctx = await apiContext(['admin'])
  const invitation = unwrap(
    await supabase.rpc('invite_member', { p_organization_id: ctx.organization.id, p_email: body.email, p_role: body.role }),
  )
  let emailSent = false
  if (serverEnv().SUPABASE_SERVICE_ROLE_KEY) {
    const { error } = await createAdminClient().auth.admin.inviteUserByEmail(body.email, {
      redirectTo: `${serverEnv().APP_URL}/auth/callback?next=/onboarding`,
    })
    // "Already registered" is fine: that person signs in normally and accepts in-app.
    emailSent = !error
  }
  return { invitation, email_sent: emailSent }
})
