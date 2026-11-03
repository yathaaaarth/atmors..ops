// LinkedIn outreach (copy and paste): who can do what, link rules, the status
// steps and the Outreach tracker numbers they move.  Tags: LEADS SEC-AUTHZ SEC-RLS SEC-INPUT
import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, expectCode, type Db } from './harness'

let db: Db
let s: Awaited<ReturnType<Db['seedOrg']>>
let other: Awaited<ReturnType<Db['seedOrg']>>
let senderId: string

type Lead = { id: string; status: string; profile_url: string; message: string; outreach_id: string | null; sent_at: string | null; replied_at: string | null; approved_by: string | null }
type Who = Parameters<Db['as']>[0]

let n = 0
function add(who: Who, extra: { url?: string; outreach?: string | null; org?: string } = {}) {
  n += 1
  return db.as<Lead>(who, `select * from public.save_linkedin_lead($1, null, $2, $3, 'Acme', 'CEO at Acme', 'About me', 'Post: hiring is hard', 'Raised a seed round', $4, '')`,
    [extra.org ?? s.orgId, `Pat ${n}`, extra.url ?? `https://www.linkedin.com/in/pat-${n}/`, extra.outreach === undefined ? senderId : extra.outreach]).then((r) => r[0])
}
const message = (who: Who, id: string, text: string, approve = false, source = 'claude') =>
  db.as<Lead>(who, `select * from public.save_linkedin_message($1, $2, $3, $4)`, [id, text, source, approve]).then((r) => r[0])
const status = (who: Who, id: string, to: string) =>
  db.as<Lead>(who, `select * from public.set_linkedin_status($1, $2)`, [id, to]).then((r) => r[0])
async function todayLog() {
  const rows = await db.sql<{ sent: number; replies: number; positive: number }>(
    `select sent, replies, positive from public.outreach_logs where outreach_id = $1 and log_date = (now() at time zone 'UTC')::date`, [senderId])
  return rows[0] ?? { sent: 0, replies: 0, positive: 0 }
}

beforeAll(async () => {
  db = await createDb()
  s = await db.seedOrg('LinkedIn Co', 'UTC')
  other = await db.seedOrg('Other Co', 'UTC')
  const [i] = await db.as<{ id: string }>(s.admin,
    `select * from public.save_outreach_id($1, null, 'Kinza', 'https://linkedin.com/in/kinza', '', '', 'UK', 'AI', '', 20, '')`, [s.orgId])
  senderId = i.id
}, 60_000)

describe('access', () => {
  it('admins and reviewers add prospects; members cannot add or see them', async () => {
    const a = await add(s.admin)
    expect(a.status).toBe('new')
    expect((await add(s.reviewer)).status).toBe('new')
    await expectCode(add(s.member), 'OT403')
    expect(await db.as(s.member, `select id from public.linkedin_leads`)).toHaveLength(0)
    expect((await db.as(s.reviewer, `select id from public.linkedin_leads where id = $1`, [a.id]))).toHaveLength(1)
  })

  it('another organization sees and touches nothing', async () => {
    const a = await add(s.admin)
    expect(await db.as(other.admin, `select id from public.linkedin_leads where id = $1`, [a.id])).toHaveLength(0)
    await expectCode(message(other.admin, a.id, 'Hi'), 'OT404')
    await expectCode(status(other.admin, a.id, 'skipped'), 'OT404')
    await expectCode(db.as(other.admin, `select public.delete_linkedin_lead($1)`, [a.id]), 'OT404')
    // A sending ID from another org is refused.
    await expectCode(add(other.admin, { org: other.orgId, outreach: senderId }), 'OT422')
  })

  it('tables are read-only for signed-in users', async () => {
    await expect(db.as(s.admin, `insert into public.linkedin_leads (organization_id, name, profile_url, buying_signal, created_by) values ($1, 'x', 'https://linkedin.com/in/x', 'y', $2)`,
      [s.orgId, s.admin.id])).rejects.toThrow()
    await expect(db.as(s.admin, `update public.linkedin_leads set status = 'sent'`)).rejects.toThrow()
  })

  it('only admins approve, delete and set the pitch', async () => {
    const a = await add(s.reviewer)
    await message(s.reviewer, a.id, 'Hello there')
    await expectCode(status(s.reviewer, a.id, 'approved'), 'OT403')
    await expectCode(message(s.reviewer, a.id, 'Hello again', true), 'OT403')
    expect((await status(s.admin, a.id, 'approved')).approved_by).toBe(s.admin.id)
    await expectCode(db.as(s.reviewer, `select public.delete_linkedin_lead($1)`, [a.id]), 'OT403')
    await expectCode(db.as(s.reviewer, `select public.save_linkedin_pitch($1, 'x')`, [s.orgId]), 'OT403')
    await db.as(s.admin, `select public.save_linkedin_pitch($1, '  LinkedIn ghostwriting for founders  ')`, [s.orgId])
    const [p] = await db.as<{ pitch: string }>(s.reviewer, `select pitch from public.linkedin_settings where organization_id = $1`, [s.orgId])
    expect(p.pitch).toBe('LinkedIn ghostwriting for founders')
    await db.as(s.admin, `select public.delete_linkedin_lead($1)`, [a.id])
    expect(await db.as(s.admin, `select id from public.linkedin_leads where id = $1`, [a.id])).toHaveLength(0)
  })
})

describe('profile links', () => {
  it('stores one spelling per profile and refuses duplicates', async () => {
    const a = await add(s.admin, { url: 'HTTPS://www.LinkedIn.com/in/Sam-Lee/?utm_source=share#top' })
    expect(a.profile_url).toBe('https://www.linkedin.com/in/sam-lee')
    await expectCode(add(s.admin, { url: 'https://www.linkedin.com/in/sam-lee/' }), 'OT409')
    expect((await add(s.admin, { url: 'linkedin.com/in/no-scheme' })).profile_url).toBe('https://linkedin.com/in/no-scheme')
  })

  it('keeps the case of Sales Navigator links (their ids are case-sensitive)', async () => {
    const a = await add(s.admin, { url: 'https://www.LinkedIn.com/sales/lead/ACwAAB12xYz,NAME_SEARCH,Ab9c?_ntb=x' })
    expect(a.profile_url).toBe('https://www.linkedin.com/sales/lead/ACwAAB12xYz,NAME_SEARCH,Ab9c')
    await expectCode(add(s.admin, { url: 'https://www.linkedin.com/sales/lead/ACwAAB12xYz,NAME_SEARCH,Ab9c/' }), 'OT409')
  })

  it('accepts only LinkedIn links', async () => {
    for (const url of ['https://evil.test/in/x', 'https://linkedin.com.evil.test/in/x', 'javascript:alert(1)', 'https://linkedin.com/', '']) {
      await expectCode(add(s.admin, { url }), 'OT422')
    }
  })
})

describe('messages', () => {
  it('saves one line up to 300 characters, as a draft', async () => {
    const a = await add(s.admin)
    const d = await message(s.reviewer, a.id, '  Your post on hiring\n\nlanded.   Open to a chat?  ')
    expect(d.message).toBe('Your post on hiring landed. Open to a chat?')
    expect(d.status).toBe('draft')
    expect((await message(s.admin, a.id, 'x'.repeat(300))).message).toHaveLength(300)
    await expectCode(message(s.admin, a.id, 'x'.repeat(301)), 'OT422')
    await expectCode(message(s.admin, a.id, '   '), 'OT422')
    await expectCode(message(s.admin, a.id, 'Hi', false, 'robot'), 'OT422')
  })

  it('editing an approved message sends it back for approval, unless an admin approves it', async () => {
    const a = await add(s.admin)
    expect((await message(s.admin, a.id, 'First', true)).status).toBe('approved')
    expect((await message(s.reviewer, a.id, 'Second')).status).toBe('draft')
    expect((await message(s.admin, a.id, 'Third', true)).status).toBe('approved')
  })

  it('a sent message can no longer change', async () => {
    const a = await add(s.admin)
    await message(s.admin, a.id, 'Hi', true)
    await status(s.reviewer, a.id, 'sent')
    await expectCode(message(s.admin, a.id, 'Changed'), 'OT409')
  })
})

describe('status steps and tracker numbers', () => {
  it('sent, replied, interested and their undos move today\'s numbers for the sending ID', async () => {
    const before = await todayLog()
    const a = await add(s.admin)
    await message(s.admin, a.id, 'Hi', true)
    const sent = await status(s.reviewer, a.id, 'sent')
    expect(sent.sent_at).not.toBeNull()
    expect((await todayLog()).sent).toBe(before.sent + 1)

    await status(s.admin, a.id, 'replied')
    expect(await todayLog()).toMatchObject({ sent: before.sent + 1, replies: before.replies + 1, positive: before.positive })
    await status(s.admin, a.id, 'interested')
    expect(await todayLog()).toMatchObject({ replies: before.replies + 1, positive: before.positive + 1 })

    // Undo all the way back: the numbers return to where they were.
    await status(s.admin, a.id, 'sent')
    const back = await status(s.admin, a.id, 'approved')
    expect(back.sent_at).toBeNull()
    expect(back.replied_at).toBeNull()
    expect(await todayLog()).toMatchObject(before)
  })

  it('sent straight to interested counts one reply and one positive', async () => {
    const before = await todayLog()
    const a = await add(s.admin)
    await message(s.admin, a.id, 'Hi', true)
    await status(s.admin, a.id, 'sent')
    await status(s.admin, a.id, 'interested')
    expect(await todayLog()).toMatchObject({ sent: before.sent + 1, replies: before.replies + 1, positive: before.positive + 1 })
  })

  it('without a sending ID nothing is logged', async () => {
    const before = await todayLog()
    const a = await add(s.admin, { outreach: null })
    await message(s.admin, a.id, 'Hi', true)
    await status(s.admin, a.id, 'sent')
    expect(await todayLog()).toMatchObject(before)
  })

  it('a hand-saved day still wins: saving the tracker replaces the totals', async () => {
    const a = await add(s.admin)
    await message(s.admin, a.id, 'Hi', true)
    await status(s.admin, a.id, 'sent')
    const today = new Date().toISOString().slice(0, 10)
    await db.as(s.member, `select public.save_outreach_log($1, $2, 25, 5, 5, 2, 1, 0, 0, '')`, [senderId, today])
    expect((await todayLog()).sent).toBe(25)
    // Undoing after that never goes below zero or breaks positive <= replies.
    await status(s.admin, a.id, 'approved')
    expect((await todayLog()).sent).toBe(24)
  })

  it('refuses steps that skip ahead or go nowhere', async () => {
    const a = await add(s.admin)
    await expectCode(status(s.admin, a.id, 'sent'), 'OT409') // not approved yet
    await expectCode(status(s.admin, a.id, 'approved'), 'OT409') // no message yet
    await expectCode(status(s.admin, a.id, 'replied'), 'OT409')
    await expectCode(status(s.admin, a.id, 'restore'), 'OT409')
    await expectCode(status(s.admin, a.id, 'deleted'), 'OT422')
  })

  it('skip and restore keep the message', async () => {
    const a = await add(s.admin)
    await message(s.admin, a.id, 'Hi')
    expect((await status(s.reviewer, a.id, 'skipped')).status).toBe('skipped')
    const r = await status(s.reviewer, a.id, 'restore')
    expect(r.status).toBe('draft')
    expect(r.message).toBe('Hi')
    const b = await add(s.admin)
    await status(s.admin, b.id, 'skipped')
    expect((await status(s.admin, b.id, 'restore')).status).toBe('new')
  })

  it('the sending ID stays fixed once sent', async () => {
    const a = await add(s.admin)
    await message(s.admin, a.id, 'Hi', true)
    await status(s.admin, a.id, 'sent')
    const [e] = await db.as<Lead>(s.admin, `select * from public.save_linkedin_lead($1, $2, 'Pat', $3, '', '', '', '', 'Signal', null, 'note')`,
      [s.orgId, a.id, a.profile_url])
    expect(e.outreach_id).toBe(senderId)
  })
})

describe('model settings', () => {
  it('start on Gemini; only admins switch them, to model-shaped names', async () => {
    const org = await db.seedOrg('Model Co', 'UTC')
    await db.as(org.admin, `select public.save_linkedin_pitch($1, 'x')`, [org.orgId])
    const [a] = await db.as<{ model: string; read_model: string }>(org.reviewer, `select model, read_model from public.linkedin_settings where organization_id = $1`, [org.orgId])
    expect(a).toEqual({ model: 'gemini-3.6-flash', read_model: 'gemini-3.5-flash-lite' })
    await expectCode(db.as(org.reviewer, `select public.save_linkedin_models($1, 'claude-opus-5-5', 'gemini-3.5-flash-lite')`, [org.orgId]), 'OT403')
    await expectCode(db.as(org.admin, `select public.save_linkedin_models($1, 'gpt-5', 'gemini-3.5-flash-lite')`, [org.orgId]), 'OT422')
    await expectCode(db.as(org.admin, `select public.save_linkedin_models($1, 'gemini-3.6-flash', 'x; drop table')`, [org.orgId]), 'OT422')
    const [b] = await db.as<{ model: string; read_model: string; pitch: string }>(org.admin, `select * from public.save_linkedin_models($1, 'gemini-2.5-pro', 'claude-haiku-5-5')`, [org.orgId])
    expect(b).toMatchObject({ model: 'gemini-2.5-pro', read_model: 'claude-haiku-5-5', pitch: 'x' })
  })
})
