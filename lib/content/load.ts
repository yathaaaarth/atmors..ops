// Content reads (RLS: admins only for now).  Tags: CONTENT
import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ContentPerson, ContentPost, Kind } from '@/lib/content/types'

const PERSON_COLS = 'id, kind, name, linkedin_url, role, posts_per_week, status, start_date, writer_id, designer_id, notes, voice, pillars, audience, avoid, sample_posts'
const POST_COLS = 'id, person_id, topic, stage, due_date, owner_id, notes, post_url, media_url, posted_at, created_at, draft, draft_source, angle'

export async function loadPeople(orgId: string, kind?: Kind) {
  const supabase = await createClient()
  let q = supabase.from('content_people').select(PERSON_COLS).eq('organization_id', orgId)
  if (kind) q = q.eq('kind', kind)
  const { data } = await q.order('name').limit(1000).returns<ContentPerson[]>()
  return data ?? []
}

export async function loadPerson(orgId: string, id: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('content_people').select(PERSON_COLS).eq('organization_id', orgId).eq('id', id).maybeSingle<ContentPerson>()
  return data
}

export async function loadPosts(orgId: string, opts: { personId?: string; personIds?: string[] } = {}) {
  const supabase = await createClient()
  let q = supabase.from('content_posts').select(POST_COLS).eq('organization_id', orgId)
  if (opts.personId) q = q.eq('person_id', opts.personId)
  if (opts.personIds) q = q.in('person_id', opts.personIds.length ? opts.personIds : ['00000000-0000-0000-0000-000000000000'])
  const { data } = await q.order('due_date', { ascending: true, nullsFirst: false }).order('created_at').limit(5000).returns<ContentPost[]>()
  return data ?? []
}
