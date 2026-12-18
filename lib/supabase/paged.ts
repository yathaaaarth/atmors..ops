// Read every row of a query, past the API's row cap. Supabase (PostgREST)
// returns at most `max_rows` rows per request (1000 by default, locally and in
// the hosted dashboard), and silently drops the rest; .limit() above that does
// nothing. This asks for the rows 1000 at a time, a few pages at once.
// `page` must build a fresh, stably ordered query for each call (a query can
// only be sent once).  Tags: LEADS
import 'server-only'

export const API_PAGE_ROWS = 1000
const AT_ONCE = 4

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

export async function fetchAll<T>(page: (from: number, to: number) => Page<T>, max: number): Promise<T[]> {
  const out: T[] = []
  for (let start = 0; start < max; start += API_PAGE_ROWS * AT_ONCE) {
    const froms = Array.from({ length: AT_ONCE }, (_, i) => start + i * API_PAGE_ROWS).filter((f) => f < max)
    const results = await Promise.all(froms.map((f) => page(f, Math.min(f + API_PAGE_ROWS, max) - 1)))
    for (const { data, error } of results) {
      if (error) throw new Error(error.message)
      const rows = data ?? []
      out.push(...rows)
      if (rows.length < API_PAGE_ROWS) return out
    }
  }
  return out
}
