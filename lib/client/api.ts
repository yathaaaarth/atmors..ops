// Browser → API helper. Sends JSON (required by the CSRF guard) and attaches
// a fresh idempotency key per user action so retries don't duplicate events.
// Tags: SEC-CSRF SEC-IDEMPOTENCY
'use client'

// When this tab last changed something itself. The action refreshes the page
// on its own; RealtimeRefresh skips the echo of that same change.
let ownChangeAt = 0
export const lastOwnChange = () => ownChangeAt

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string; details?: { path: string; message: string }[] }

export async function api<T = unknown>(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE' = 'POST',
  body: Record<string, unknown> = {},
  { idempotent = false }: { idempotent?: boolean } = {},
): Promise<ApiResult<T>> {
  const payload = idempotent ? { request_id: crypto.randomUUID(), ...body } : body
  try {
    const res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    })
    const json = (await res.json().catch(() => ({}))) as { data?: T; error?: { message?: string; details?: { path: string; message: string }[] } }
    if (!res.ok) return { ok: false, status: res.status, message: json.error?.message ?? `Request failed (${res.status})`, details: json.error?.details }
    ownChangeAt = Date.now()
    return { ok: true, data: json.data as T }
  } catch {
    return { ok: false, status: 0, message: 'Network error — check your connection and try again.' }
  }
}
