// content-image: makes a LinkedIn post image with Muapi.ai, entirely on
// Supabase (no Vercel CPU). Three ways in:
//   POST (admin's session)            start a job for a post -> { id }
//   POST ?cb=<media id>&t=<token>     Muapi's webhook when the image is done
//   POST ?sweep=1 (scheduler token)   pg_cron: check jobs whose webhook is late
// Finished images are copied into the private content-media bucket (Muapi's
// links aren't promised to last). The webhook is only a signal: the result is
// always re-read from Muapi with our key before saving.
// Paths and fields are from Muapi's OpenAPI spec (api.muapi.ai/openapi.json).
// Secrets: MUAPI_API_KEY (Supabase Edge Function secret).
// Tags: CONTENT SEC-AUTHZ SEC-SECRETS SEC-FILES
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const MUAPI = 'https://api.muapi.ai/api/v1'
const SELF = `${SUPABASE_URL}/functions/v1/content-image`
const MODELS = ['cf-flux-2-klein', 'cf-flux-1-schnell', 'gpt-image-2-text-to-image', 'nano-banana-pro', 'flux-schnell-image'] as const
// Cloudflare Workers AI (free 10,000 neurons/day), answers straight away with
// a base64 image. FLUX.2 [klein] 4B takes multipart form fields and any
// shape; Flux 1 Schnell (JSON, square only, steps <= 8) is its fallback.
const CF_KLEIN = '@cf/black-forest-labs/flux-2-klein-4b'
const CF_SCHNELL = '@cf/black-forest-labs/flux-1-schnell'
const CF_STEPS = 8
const KLEIN_SIZE: Record<string, [number, number]> = { '1:1': [1024, 1024], '4:5': [1024, 1280], '16:9': [1344, 768] }
const isFree = (m: string) => m.startsWith('cf-')
const SHAPES = ['1:1', '4:5', '16:9'] as const
type Model = (typeof MODELS)[number]
type Shape = (typeof SHAPES)[number]
const GIVE_UP_MS = 20 * 60_000

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function muapi<T>(path: string, init: RequestInit = {}): Promise<{ status: number; body: T | null }> {
  const res = await fetch(`${MUAPI}${path}`, {
    ...init,
    headers: { 'x-api-key': Deno.env.get('MUAPI_API_KEY') ?? '', 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  })
  return { status: res.status, body: (await res.json().catch(() => null)) as T | null }
}

/** Each model's input, from Muapi's schemas. GPT Image 2 has no 4:5, so it gets 3:4. */
function modelInput(model: Model, prompt: string, shape: Shape) {
  if (model === 'flux-schnell-image') {
    const [width, height] = shape === '4:5' ? [1024, 1280] : shape === '16:9' ? [1024, 576] : [1024, 1024]
    return { prompt: prompt.slice(0, 3000), width, height, num_images: 1 }
  }
  if (model === 'nano-banana-pro') return { prompt, aspect_ratio: shape, resolution: '1k' }
  return { prompt, aspect_ratio: shape === '4:5' ? '3:4' : shape, resolution: '1K', quality: 'medium' }
}

/** The image prompt from the post: what it's about, for whom, and the house rules. */
function buildPrompt(p: { name: string; role: string; topic: string; draft: string; show: string; shape: string }) {
  const post = p.draft.trim() ? p.draft.trim().slice(0, 2500) : p.topic
  return [
    `Create one scroll-stopping image for a LinkedIn post by ${p.name}${p.role ? ` (${p.role})` : ''}.`,
    `The post is about: ${p.topic}.`,
    p.show.trim() ? `What to show: ${p.show.trim().slice(0, 500)}.` : 'Show one clear, concrete visual idea from the post, not a generic stock photo.',
    'Look: high-end editorial photography or polished modern illustration; razor-sharp focus, rich fine detail, professional lighting with depth, true-to-life colour, one strong focal point, thoughtful composition. Premium magazine quality, not stock-photo cliché.',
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
  const body = await req.json().catch(() => ({})) as { post_id?: string; model?: string; aspect_ratio?: string; show?: string }
  if (!body.post_id || !/^[0-9a-f-]{36}$/i.test(body.post_id)) return json({ error: 'Unknown post.' }, 422)
  const model = MODELS.find((m) => m === body.model) ?? MODELS[0]
  if (isFree(model) && !(Deno.env.get('CLOUDFLARE_ACCOUNT_ID') && Deno.env.get('CLOUDFLARE_API_TOKEN'))) {
    return json({ error: 'The free model isn’t set up yet: add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Supabase.' }, 503)
  }
  if (!isFree(model) && !Deno.env.get('MUAPI_API_KEY')) return json({ error: 'Muapi isn’t set up yet: add the MUAPI_API_KEY secret in Supabase.' }, 503)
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

  if (isFree(model)) return await runCloudflare(job, post.id, prompt, model === 'cf-flux-2-klein' ? shape : null)

  const hook = encodeURIComponent(`${SELF}?cb=${job.id}&t=${job.callback_token}`)
  const created = await muapi<{ request_id?: string; detail?: unknown; error?: string }>(`/${model}?webhook=${hook}`, {
    method: 'POST', body: JSON.stringify(modelInput(model, prompt, shape)),
  })
  const requestId = created.body?.request_id
  if (created.status >= 300 || !requestId) {
    const detail = created.body?.error ?? (typeof created.body?.detail === 'string' ? created.body.detail : '')
    const why = created.status === 402 || /balance|credit|insufficient/i.test(detail) ? 'Not enough Muapi credit. Top up in your Muapi dashboard (Billing).'
      : created.status === 401 || created.status === 403 ? 'Muapi rejected the API key. Check MUAPI_API_KEY in Supabase.'
      : created.status === 429 ? 'Muapi is busy (rate limit). Try again in a minute.'
      : `Muapi couldn’t start the image (${created.status}${detail ? `: ${detail.slice(0, 120)}` : ''}).`
    await admin.rpc('set_content_image_task', { p_id: job.id, p_task_id: null, p_error: why })
    return json({ error: why }, 502)
  }
  await admin.rpc('set_content_image_task', { p_id: job.id, p_task_id: requestId, p_error: null })
  return json({ id: job.id })
}

type CfOut = { res: Response | null; out: { result?: { image?: string }; image?: string; errors?: { message?: string }[] } | null }

async function cfRun(model: string, body: BodyInit, isJson: boolean): Promise<CfOut> {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${Deno.env.get('CLOUDFLARE_ACCOUNT_ID')}/ai/run/${model}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('CLOUDFLARE_API_TOKEN')}`, ...(isJson ? { 'Content-Type': 'application/json' } : {}) },
    body,
    signal: AbortSignal.timeout(90_000),
  }).catch(() => null)
  return { res, out: res ? await res.json().catch(() => null) : null }
}

/** Free models: Cloudflare answers with the image itself, so save it now. FLUX.2 first (any shape); Flux 1 Schnell if that fails. */
async function runCloudflare(job: { id: string; organization_id: string }, postId: string, prompt: string, kleinShape: string | null) {
  const fail = async (why: string, status = 502) => {
    await admin.rpc('finish_content_image', { p_id: job.id, p_ok: false, p_storage_path: null, p_error: why, p_credits: null })
    return json({ error: why }, status)
  }
  let r: CfOut = { res: null, out: null }
  if (kleinShape) {
    const [w, h] = KLEIN_SIZE[kleinShape] ?? [1024, 1024]
    const form = new FormData()
    form.append('prompt', prompt.slice(0, 4000))
    form.append('width', String(w))
    form.append('height', String(h))
    r = await cfRun(CF_KLEIN, form, false)
    if (!(r.res?.ok && (r.out?.result?.image ?? r.out?.image))) {
      console.error('[content-image] flux-2-klein failed, falling back', r.res?.status, r.out?.errors?.[0]?.message ?? '')
      if (r.res?.status === 401 || r.res?.status === 403) return await fail('Cloudflare rejected the token. Check CLOUDFLARE_API_TOKEN in Supabase.')
      await admin.rpc('set_content_image_fallback', { p_id: job.id })
      r = { res: null, out: null }
    }
  }
  if (!r.res) r = await cfRun(CF_SCHNELL, JSON.stringify({ prompt: prompt.slice(0, 2048), steps: CF_STEPS }), true)
  const { res, out } = r
  if (!res) return await fail('Cloudflare didn’t answer in time. Try again.')
  const b64 = out?.result?.image ?? out?.image ?? ''
  if (!res.ok || !b64) {
    const msg = out?.errors?.[0]?.message ?? ''
    if (res.status === 401 || res.status === 403) return await fail('Cloudflare rejected the token. Check CLOUDFLARE_API_TOKEN in Supabase.')
    if (res.status === 429 || /limit|quota|neuron/i.test(msg)) return await fail('Today’s free Cloudflare images are used up (resets 05:30 IST). Try a Muapi model or tomorrow.', 429)
    return await fail(`Cloudflare couldn’t make the image (${res.status}${msg ? `: ${msg.slice(0, 120)}` : ''}).`)
  }
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  const png = bytes[0] === 0x89 && bytes[1] === 0x50
  const path = `${job.organization_id}/${postId}/${job.id}.${png ? 'png' : 'jpg'}`
  const up = await admin.storage.from('content-media').upload(path, bytes, { contentType: png ? 'image/png' : 'image/jpeg', upsert: true })
  if (up.error) return await fail('Couldn’t save the image. Try again.')
  await admin.rpc('finish_content_image', { p_id: job.id, p_ok: true, p_storage_path: path, p_error: null, p_credits: 0 })
  return json({ id: job.id, ready: true })
}

type Result = { status?: string; outputs?: string[]; error?: string; cost?: { amount_usd?: number } }

/** Re-read the job from Muapi and, if finished, save the image (or the failure). Returns true when settled. */
async function settle(m: { id: string; organization_id: string; post_id: string; task_id: string }) {
  const r = await muapi<Result>(`/predictions/${encodeURIComponent(m.task_id)}/result`)
  const d = r.body
  if (r.status >= 300 || !d) return false
  const cost = typeof d.cost?.amount_usd === 'number' ? d.cost.amount_usd : null
  if (d.status === 'failed' || d.status === 'cancelled') {
    await admin.rpc('finish_content_image', { p_id: m.id, p_ok: false, p_storage_path: null, p_error: d.error || 'Muapi couldn’t make this image.', p_credits: cost })
    return true
  }
  if (d.status !== 'completed') return false
  const url = d.outputs?.[0] ?? ''
  if (!/^https:\/\//.test(url)) {
    await admin.rpc('finish_content_image', { p_id: m.id, p_ok: false, p_storage_path: null, p_error: 'Muapi returned no image.', p_credits: cost })
    return true
  }
  const img = await fetch(url, { signal: AbortSignal.timeout(45_000) })
  const type = (img.headers.get('content-type') ?? 'image/png').split(';')[0]!.trim()
  if (!img.ok || !['image/png', 'image/jpeg', 'image/webp'].includes(type)) return false // try again on the next sweep
  const ext = type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png'
  const path = `${m.organization_id}/${m.post_id}/${m.id}.${ext}`
  const up = await admin.storage.from('content-media').upload(path, new Uint8Array(await img.arrayBuffer()), { contentType: type, upsert: true })
  if (up.error) return false
  await admin.rpc('finish_content_image', { p_id: m.id, p_ok: true, p_storage_path: path, p_error: null, p_credits: cost })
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
      await admin.rpc('finish_content_image', { p_id: j.id, p_ok: false, p_storage_path: null, p_error: 'The job never started at Muapi.', p_credits: null })
      continue
    }
    const done = await settle({ ...j, task_id: j.task_id }).catch(() => false)
    if (done) settled++
    else if (old) await admin.rpc('finish_content_image', { p_id: j.id, p_ok: false, p_storage_path: null, p_error: 'Muapi took too long; try again.', p_credits: null })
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
