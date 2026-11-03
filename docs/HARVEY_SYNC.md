# Harvey → Atomos OPS sync

Harvey (the cold-email agent) runs on the founder's Windows laptop and can't move
to Vercel. OPS can't reach the laptop, and the laptop is never exposed to the
internet. A small script, `scripts/harvey-sync.mjs`, runs **on the laptop** next to
Harvey and bridges the two through Supabase:

```
Harvey (laptop) ── harvey-sync, every ~2 min ──▶ Supabase RPCs ◀── Atomos OPS (Vercel)
  harvey.db (read-only) → pushes a snapshot         Leads pages read the mirror (RLS)
  dashboard API ← applies queued decisions, acks     Approve / Edit / Reject → queued decision
```

Each cycle the script:

1. pulls decisions admins queued in OPS (approve / reject / edit),
2. applies them through Harvey's local dashboard (`127.0.0.1:5555`) and acks each one
   (`applied`, or `failed` with Harvey's reason, e.g. "already sent"),
3. reads Harvey's SQLite file **read-only** and pushes a snapshot of companies,
   founders, signals, emails and reply threads.

Harvey stays the source of truth: a draft shows as approved or sent in OPS only after
Harvey's next push says so. Until then OPS shows "waiting for Harvey…". Decisions
Harvey hasn't picked up after 24 h show as stale.

Why SQLite and not only the HTTP API: Harvey's list endpoints are capped (200
prospects, 25 sent emails, 100 conversations), so a full snapshot built from them
would make OPS delete older rows. The database file is opened read-only; the API is
used for status and for applying decisions.

## One-time setup

1. **Create a sync key.** In OPS go to **Settings → Harvey → Create sync key** (admins
   only). Copy it now: it is shown once. OPS stores only its SHA-256 hash.
2. **On the laptop**, in a checkout of this repo (Node **22.5+**; check with `node -v`):

   ```powershell
   npm ci
   copy .env.example .env.local
   ```

   Fill in `.env.local` (git-ignored):

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | the project URL (`https://….supabase.co`) |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the **anon / publishable** key. Never the service-role key. |
   | `HARVEY_SYNC_KEY` | the key from step 1 (`hsk_…`) |
   | `HARVEY_DIR` | Harvey's folder (default `C:\Users\Acer\harvey`) |
   | `HARVEY_URL` | Harvey's dashboard (default `http://127.0.0.1:5555`; must be loopback) |
   | `HARVEY_SYNC_INTERVAL` | seconds between syncs (default 120, minimum 30) |

3. **Check it can read Harvey** (contacts nothing):

   ```powershell
   npm run harvey:sync -- --dry-run
   ```

## Running it

In two terminals on the laptop:

```powershell
harvey dashboard        # Harvey's local API; the sync applies decisions through it
npm run harvey:sync     # syncs every 2 minutes; leave it running
```

Other modes:

* `npm run harvey:sync -- --once`: one cycle, then exit (handy for Task Scheduler).
* `npm run harvey:sync -- --full`: resend every row, e.g. after OPS data was reset.

To start it at log-on, create a Windows Task Scheduler task that runs
`npm run harvey:sync` in the repo folder "At log on".

The script logs counts only, for example:

```
[harvey-sync 10:02:11] pushed companies 39 (2 changed), prospects 12 (1 changed), outbox 30 (3 changed), conversations 4 (0 changed)
[harvey-sync 10:02:11] decisions: 2 applied, 0 refused by Harvey
```

## What it may and may not do

* Reads `<HARVEY_DIR>/data/harvey.db` with a read-only connection. Never writes to it.
* Reads the dashboard token from `<HARVEY_DIR>/data/dashboard-token` at runtime. The
  token is never logged or printed, and is sent only to `127.0.0.1`.
* Calls Harvey only for `GET /api/harvey/status` and the three decision endpoints:
  `POST /api/outbox/{id}/approve`, `/reject` and `/edit`. It never starts or stops
  Harvey, changes settings or sending mode, or triggers discovery.
* If Harvey refuses an edit, an approve queued after it is skipped (and marked failed),
  so the original text is never sent by mistake.
* Keeps row fingerprints (hashes only) in `.harvey-sync/state.json` (git-ignored) so
  unchanged rows aren't re-sent. Delete it, or use `--full`, to resend everything.

## Troubleshooting

| You see | Do this |
|---|---|
| "Start `harvey dashboard` first" | Run `harvey dashboard`. Data still syncs; decisions wait until it's up. |
| "Harvey refused the dashboard token" | Restart `harvey dashboard`; the sync reads the new token on its next cycle. |
| "OPS rejected the sync key" | The key was revoked or replaced. Create a new one in Settings → Harvey, update `.env.local`, restart the sync. |
| "Could not reach OPS (Supabase)" | Check the internet connection and `NEXT_PUBLIC_SUPABASE_URL`. |
| "Not configured: …" | Fix the listed `.env.local` values. |
| OPS banner amber (> 10 min) or red (> 1 h) | The sync isn't running or can't reach Supabase. Check the sync terminal. |
| A decision says "Harvey refused: …" | That is Harvey's own reason (already sent, or its content gate blocked an edit). Edit again or handle it in Harvey. |
| A decision shows as stale | Harvey hasn't applied it for 24 h because the dashboard or the sync was off. Start both. |
| Rows look out of date after an OPS reset | `npm run harvey:sync -- --once --full` |

## Who sees what, and booked meetings

* Leads (prospects' names, emails, threads) is visible to **admins and reviewers** only.
  Plain members don't see the nav entry and the database refuses them.
* Booked meetings come from Calendly automatically (see `docs/MEETINGS.md`): Harvey's
  are tagged **Booked by Harvey** and also show on the lead and its conversation.

## Security summary

* The sync key is org-scoped, shown once, stored as SHA-256 only, and revocable in
  Settings → Harvey. Creating a new key revokes the old one.
* The script uses the **anon** key plus the sync key. The anon role can call only
  `harvey_sync_push`, `harvey_sync_pull` and `harvey_sync_ack`; each hashes the key,
  resolves the organization and rejects anything else. No service-role key on the laptop.
* Pushes are capped (6 MB, row counts per table, at most one every 15 s). Text fields are
  length-limited and only `http(s)` links are kept.
* Email bodies and replies are untrusted. OPS renders them as plain text only: no HTML,
  no markdown, no auto-linking.
* Admins get one alert per batch of new drafts and one per interested / escalated reply
  (deduplicated, no names or emails in the alert text).

## Sync now

**Leads → Sync now** (admins and reviewers) asks the laptop for a fresh snapshot.
OPS can't reach the laptop, so it leaves a request; between its 2-minute syncs the
script checks OPS every 10 seconds (`harvey_sync_poll`, a read-only call) and syncs
at once when Sync now was pressed or a new approve / reject / edit is waiting. The
page updates within about 15 seconds. If the laptop is asleep, off or offline, OPS
says so after 45 seconds and keeps showing the last snapshot. The request only asks
for a sync: it never starts, stops or changes Harvey.
