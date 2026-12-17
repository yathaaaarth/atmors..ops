# Scout: leads from Reddit and X

Leads → **Scout** finds people asking for help on Reddit and X ("looking for a video editor", "can anyone recommend an agency"). Gemini scores each post against what your company sells and drafts a first message. A person then reaches out by hand. The **LinkedIn** tab is a placeholder for later. LinkedIn outreach today is Lincoln.

```
laptop: Agent Reach (spare accounts) ─▶ scripts/scout.mjs ──anon key + SCOUT_KEY──▶ scout_pull / scout_push / scout_poll
OPS:    Leads → Scout → Reddit / X  ──session──▶ searches, statuses, Gemini scores (/api/leads/scout/score)
```

- OPS never logs in to Reddit or X and never scrapes from the server. The laptop does the reading with its own logins.
- Nothing is ever posted, liked, commented or sent. Agent Reach is read-only, and people send every message themselves.
- Post text is untrusted. It is shown as plain text only, and links go only to reddit.com / x.com.

## Set up the laptop

1. Install [Agent Reach](https://github.com/Panniantong/Agent-Reach). It needs Python 3.10+, Node and Chrome.
   ```
   powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"   # if `uv` is missing
   uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip
   agent-reach setup
   ```
   Don't install `agent-reach` from PyPI: that package is a different project.
2. Turn on the sources: `agent-reach add reddit` and `agent-reach add twitter`.
3. Log in with **spare accounts**, never the business's main ones: `agent-reach login reddit`, `agent-reach login twitter`. Check with `agent-reach doctor --text`.
4. In OPS → Leads → Scout → Laptop setup, an admin creates the **laptop key**.
5. In this repo's `.env.local` on the laptop:
   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SCOUT_KEY=ssk_...
   ```
6. `npm run scout -- --dry-run` runs the searches and prints counts without sending anything. Then start the real thing with `npm run scout` and leave it running.

Options (env): `SCOUT_INTERVAL` minutes between runs (default 60, min 15), `SCOUT_LIMIT` posts per search (default 20), `SCOUT_PAUSE` seconds between searches (default 8), `SCOUT_TIMEOUT` seconds per search (default 150), `AGENT_REACH_BIN` if `agent-reach` isn't on PATH.

## Using it

- **What Scout looks for**: keyword searches (Reddit and X) and subreddits to watch (Reddit). Write searches the way a buyer asks.
- **Run now** asks the laptop for a run, which it picks up within 30 s.
- Gemini (3.6 Flash, one AI action per 8 posts, feature `scout`) scores new posts while the page is open. It gives each post a fit score (70+ hot, 40–69 maybe, under 40 low), what they need, why, and a first message. Your own edit of a message is never overwritten.
- Work the posts: **New → Saved → Contacted → Replied → Won**, or **Skipped**. "Copy & message" copies the message and opens Reddit's message page or the X profile.
- Scoring needs Settings → Company profile filled in.

## Staying safe

- Use spare accounts and the default pace (hourly runs, a pause between searches).
- Contact people by hand, a handful a day, with personal messages. Many subreddits ban self-promotion in comments.
- X is "experimental" in Agent Reach and may break or flag the account. Reddit is steadier.
