// content-image: makes a LinkedIn post image with kie.ai, entirely on
// Supabase (no Vercel CPU). Three ways in:
//   POST (admin's session)            start a job for a post -> { id }
//   POST ?cb=<media id>&t=<token>     kie.ai's callback when the image is done
//   POST ?sweep=1 (scheduler token)   pg_cron: check jobs whose callback is late
// Finished images are copied into the private content-media bucket, since
// kie.ai deletes its copy after 14 days. kie.ai's word is only a signal: the
// result is always re-read from kie with our key (recordInfo) before saving.
// Secrets: KIE_API_KEY (Supabase Edge Function secret).
// Tags: CONTENT SEC-AUTHZ SEC-SECRETS SEC-FILES
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const KIE = 'https://api.kie.ai/api/v1'
const SELF = `${SUPABASE_URL}/functions/v1/content-image`
const MODELS = ['gpt-image-2-text-to-image', 'nano-banana-pro'] as const
const SHAPES = ['1:1', '4:5', '16:9'] as const
const GIVE_UP_MS = 20 * 60_000

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function kie<T>(path: string, init: RequestInit = {}): Promise<{ code: number; msg?: string; data?: T }> {
  const key = Deno.env.get('KIE_API_KEY') ?? ''
  const res = await fetch(`${KIE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  })
  return await res.json().catch(() => ({ code: res.status, msg: 'bad response' }))
}

/** kie's prompt from the post: what it's about, for whom, and the house rules. */
function buildPrompt(p: { name: string; role: string; topic: string; draft: string; show: string; shape: string }) {
  const post = p.draft.trim() ? p.draft.trim().slice(0, 2500) : p.topic
  return [
    `Create one scroll-stopping image for a LinkedIn post by ${p.name}${p.role ? ` (${p.role})` : ''}.`,
    `The post is about: ${p.topic}.`,
    p.show.trim() ? `What to show: ${p.show.trim().slice(0, 500)}.` : 'Show one clear, concrete visual idea from the post, not a generic stock photo.',
    'Style: clean, modern, professional editorial look; strong focal point; plenty of empty space; natural light; muted, tasteful colours.',
    'If the image has any text, use at most 8 words, spelled exactly right, large and easy to read on a phone.',
    'No real company logos, no watermarks, no signatures, no borders, no collage of many small pictures.',
    `Aspect ratio ${p.shape}.`,
    '',
    'Post text for context (do not copy it into the image):',
    post,
  ].join('\n').slice(0, 6000)
}

async function start(req: Request) {
  const auth = req.headers.get('authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return json({ error: 'Sign in required.' }, 401)
  if (!Deno.env.get('KIE_API_KEY')) return json({ error: 'kie.ai isn’t set up yet: add the KIE_API_KEY secret in Supabase.' }, 503)
  const body = await req.json().catch(() => ({})) as { post_id?: string; model?: string; aspect_ratio?: string; show?: string }
  if (!body.post_id || !/^[0-9a-f-]{36}$/i.test(body.post_id)) return json({ error: 'Unknown post.' }, 422)
  const model = MODELS.find((m) => m === body.model) ?? MODELS[0]
  const shape = SHAPES.find((s) => s === body.aspect_ratio) ?? '1:1'

  // Read and start the job with the caller's own session: RLS and the
  // database function decide whether they may (admins only).
  const user = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: post } = await user.from('content_posts').select('id, person_id, topic, draft').eq('id', body.post_id).maybeSingle()
  if (!post) return json({ error: 'Post not found.' }, 404)
  const { data: person } = await user.from('content_people').select('name, role').eq('id', post.person_id).maybeSingle()
  const prompt = buildPrompt({ name: person?.name ?? 'the author', role: person?.role ?? '', topic: post.topic, draft: post.draft ?? '', show: String(body.show ?? ''), shape })
  const { data: job, error } = await user.rpc('start_content_image', { p_post_id: post.id, p_model: model, p_aspect_ratio: shape, p_prompt: prompt })
  if (error || !job) return json({ error: error?.message ?? 'Could not start.' }, error?.message?.includes('limit') ? 429 : 403)

  const input = model === 'nano-banana-pro'
    ? { prompt, aspect_ratio: shape, resolution: '2K', output_format: 'png' }
    : { prompt, aspect_ratio: shape, resolution: '1K' } // 4:5 needs 1K on GPT Image 2
  const created = await kie<{ taskId: string }>('/jobs/createTask', {
    method: 'POST',
    body: JSON.stringify({ model, callBackUrl: `${SELF}?cb=${job.id}&t=${job.callback_token}`, input }),
  })
  if (created.code !== 200 || !created.data?.taskId) {
    const why = created.code === 402 ? 'Not enough kie.ai credits. Top up at kie.ai/billing.'
      : created.code === 401 ? 'kie.ai rejected the API key. Check KIE_API_KEY in Supabase.'
      : created.code === 429 ? 'kie.ai is busy (rate limit). Try again in a minute.'
      : `kie.ai couldn’t start the image (${created.code}${created.msg ? `: ${String(created.msg).slice(0, 120)}` : ''}).`
    await admin.rpc('set_content_image_task', { p_id: job.id, p_task_id: null, p_error: why })
    return json({ error: why }, 502)
  }
  await admin.rpc('set_content_image_task', { p_id: job.id, p_task_id: created.data.taskId, p_error: null })
  return json({ id: job.id })
}

type Record = { state?: string; resultJson?: string | null; failMsg?: string; creditsConsumed?: number }

/** Re-read the task from kie and, if finished, save the image (or the failure). Returns true when settled. */
async function settle(m: { id: string; organization_id: string; post_id: string; task_id: string }) {
  const r = await kie<Record>(`/jobs/recordInfo?taskId=${encodeURIComponent(m.task_id)}`)
  const d = r.data
  if (r.code !== 200 || !d) return false
  if (d.state === 'fail') {
    await admin.rpc('finish_content_image', { p_id: m.id, p_ok: false, p_storage_path: null, p_error: d.failMsg || 'kie.ai couldn’t make this image.', p_credits: d.creditsConsumed ?? null })
    return true
  }
  if (d.state !== 'success') return false
  let url = ''
  try { url = (JSON.parse(d.resultJson ?? '{}') as { resultUrls?: string[] }).resultUrls?.[0] ?? '' } catch { url = '' }
  if (!/^https:\/\//.test(url)) {
    await admin.rpc('finish_content_image', { p_id: m.id, p_ok: false, p_storage_path: null, p_error: 'kie.ai returned no image.', p_credits: d.creditsConsumed ?? null })
    return true
  }
  const img = await fetch(url, { signal: AbortSignal.timeout(45_000) })
  const type = (img.headers.get('content-type') ?? 'image/png').split(';')[0]!.trim()
  if (!img.ok || !['image/png', 'image/jpeg', 'image/webp'].includes(type)) return false // try again on the next sweep
  const ext = type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png'
  const path = `${m.organization_id}/${m.post_id}/${m.id}.${ext}`
  const up = await admin.storage.from('content-media').upload(path, new Uint8Array(await img.arrayBuffer()), { contentType: type, upsert: true })
  if (up.error) return false
  await admin.rpc('finish_content_image', { p_id: m.id, p_ok: true, p_storage_path: path, p_error: null, p_credits: d.creditsConsumed ?? null })
  return true
}

async function callback(url: URL) {
  const id = url.searchParams.get('cb') ?? ''
  const token = url.searchParams.get('t') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(id) || token.length < 32) return json({ ok: true }) // reply 2xx; nothing to do
  const { data } = await admin.rpc('content_image_job', { p_id: id, p_token: token })
  const job = Array.isArray(data) ? data[0] : null
  if (job) await settle(job).catch((e) => console.error('[content-image] callback', (e as Error).message))
  return json({ ok: true })
}

async function sweep(req: Request) {
  const auth = req.headers.get('authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  const { data: ok } = await admin.rpc('calendly_cron_token_ok', { p_token: token })
  if (ok !== true) return json({ error: 'unauthorized' }, 401)
  const { data: jobs } = await admin.rpc('content_images_to_sweep')
  let settled = 0
  for (const j of (jobs ?? []) as { id: string; organization_id: string; post_id: string; task_id: string | null; created_at: string }[]) {
    const old = Date.now() - new Date(j.created_at).getTime() > GIVE_UP_MS
    if (!j.task_id) {
      await admin.rpc('finish_content_image', { p_id: j.id, p_ok: false, p_storage_path: null, p_error: 'The job never started at kie.ai.', p_credits: null })
      continue
    }
    const done = await settle({ ...j, task_id: j.task_id }).catch(() => false)
    if (done) settled++
    else if (old) await admin.rpc('finish_content_image', { p_id: j.id, p_ok: false, p_storage_path: null, p_error: 'kie.ai took too long; try again.', p_credits: null })
  }
  return json({ checked: (jobs ?? []).length, settled })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const url = new URL(req.url)
  try {
    if (url.searchParams.has('cb')) return await callback(url)
    if (url.searchParams.has('sweep')) return await sweep(req)
    return await start(req)
  } catch (e) {
    console.error('[content-image]', (e as Error).message)
    return json({ error: 'Something went wrong making the image. Try again.' }, 500)
  }
})
