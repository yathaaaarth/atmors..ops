// GET /api/cron/calendly — scheduled Calendly fetch (Vercel Cron daily + the
// GitHub Actions schedule). Bearer CRON_SECRET, compared in constant time.
// Tags: MEETINGS SEC-SECRETS
import { NextResponse, type NextRequest } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { serverEnv } from '@/lib/server-env'
import { syncCalendly } from '@/lib/meetings/sync'
import { deliverPending } from '@/lib/notifications/worker'

export const dynamic = 'force-dynamic'

function authorized(header: string | null, secret: string | undefined) {
  if (!secret || !header?.startsWith('Bearer ')) return false
  const a = Buffer.from(header.slice(7))
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function GET(req: NextRequest) {
  if (!authorized(req.headers.get('authorization'), serverEnv().CRON_SECRET)) {
    return NextResponse.json({ error: { code: 'unauthenticated', message: 'Unauthorized' } }, { status: 401 })
  }
  const result = await syncCalendly()
  // New-booking alerts were queued by the sync; send them now.
  if (result.ok && result.new) await deliverPending().catch((e) => console.error('[calendly] delivery failed:', (e as Error).message))
  return NextResponse.json({ data: result }, { status: result.ok ? 200 : 502, headers: { 'Cache-Control': 'no-store' } })
}
