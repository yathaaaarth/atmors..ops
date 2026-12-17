// Scout (Reddit / X lead finding): key auth, searches, push dedupe, statuses,
// AI scores and RLS.  Tags: LEADS SEC-AUTHZ SEC-RLS SEC-INPUT
import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, expectCode, type Db } from './harness'

let db: Db
let s: Awaited<ReturnType<Db['seedOrg']>>
let key: string

type Search = { id: string; platform: string; kind: string; query: string }
type Lead = { id: string; external_id: string; url: string; author: string; community: string; status: string; fit: number | null; message: string; engagement: Record<string, number> }

const add = (who: Parameters<Db['as']>[0], platform: string, kind: string, query: string) =>
  db.as<Search>(who, `select * from public.add_scout_search($1, $2, $3, $4)`, [s.orgId, platform, kind, query]).then((r) => r[0]!)

async function push(payload: object, k = key) {
  await db.sql(`update public.scout_state set last_run_at = now() - interval '1 minute' where last_run_at is not null`)
  const [r] = await db.as<{ r: { new: number } }>('anon', `select public.scout_push($1, $2::jsonb) as r`, [k, JSON.stringify(payload)])
  return r!.r
}

const post = (id: string, extra: Record<string, unknown> = {}) => ({
  external_id: id, url: `https://www.reddit.com/r/smallbusiness/comments/${id}/x/`, author: 'u/founder_' + id,
  community: 'r/smallbusiness', title: 'Need someone for TikTok content', body: 'Budget ~$1k/month <script>x</script>',
  posted_at: '2026-12-17T10:00:00Z', engagement: { score: 12, comments: 4, junk: 'x' }, ...extra,
})

let reddit: Search
let sub: Search
let x: Search

beforeAll(async () => {
  db = await createDb()
  s = await db.seedOrg('Scout Co', 'UTC')
  const [k] = await db.as<{ k: string }>(s.admin, `select public.create_scout_key($1) as k`, [s.orgId])
  key = k!.k
})

describe('scout', () => {
  it('only admins manage keys; members see nothing', async () => {
    expect(key).toMatch(/^ssk_[0-9a-f]{64}$/)
    await expectCode(db.as(s.reviewer, `select public.create_scout_key($1)`, [s.orgId]), 'OT403')
    expect(await db.as(s.reviewer, `select id from public.scout_keys`)).toEqual([])
    expect((await db.as(s.admin, `select key_hint from public.scout_keys`)).length).toBe(1)
    await expectCode(db.as('anon', `select public.scout_pull($1)`, ['ssk_' + '0'.repeat(64)]), 'OT401')
  })

  it('admins and reviewers add searches; members cannot', async () => {
    reddit = await add(s.reviewer, 'reddit', 'search', '  looking for   video editor ')
    expect(reddit.query).toBe('looking for video editor')
    sub = await add(s.admin, 'reddit', 'subreddit', 'https://www.reddit.com/r/smallbusiness/')
    expect(sub.query).toBe('smallbusiness')
    x = await add(s.admin, 'x', 'search', 'need a video editor')
    await expectCode(add(s.admin, 'x', 'subreddit', 'smallbusiness'), 'OT422')
    await expectCode(add(s.admin, 'reddit', 'subreddit', 'bad name!'), 'OT422')
    await expectCode(add(s.admin, 'reddit', 'search', 'LOOKING FOR VIDEO EDITOR'), 'OT409')
    await expectCode(add(s.member, 'reddit', 'search', 'anything here'), 'OT403')
    const [pulled] = await db.as<{ r: { searches: Search[] } }>('anon', `select public.scout_pull($1) as r`, [key])
    expect(pulled!.r.searches.map((q) => q.query).sort()).toEqual(['looking for video editor', 'need a video editor', 'smallbusiness'])
  })

  it('a push adds new posts once, cleans fields and keeps statuses', async () => {
    const r1 = await push({ runner: { version: '1.6.0', reddit: 'ok' }, results: [
      { search_id: reddit.id, ok: true, items: [post('a1'), post('a2'), post('a2'), { external_id: 'empty' }] },
      { search_id: x.id, ok: false, error: 'not logged in', items: [] },
    ] })
    expect(r1.new).toBe(2)
    const [a1] = await db.as<Lead>(s.reviewer, `select * from public.scout_leads where external_id = 'a1'`)
    expect(a1!.author).toBe('founder_a1')
    expect(a1!.community).toBe('smallbusiness')
    expect(a1!.engagement).toEqual({ score: 12, comments: 4 })
    const [xs] = await db.as<{ last_error: string }>(s.admin, `select last_error from public.scout_searches where id = $1`, [x.id])
    expect(xs!.last_error).toBe('not logged in')

    await db.as(s.reviewer, `select public.set_scout_status($1::uuid[], 'contacted')`, [[a1!.id]])
    const r2 = await push({ results: [{ search_id: reddit.id, items: [post('a1', { title: 'changed' }), post('a3')] }] })
    expect(r2.new).toBe(1)
    const [again] = await db.as<Lead & { title: string }>(s.reviewer, `select status, title from public.scout_leads where external_id = 'a1'`)
    expect(again).toMatchObject({ status: 'contacted', title: 'Need someone for TikTok content' })
  })

  it('only links to the platform itself are kept', async () => {
    await push({ results: [{ search_id: reddit.id, items: [post('bad', { url: 'javascript:alert(1)' }), post('evil', { url: 'https://evil.test/r/x' })] }] })
    const rows = await db.as<Lead>(s.admin, `select url from public.scout_leads where external_id in ('bad', 'evil')`)
    expect(rows.map((r) => r.url)).toEqual(['', ''])
  })

  it('pushes are rate limited and "run now" shows in the poll', async () => {
    await expectCode(db.as('anon', `select public.scout_push($1, '{"results":[]}'::jsonb)`, [key]), 'OT409')
    await db.as(s.reviewer, `select public.request_scout_run($1)`, [s.orgId])
    const [p] = await db.as<{ r: { run_requested: boolean } }>('anon', `select public.scout_poll($1) as r`, [key])
    expect(p!.r.run_requested).toBe(true)
    await expectCode(db.as(s.member, `select public.request_scout_run($1)`, [s.orgId]), 'OT403')
  })

  it('scores are saved, a person’s edit wins, failures count tries', async () => {
    const [a2] = await db.as<Lead>(s.admin, `select id from public.scout_leads where external_id = 'a2'`)
    const [a3] = await db.as<Lead>(s.admin, `select id from public.scout_leads where external_id = 'a3'`)
    await db.as(s.reviewer, `select public.save_scout_lead($1, 'My own words', null)`, [a2!.id])
    const [n] = await db.as<{ n: number }>(s.reviewer, `select public.save_scout_scores($1, $2::jsonb, $3::uuid[]) as n`,
      [s.orgId, JSON.stringify([{ id: a2!.id, fit: 87.4, need: 'TikTok content', why: 'Budget stated', message: 'AI words' }]), [a3!.id]])
    expect(n!.n).toBe(1)
    const [r2] = await db.as<Lead>(s.reviewer, `select fit, message from public.scout_leads where id = $1`, [a2!.id])
    expect(r2).toMatchObject({ fit: 87, message: 'My own words' })
    const [r3] = await db.as<{ score_tries: number; scored_at: string | null }>(s.reviewer, `select score_tries, scored_at from public.scout_leads where id = $1`, [a3!.id])
    expect(r3).toMatchObject({ score_tries: 1, scored_at: null })
    await expectCode(db.as(s.member, `select public.save_scout_scores($1, '[]'::jsonb, null)`, [s.orgId]), 'OT403')
  })

  it('members and other companies can’t read or change posts', async () => {
    expect(await db.as(s.member, `select id from public.scout_leads`)).toEqual([])
    const other = await db.seedOrg('Other', 'UTC')
    expect(await db.as(other.admin, `select id from public.scout_leads`)).toEqual([])
    const [a1] = await db.as<Lead>(s.admin, `select id from public.scout_leads where external_id = 'a1'`)
    const [n] = await db.as<{ n: number }>(other.admin, `select public.set_scout_status($1::uuid[], 'won') as n`, [[a1!.id]])
    expect(n!.n).toBe(0)
    await expectCode(db.as(other.admin, `select public.delete_scout_search($1)`, [sub.id]), 'OT404')
  })

  it('scout is an AI feature', async () => {
    const [r] = await db.as<{ r: { route: string } }>(s.reviewer, `select public.ai_take($1, 'scout') as r`, [s.orgId])
    expect(r!.r.route).toBeTruthy()
  })
})
