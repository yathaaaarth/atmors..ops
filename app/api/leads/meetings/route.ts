// POST /api/leads/meetings — admin/reviewer records (or moves) a booked meeting
// for a lead. The time is wall-clock in the organization's time zone.
// Tags: LEADS SEC-AUTHZ (checked in book_lead_meeting)
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'
import { ApiError } from '@/lib/api/errors'
import { zonedLocalToUtc } from '@/lib/dates'
import { leadMeetingSchema } from '@/lib/validation/schemas'

export const POST = route({ body: leadMeetingSchema, limit: 60 }, async ({ body, supabase }) => {
  const ctx = await apiContext(['admin', 'reviewer'])
  let startAt: string
  try {
    startAt = zonedLocalToUtc(body.start_local, ctx.organization.timezone)
  } catch {
    throw new ApiError(422, 'validation', 'Pick a valid date and time.')
  }
  return unwrap(await supabase.rpc('book_lead_meeting', {
    p_organization_id: ctx.organization.id, p_prospect_harvey_id: body.prospect_id, p_start_at: startAt, p_note: body.note,
  }))
})
