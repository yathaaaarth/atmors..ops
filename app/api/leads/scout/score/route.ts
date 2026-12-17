// POST /api/leads/scout/score — Gemini scores the next batch of unscored posts
// (one AI action per batch) and drafts a first message for each likely lead.
// The page calls it again while `left` > 0. Posts are read with the caller's
// own access (RLS: admins and reviewers).  Tags: LEADS SEC-AUTHZ SEC-ABUSE
import { route, unwrap } from '@/lib/api/handler'
import { ApiError } from '@/lib/api/errors'
import { apiContext } from '@/lib/api/context'
import { loadCompany } from '@/lib/company/load'
import { takeAi } from '@/lib/ai/usage'
import { scoreBatch, BATCH } from '@/lib/scout/score'
import { MAX_SCORE_TRIES, type ScoutLead } from '@/lib/scout/types'

export const maxDuration = 120

export const POST = route({ limit: 30 }, async ({ supabase }) => {
  const ctx = await apiContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const unscored = () => supabase.from('scout_leads').select('id', { count: 'exact', head: true })
    .eq('organization_id', org).is('scored_at', null).lt('score_tries', MAX_SCORE_TRIES).neq('status', 'skipped')
  const { data: batch } = await supabase.from('scout_leads').select('id, platform, author, community, title, body, posted_at')
    .eq('organization_id', org).is('scored_at', null).lt('score_tries', MAX_SCORE_TRIES).neq('status', 'skipped')
    .order('found_at', { ascending: false }).limit(BATCH).returns<Pick<ScoutLead, 'id' | 'platform' | 'author' | 'community' | 'title' | 'body' | 'posted_at'>[]>()
  if (!batch?.length) return { scored: 0, left: 0 }

  const profile = await loadCompany(supabase, org)
  if (!profile.knowledge.trim()) {
    throw new ApiError(409, 'conflict', 'Scout needs to know what your company sells. An admin adds it in Settings → Company profile.')
  }
  const ai = await takeAi(supabase, org, 'scout')
  const r = await scoreBatch(batch, { ...profile, ai })
  if (!r.ok) {
    await ai.refund()
    throw new ApiError(r.status, r.status === 429 ? 'rate_limited' : r.status === 422 ? 'validation' : 'server_error', r.message)
  }
  const missed = batch.filter((l) => !r.scores.some((s) => s.id === l.id)).map((l) => l.id)
  const scored = unwrap(await supabase.rpc('save_scout_scores', { p_organization_id: org, p_scores: r.scores, p_failed: missed })) as number
  const { count } = await unscored()
  return { scored, left: count ?? 0 }
})
