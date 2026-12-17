// POST   /api/leads/scout/key — admin creates the Scout laptop key (returned once).
// DELETE /api/leads/scout/key — admin revokes it.
// Tags: LEADS SEC-AUTHZ SEC-SECRETS (checked in create/revoke_scout_key)
import { NextResponse } from 'next/server'
import { route, unwrap } from '@/lib/api/handler'
import { apiContext } from '@/lib/api/context'

export const POST = route({ limit: 10 }, async ({ supabase }) => {
  const ctx = await apiContext(['admin'])
  const key = unwrap(await supabase.rpc('create_scout_key', { p_organization_id: ctx.organization.id })) as string
  return NextResponse.json({ data: { key } }, { headers: { 'Cache-Control': 'no-store' } })
})

export const DELETE = route({ limit: 10 }, async ({ supabase }) => {
  const ctx = await apiContext(['admin'])
  unwrap(await supabase.rpc('revoke_scout_key', { p_organization_id: ctx.organization.id }))
  return { revoked: true }
})
