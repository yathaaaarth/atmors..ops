// GET /api/cron/notifications — scheduled job (e.g. Vercel Cron every 5 min).
// Authenticated with a bearer CRON_SECRET compared in constant time.
// Tags: FR-015 §13 SEC-SECRETS
import { NextResponse, type NextRequest } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { serverEnv } from '@/lib/server-env'
import { runNotificationJobs } from '@/lib/notifications/worker'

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
  try {
    return NextResponse.json({ data: await runNotificationJobs() }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[cron] notification jobs failed:', (e as Error).message)
    return NextResponse.json({ error: { code: 'server_error', message: 'Job failed' } }, { status: 500 })
  }
}
