// Server-only secrets. Importing this from a client component fails the build.
// Tags: SEC-SECRETS
import 'server-only'
import { z } from 'zod'

const schema = z.object({
  APP_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  CRON_SECRET: z.string().min(32).optional(),
  NOTIFICATION_WEBHOOK_URL: z.url().startsWith('https://').optional(),
  NOTIFICATION_WEBHOOK_SECRET: z.string().min(16).optional(),
})

// Trim whitespace/newlines and one pair of wrapping quotes — common copy-paste damage.
const blankToUndefined = (v: string | undefined) => {
  const s = (v ?? '').trim().replace(/^(['"])(.*)\1$/s, '$2').trim()
  return s !== '' ? s : undefined
}

let cached: z.infer<typeof schema> | undefined

export function serverEnv() {
  cached ??= schema.parse({
    APP_URL: process.env.APP_URL,
    SUPABASE_SERVICE_ROLE_KEY: blankToUndefined(process.env.SUPABASE_SERVICE_ROLE_KEY),
    CRON_SECRET: blankToUndefined(process.env.CRON_SECRET),
    NOTIFICATION_WEBHOOK_URL: blankToUndefined(process.env.NOTIFICATION_WEBHOOK_URL),
    NOTIFICATION_WEBHOOK_SECRET: blankToUndefined(process.env.NOTIFICATION_WEBHOOK_SECRET),
  })
  return cached
}
