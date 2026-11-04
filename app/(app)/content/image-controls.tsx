'use client'
// Content images (kie.ai): "Make image" and the post's image strip. Talks to
// Supabase straight from the browser (the content-image Edge Function, the
// content_media table under RLS, the private bucket), so none of it uses
// Vercel. The database re-checks that the caller is an admin.
// Tags: CONTENT SEC-AUTHZ UX-STATES UX-A11Y
import { useEffect, useId, useRef, useState } from 'react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { toast } from '@/lib/client/toast'
import { useRefresh } from '@/lib/client/use-refresh'
import { IMAGE_MODELS, IMAGE_SHAPES, type ImageModel } from '@/lib/content/types'
import type { MediaWithUrl } from '@/lib/content/load'
import { IconTrash } from '@/components/ui/icons'
import { ActionDialog } from '@/components/ui/action-dialog'

const POLL_MS = 4000
const POLL_MAX_MS = 5 * 60_000

/** Wait for pending images to finish (reads the row under RLS), then re-render once. */
function useWaitFor(ids: string[]) {
  const [, refresh] = useRefresh()
  const key = ids.join(',')
  useEffect(() => {
    if (!key) return
    const supabase = getBrowserClient()
    const started = Date.now()
    let stop = false
    const tick = async () => {
      if (stop) return
      const { data } = await supabase.from('content_media').select('id, status').in('id', key.split(','))
      const rows = (data ?? []) as { id: string; status: string }[]
      if (rows.some((r) => r.status !== 'pending')) {
        const failed = rows.find((r) => r.status === 'failed')
        toast(failed ? 'An image couldn’t be made. See the post for why.' : 'Image ready', failed ? 'error' : 'success')
        refresh()
        return
      }
      if (Date.now() - started < POLL_MAX_MS) setTimeout(tick, POLL_MS)
    }
    const t = setTimeout(tick, POLL_MS)
    return () => { stop = true; clearTimeout(t) }
  }, [key, refresh])
}

export function ImageDialog({ postId, hasText }: { postId: string; hasText: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const fid = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, refresh] = useRefresh()

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true)
    setError(null)
    const { data, error: err } = await getBrowserClient().functions.invoke('content-image', {
      body: { post_id: postId, model: String(f.get('model')) as ImageModel, aspect_ratio: String(f.get('shape')), show: String(f.get('show') ?? '') },
    })
    setBusy(false)
    if (err) {
      let message = 'Couldn’t start the image. Try again.'
      try { message = ((await (err as { context?: Response }).context?.json()) as { error?: string })?.error ?? message } catch { /* keep default */ }
      setError(message)
      return
    }
    if (!(data as { id?: string })?.id) { setError('Couldn’t start the image. Try again.'); return }
    ref.current?.close()
    toast('Making the image; it appears on the post in about a minute')
    refresh()
  }

  return (
    <>
      <button type="button" className="btn-ghost btn-sm" onClick={() => { setError(null); ref.current?.showModal() }}>🖼 Make image</button>
      <dialog ref={ref} aria-labelledby={`${fid}-h`} className="sheet sm:w-[min(32rem,calc(100vw-2rem))]">
        <form onSubmit={submit} className="space-y-3 p-4">
          <h2 id={`${fid}-h`} className="h2">Make an image for this post</h2>
          <p className="muted">{hasText ? 'Made from the post text with kie.ai.' : 'Made from the topic with kie.ai. Writing the post first gives a better image.'} Paid per image from your kie.ai credits; failed images aren’t charged.</p>
          <fieldset>
            <legend className="label">Model</legend>
            <div className="space-y-1.5">
              {IMAGE_MODELS.map((m, i) => (
                <label key={m.id} className="flex items-start gap-2 rounded-lg border border-line p-2.5 text-sm">
                  <input type="radio" name="model" value={m.id} defaultChecked={i === 0} className="mt-0.5" />
                  <span><b>{m.label}</b> <span className="text-ink-soft">· {m.cost} · {m.note}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="label">Shape</legend>
            <div className="flex flex-wrap gap-2">
              {IMAGE_SHAPES.map((s) => (
                <label key={s.id} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm">
                  <input type="radio" name="shape" value={s.id} defaultChecked={s.id === '4:5'} /> {s.label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-ink-soft">Portrait 4:5 takes the most room in the LinkedIn feed.</p>
          </fieldset>
          <div>
            <label htmlFor={`${fid}-s`} className="label">What to show (optional)</label>
            <input id={`${fid}-s`} name="show" className="input" maxLength={500} autoComplete="off"
              placeholder="e.g. a founder at a whiteboard sketching a funnel, warm light" />
          </div>
          {error && <p role="alert" className="field-error">{error}</p>}
          <div className="sheet-actions">
            <button type="button" className="btn-ghost" onClick={() => ref.current?.close()}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy || refreshing}>{busy ? 'Starting…' : 'Make image'}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

/** The post's images: pending ones update on their own; ready ones can be opened, downloaded, deleted. */
export function MediaStrip({ media }: { media: MediaWithUrl[] }) {
  const pending = media.filter((m) => m.status === 'pending').map((m) => m.id)
  useWaitFor(pending)
  const [, refresh] = useRefresh()
  if (media.length === 0) return null

  async function remove(m: MediaWithUrl) {
    const supabase = getBrowserClient()
    const { data: path, error } = await supabase.rpc('delete_content_image', { p_id: m.id })
    if (error) return 'Couldn’t delete the image. Try again.'
    if (typeof path === 'string' && path) await supabase.storage.from('content-media').remove([path])
    toast('Image deleted')
    refresh()
    return null
  }
  const bin = (m: MediaWithUrl, cls: string, label: React.ReactNode) => (
    <ActionDialog trigger={label} triggerLabel="Delete image" triggerClass={cls} title="Delete this image?"
      description="It’s removed from the post and from storage." confirmLabel="Delete" confirmClass="btn-danger" onConfirm={() => remove(m)} />
  )

  return (
    <ul className="flex flex-wrap gap-2" aria-label="Images">
      {media.slice(0, 6).map((m) => (
        <li key={m.id} className="relative">
          {m.status === 'ready' && m.url ? (
            <div className="group relative">
              <a href={m.url} target="_blank" rel="noopener noreferrer" title="Open full size (link works for an hour)">
                {/* eslint-disable-next-line @next/next/no-img-element -- signed URL from our private bucket */}
                <img src={m.url} alt="AI-made image for this post" className="size-20 rounded-md border border-line object-cover" loading="lazy" />
              </a>
              <span className="absolute right-0.5 top-0.5">{bin(m, 'icon-btn size-6 bg-surface/90 text-danger', <IconTrash className="size-3.5" />)}</span>
            </div>
          ) : m.status === 'pending' ? (
            <div role="status" className="grid size-20 animate-pulse place-items-center rounded-md border border-dashed border-line bg-canvas text-center text-[10px] text-ink-soft">Making…</div>
          ) : (
            <div className="flex size-20 flex-col items-center justify-center gap-1 rounded-md border border-danger-line bg-danger-soft p-1 text-center text-[10px] text-danger" title={m.error ?? ''}>
              Failed
              {bin(m, 'underline', 'Remove')}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
