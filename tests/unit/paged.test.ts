// fetchAll reads past the API's 1000-row cap (Lincoln boards of 20,000+).  Tags: LEADS
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { fetchAll, API_PAGE_ROWS } = await import('@/lib/supabase/paged')

/** A fake API that, like PostgREST, never returns more than 1000 rows. */
function table(total: number) {
  const rows = Array.from({ length: total }, (_, i) => i)
  const calls: [number, number][] = []
  const page = (from: number, to: number) => {
    calls.push([from, to])
    const end = Math.min(to + 1, from + API_PAGE_ROWS)
    return Promise.resolve({ data: rows.slice(from, end), error: null })
  }
  return { rows, calls, page }
}

describe('fetchAll', () => {
  it.each([0, 1, 999, 1000, 1001, 4000, 4001, 25_000, 25_123])('returns all %i rows in order', async (total) => {
    const t = table(total)
    expect(await fetchAll(t.page, 100_000)).toEqual(t.rows)
  })

  it('stops at the cap', async () => {
    const t = table(30_000)
    const got = await fetchAll(t.page, 25_500)
    expect(got).toEqual(t.rows.slice(0, 25_500))
    expect(Math.max(...t.calls.map(([, to]) => to))).toBe(25_499)
  })

  it('does not ask far past the end', async () => {
    const t = table(1500)
    await fetchAll(t.page, 100_000)
    expect(t.calls.length).toBeLessThanOrEqual(4)
  })

  it('throws instead of returning part of the list', async () => {
    const page = (from: number) => Promise.resolve(from === 2000
      ? { data: null, error: { message: 'boom' } }
      : { data: Array.from({ length: API_PAGE_ROWS }, () => 1), error: null })
    await expect(fetchAll(page, 10_000)).rejects.toThrow('boom')
  })
})
