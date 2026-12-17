// Pure helpers for scripts/scout.mjs (kept separate so tests can import them):
// build the Agent Reach command for a search, and turn whatever it prints into
// OPS's post shape. Agent Reach prints one JSON envelope per command
// ({ok, result, error}); the per-post fields come from upstream tools and
// differ between versions, so every field is looked for under several names,
// on the item and on its `raw` payload.  Tags: LEADS SEC-INPUT
import { createHash } from 'node:crypto'

export const DEFAULT_LIMIT = 20

/** argv for one search (no shell: each argument is passed as-is). */
export function commandFor(search, limit = DEFAULT_LIMIT) {
  const n = String(Math.max(1, Math.min(50, Number(limit) || DEFAULT_LIMIT)))
  if (search.platform === 'reddit' && search.kind === 'subreddit') return ['reddit', 'subreddit', search.query, '--limit', n]
  if (search.platform === 'reddit') return ['reddit', 'search', search.query, '--limit', n]
  // X search through Agent Reach finds nothing for "quoted phrases": search the words.
  if (search.platform === 'x') return ['twitter', 'search', search.query.replace(/["“”]/g, ' ').replace(/\s+/g, ' ').trim(), '--limit', n]
  throw new Error(`unknown search ${search.platform}/${search.kind}`)
}

/** Agent Reach's stdout → {ok, items, error}. Never throws. */
export function parseEnvelope(stdout) {
  const text = String(stdout ?? '').trim()
  let env = null
  try { env = JSON.parse(text) } catch {
    // Some versions print a log line first: take the last JSON object.
    const start = text.lastIndexOf('\n{')
    if (start >= 0) { try { env = JSON.parse(text.slice(start + 1)) } catch { /* below */ } }
  }
  if (!env || typeof env !== 'object') return { ok: false, items: [], error: 'Agent Reach printed something that isn’t JSON' }
  if (env.ok === false) {
    const e = env.error ?? {}
    // "Finished but returned no items" just means nothing matched: not a failure.
    if (typeof e.message === 'string' && /returned no items/i.test(e.message)) return { ok: true, items: [], error: null }
    const msg = [e.code, e.message, e.hint].filter((x) => typeof x === 'string' && x).join(': ')
    return { ok: false, items: [], error: (msg || 'Agent Reach reported an error').slice(0, 300) }
  }
  return { ok: true, items: findItems(env.result ?? env), error: null }
}

/** The list of posts, wherever the result keeps it. */
export function findItems(result, depth = 0) {
  if (Array.isArray(result)) return result.filter((x) => x && typeof x === 'object')
  if (!result || typeof result !== 'object' || depth > 3) return []
  for (const k of ['items', 'posts', 'results', 'tweets', 'data', 'children', 'entries']) {
    const found = findItems(result[k], depth + 1)
    if (found.length) return found
  }
  // A single post (e.g. one tweet) rather than a list.
  return pick(result, ['text', 'title', 'selftext', 'full_text']) ? [result] : []
}

const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : undefined)

/** First non-empty value for any of the names, on the item, then on item.raw / item.data. */
function pick(item, names, as = str) {
  const layers = [item, item?.raw, item?.data, item?.raw?.data, item?.legacy, item?.raw?.legacy]
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue
    for (const name of names) {
      const path = name.split('.')
      let v = layer
      for (const p of path) v = v && typeof v === 'object' ? v[p] : undefined
      const out = as(v)
      if (out !== '' && out !== undefined) return out
    }
  }
  return as === str ? '' : undefined
}

function toIso(v) {
  if (v === undefined || v === null || v === '') return ''
  const n = num(v)
  if (n !== undefined) {
    const ms = n > 1e12 ? n : n * 1000 // seconds or milliseconds
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? '' : d.toISOString()
  }
  const d = new Date(String(v))
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

function redditUrl(item) {
  const u = pick(item, ['url', 'permalink', 'link', 'post_url'])
  if (/^https?:\/\/([a-z0-9-]+\.)?reddit\.com\//i.test(u)) return u.replace(/^http:/i, 'https:')
  const perma = pick(item, ['permalink'])
  if (perma.startsWith('/r/')) return `https://www.reddit.com${perma}`
  const u2 = pick(item, ['permalink', 'link'])
  return /^\/r\//.test(u2) ? `https://www.reddit.com${u2}` : ''
}

function tweetUrl(item, id, author) {
  const u = pick(item, ['url', 'link', 'tweet_url', 'permalink'])
  if (/^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com\//i.test(u)) return u.replace(/^http:/i, 'https:')
  if (id && /^\d+$/.test(id)) return author ? `https://x.com/${author}/status/${id}` : `https://x.com/i/status/${id}`
  return ''
}

const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 32)

/** One Agent Reach item → OPS's post shape, or null when there's nothing to show. */
export function normalize(item, platform) {
  if (!item || typeof item !== 'object') return null
  const title = pick(item, ['title', 'link_title'])
  let body = pick(item, ['selftext', 'full_text', 'text', 'body', 'content', 'description'])
  if (body && body === title) body = ''
  if (!title && !body) return null
  const author = pick(item, ['author', 'username', 'screen_name', 'user.screen_name', 'user.username', 'author.username', 'author.name', 'user.name', 'core.user_results.result.legacy.screen_name'])
    .replace(/^(u\/|@)/, '')
  let id = pick(item, platform === 'x' ? ['id_str', 'rest_id', 'tweet_id', 'id'] : ['id', 'post_id', 'name'])
  if (platform === 'reddit') id = id.replace(/^t3_/, '')
  const url = platform === 'reddit' ? redditUrl(item) : tweetUrl(item, id, author)
  if (!id) {
    const m = platform === 'reddit' ? url.match(/\/comments\/([a-z0-9]+)/i) : url.match(/\/status\/(\d+)/)
    id = m ? m[1] : hash(`${author}\n${title}\n${body}`)
  }
  const community = platform === 'reddit' ? pick(item, ['subreddit', 'subreddit_name_prefixed', 'community']).replace(/^r\//, '') : ''
  const engagement = {}
  const add = (k, names) => { const v = pick(item, names, num); if (v !== undefined) engagement[k] = v }
  if (platform === 'reddit') { add('score', ['score', 'ups', 'upvotes']); add('comments', ['num_comments', 'comments', 'comment_count']) }
  else { add('likes', ['favorite_count', 'likes', 'like_count']); add('reposts', ['retweet_count', 'retweets', 'repost_count']); add('comments', ['reply_count', 'replies']) }
  return {
    external_id: String(id).slice(0, 120),
    url,
    author: author.slice(0, 80),
    community: community.slice(0, 80),
    title: title.slice(0, 400),
    body: body.slice(0, 8000),
    posted_at: toIso(pick(item, ['created_utc', 'created_at', 'created', 'time', 'date', 'timestamp'], (v) => v ?? undefined)),
    engagement,
  }
}
