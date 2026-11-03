# Lincoln — LinkedIn outreach (Leads → Lincoln)

Lincoln is phase 1 of the LinkedIn playbook: Claude writes the note, a person sends it by
hand. OPS never logs in to LinkedIn and never sends anything, so there is no
risk to the LinkedIn account beyond normal use.

## Flow

1. **Add prospect**: name, profile link, company, headline, buying signal,
   their About text and 1–3 recent posts (copied from LinkedIn), and the
   sending ID (from Outreach → IDs).
2. **Write with Lincoln**: Claude (the model picked in Lincoln settings, low effort) drafts a
   connection note under 300 characters from the pitch and the prospect's
   details. If the note is too long, opens with "I noticed…" or has a link,
   Claude is asked to fix it (at most twice). You can also write or edit it by hand.
3. **Approve** (admins). Editing an approved note sends it back for approval,
   unless an admin uses "Save and approve".
4. **Copy note and open LinkedIn**: copies the note and opens their profile.
   On LinkedIn: Connect → Add a note → paste → Send. Back in OPS press **Mark sent**.
5. When they answer: **They replied** or **Interested**.

Mark sent / replied / interested add 1 to that day's numbers for the sending ID
in Outreach (sent, replies, positive). Every step has an undo that takes it back
off. Saving the day by hand in Outreach still replaces the totals.

Pace: the page warns at 20 sent from one ID in a day (the playbook's safe limit
is 20–30).

## Paste from Sales Navigator (up to 25 at once)

1. In Sales Navigator open a search or lead list and scroll to the bottom so all
   25 people load. Press Ctrl+A, then Ctrl+C.
2. Lincoln → **Paste from Sales Navigator** → click the box → Ctrl+V. The copied
   HTML is parsed into a detached document (never shown, nothing in it runs) only
   to keep the profile links.
3. **Find people**: Claude lists the people on the page (name, title, company,
   profile link, signal badges). It only fills a fixed shape, and each person is
   re-checked (LinkedIn link, lengths, at most 25). People already in Lincoln are
   marked and left unticked.
4. Pick the sending ID, untick anyone, **Add**. Lincoln then writes every note
   (three at a time, with a progress count); keep the dialog open about a minute.
   Anything left unwritten waits under To write, where **Write all** finishes it.

Adding one prospect by hand also has Lincoln write the note straight away.
Sales Navigator links (`/sales/lead/…`) keep their case (their ids are
case-sensitive); `/in/` links are lower-cased so each person is matched once.

## Model

Lincoln settings → **Who writes the notes**: Haiku 5.5 (default, cheapest),
Sonnet 5.5 or Opus 5.5. The same model reads pasted Sales Navigator pages.
Admins switch it; it applies to the next note. Every model needs Anthropic API
credit (rough costs per note: Haiku ≈ $0.0005, Sonnet ≈ $0.007, Opus ≈ $0.015).

## Who can do what

| | Admin | Reviewer | Member |
|---|---|---|---|
| See the list | yes | yes | no |
| Add / edit prospects, write notes, mark sent / replied, skip | yes | yes | no |
| Approve, delete, set the pitch | yes | no | no |

## Setup

- Vercel → Settings → Environment Variables: `ANTHROPIC_API_KEY` (from
  console.anthropic.com → API keys), then redeploy. Without it the page works,
  but notes are written by hand.
- Leads → Lincoln: an admin fills in **What you offer** (the pitch).

## Safety

- The API key lives only in Vercel; it is never stored in the database or sent
  to the browser.
- Profile text is copied from LinkedIn and treated as untrusted: it goes to
  Claude inside a `<prospect>` block marked as data, and is shown back as plain
  text only (no HTML, markdown or auto-linking). Prospect details are never
  logged.
- Profile links must be `https://…linkedin.com/…` (checked in the browser and
  again in the database), stored in one spelling, and each person can be on the
  list once.
- Tables are read-only for signed-in users (RLS: admins and reviewers of the
  organization); every change goes through the `*_linkedin_*` database functions.

Migrations: `20261105000100_linkedin_outreach.sql`, `20261105000200_linkedin_url_case.sql`, `20261105000300_linkedin_model.sql`.
