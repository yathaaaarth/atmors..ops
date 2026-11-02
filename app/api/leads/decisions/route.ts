// POST /api/leads/decisions — admin approves, rejects or edits Harvey drafts.
// Only queues the decision; Harvey applies it on its next sync.
// Tags: LEADS SEC-AUTHZ (checked in decide_lead_outbox)
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { leadDecisionSchema } from '@/lib/validation/schemas'

export const POST = route({ body: leadDecisionSchema, limit: 60 }, async ({ body, supabase }) => {
  const ctx = await apiContext(['admin'])
  const queued = []
  for (const id of body.ids) {
    queued.push(unwrap(await supabase.rpc('decide_lead_outbox', {
      p_organization_id: ctx.organization.id, p_outbox_harvey_id: id, p_action: body.action,
      p_subject: body.action === 'edit' ? body.subject : null, p_body: body.action === 'edit' ? body.body : null,
    })))
  }
  return { queued: queued.length }
})
