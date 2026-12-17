-- Scout: lead finding on Reddit and X (LinkedIn later). People there post what
-- they need ("looking for a video editor"); Scout finds those posts, Gemini
-- scores each one against what the company sells and drafts a first message,
-- and a person reaches out by hand.
--
--   scout script (laptop, Agent Reach) ──anon key + scout key──▶ scout_pull / scout_push / scout_poll
--   OPS (admins, reviewers) ──session──▶ searches, statuses, AI scores
--
-- * OPS never logs in to Reddit or X and never scrapes from the server: the
--   laptop runs Agent Reach with its own (spare) accounts and pushes posts.
-- * Read-only: nothing here posts, comments or sends a DM.
-- * Post text is untrusted; the UI shows it as plain text only.
-- Tags: LEADS SEC-AUTHZ SEC-SECRETS SEC-INPUT

-- ------------------------------------------------------------------ tables --
create table public.scout_keys (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  key_hash         text not null unique,
  key_hint         text not null default '',
  created_by       uuid references public.profiles (user_id) on delete set null,
  created_at       timestamptz not null default now(),
  last_used_at     timestamptz,
  revoked_at       timestamptz
);
create unique index scout_keys_one_active on public.scout_keys (organization_id) where revoked_at is null;

create table public.scout_state (
  organization_id   uuid primary key references public.organizations (id) on delete cascade,
  last_run_at       timestamptz,
  last_error        text,
  runner            jsonb not null default '{}'::jsonb,   -- {version, reddit: 'ok'|..., x: 'ok'|...}
  run_count         integer not null default 0,
  run_requested_at  timestamptz
);

create table public.scout_searches (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  platform         text not null check (platform in ('reddit', 'x')),
  kind             text not null check (kind in ('search', 'subreddit')),
  query            text not null check (char_length(query) between 2 and 200),
  active           boolean not null default true,
  created_by       uuid references public.profiles (user_id) on delete set null,
  created_at       timestamptz not null default now(),
  last_run_at      timestamptz,
  last_found       integer not null default 0,
  last_error       text,
  check (kind = 'search' or platform = 'reddit'),
  unique (organization_id, platform, kind, query)
);

create table public.scout_leads (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  platform           text not null check (platform in ('reddit', 'x')),
  external_id        text not null check (char_length(external_id) between 1 and 120),
  search_id          uuid references public.scout_searches (id) on delete set null,
  url                text not null default '',
  author             text not null default '',
  community          text not null default '',          -- subreddit (Reddit)
  title              text not null default '',
  body               text not null default '',
  posted_at          timestamptz,
  engagement         jsonb not null default '{}'::jsonb, -- {score, comments, likes, reposts}
  found_at           timestamptz not null default now(),
  -- Gemini's read of the post (null until scored).
  fit                integer check (fit between 0 and 100),
  need               text not null default '',
  why                text not null default '',
  message            text not null default '',
  message_edited     boolean not null default false,
  scored_at          timestamptz,
  score_tries        integer not null default 0,
  -- Where a person has taken it.
  status             text not null default 'new' check (status in ('new', 'saved', 'contacted', 'replied', 'won', 'skipped')),
  status_at          timestamptz,
  status_by          uuid references public.profiles (user_id) on delete set null,
  note               text not null default '',
  unique (organization_id, platform, external_id)
);
create index scout_leads_board_idx on public.scout_leads (organization_id, platform, status, found_at desc);
create index scout_leads_unscored_idx on public.scout_leads (organization_id, found_at) where scored_at is null;

alter table public.scout_keys enable row level security;
alter table public.scout_state enable row level security;
alter table public.scout_searches enable row level security;
alter table public.scout_leads enable row level security;

revoke all on public.scout_keys, public.scout_state, public.scout_searches, public.scout_leads from public, anon, authenticated;
grant select on public.scout_keys, public.scout_state, public.scout_searches, public.scout_leads to authenticated;

-- Key metadata (never the key itself): admins only. The rest: admins and reviewers.
create policy scout_keys_read on public.scout_keys for select to authenticated using (app.is_admin(organization_id));
create policy scout_state_read on public.scout_state for select to authenticated using (app.can_review(organization_id));
create policy scout_searches_read on public.scout_searches for select to authenticated using (app.can_review(organization_id));
create policy scout_leads_read on public.scout_leads for select to authenticated using (app.can_review(organization_id));

-- AI: scoring posts is its own feature in the usage counts.
alter table public.ai_events drop constraint ai_events_feature_check;
alter table public.ai_events add constraint ai_events_feature_check check (feature in ('lincoln', 'content', 'audit', 'image', 'scout'));

create or replace function public.ai_take(p_organization_id uuid, p_feature text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if app.role_in(p_organization_id) is null then perform app.fail('OT403', 'not a member of this company'); end if;
  if p_feature not in ('lincoln', 'content', 'audit', 'scout') then perform app.fail('OT422', 'unknown AI feature'); end if;
  return app.ai_take(p_organization_id, p_feature, auth.uid());
end $$;
revoke execute on function public.ai_take(uuid, text) from public, anon;
grant execute on function public.ai_take(uuid, text) to authenticated;

-- ----------------------------------------------------------------- helpers --
-- Organization for a scout key; fails the same way for unknown and revoked keys.
create or replace function app.scout_key_org(p_key text, p_touch boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then perform app.fail('OT401', 'invalid scout key'); end if;
  select k.organization_id, k.id into v_org, v_id from public.scout_keys k
   where k.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex') and k.revoked_at is null;
  if v_org is null then perform app.fail('OT401', 'invalid scout key'); end if;
  if p_touch then update public.scout_keys set last_used_at = now() where id = v_id; end if;
  return v_org;
end $$;
revoke all on function app.scout_key_org(text, boolean) from public, anon, authenticated;

-- Only links to the platform itself are kept (they are rendered as links).
create or replace function app.scout_url(p text, p_platform text) returns text
language sql immutable set search_path = '' as $$
  select case
    when char_length(btrim(coalesce(p, ''))) > 2000 then ''
    when p_platform = 'reddit' and btrim(p) ~* '^https://([a-z0-9-]+\.)?reddit\.com/[^\s<>"]*$' then btrim(p)
    when p_platform = 'x' and btrim(p) ~* '^https://(www\.|mobile\.)?(x|twitter)\.com/[^\s<>"]*$' then btrim(p)
    else '' end
$$;

-- --------------------------------------------------------- laptop (anon) ---
-- What to search for. Touches the key's last-used time.
create or replace function public.scout_pull(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  v_org := app.scout_key_org(p_key, true);
  return jsonb_build_object('searches', coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'platform', s.platform, 'kind', s.kind, 'query', s.query) order by s.platform, s.created_at)
      from public.scout_searches s where s.organization_id = v_org and s.active), '[]'::jsonb));
end $$;

-- The script's cheap check (every 30 s): is a run asked for? Writes nothing.
create or replace function public.scout_poll(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_state public.scout_state;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then perform app.fail('OT401', 'invalid scout key'); end if;
  select k.organization_id into v_org from public.scout_keys k
   where k.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex') and k.revoked_at is null;
  if v_org is null then perform app.fail('OT401', 'invalid scout key'); end if;
  select * into v_state from public.scout_state where organization_id = v_org;
  return jsonb_build_object('run_requested', v_state.run_requested_at is not null
    and (v_state.last_run_at is null or v_state.run_requested_at > v_state.last_run_at));
end $$;

-- One run's results: {runner: {version, reddit, x, error}, results: [{search_id,
-- ok, error, items: [{external_id, url, author, community, title, body,
-- posted_at, engagement}]}]}. New posts are added; ones already here are left
-- as they are (their status and notes stay). Returns how many were new.
create or replace function public.scout_push(p_key text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid; v_state public.scout_state; v_res jsonb; v_search public.scout_searches;
  v_items jsonb; v_new int; v_total int := 0;
begin
  v_org := app.scout_key_org(p_key, true);
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then perform app.fail('OT422', 'payload must be an object'); end if;
  if octet_length(p_payload::text) > 4 * 1024 * 1024 then perform app.fail('OT422', 'payload too large'); end if;
  if jsonb_typeof(coalesce(p_payload -> 'results', '[]')) <> 'array' then perform app.fail('OT422', 'results must be a list'); end if;
  if jsonb_array_length(coalesce(p_payload -> 'results', '[]')) > 100 then perform app.fail('OT422', 'too many results'); end if;

  perform pg_advisory_xact_lock(hashtext('scout:' || v_org::text));
  select * into v_state from public.scout_state where organization_id = v_org for update;
  if v_state.last_run_at > now() - interval '10 seconds' then perform app.fail('OT409', 'too soon: push at most every 10 seconds'); end if;

  for v_res in select r from jsonb_array_elements(coalesce(p_payload -> 'results', '[]')) r where jsonb_typeof(r) = 'object' loop
    select * into v_search from public.scout_searches
     where organization_id = v_org and id::text = (v_res ->> 'search_id');
    continue when not found; -- deleted since the pull
    v_items := case when jsonb_typeof(v_res -> 'items') = 'array' then v_res -> 'items' else '[]'::jsonb end;
    if jsonb_array_length(v_items) > 200 then perform app.fail('OT422', 'too many items in one search'); end if;

    with ins as (
      insert into public.scout_leads (organization_id, platform, external_id, search_id, url, author, community,
                                      title, body, posted_at, engagement)
      select distinct on (app.clean(x ->> 'external_id', 120))
             v_org, v_search.platform, app.clean(x ->> 'external_id', 120), v_search.id,
             app.scout_url(x ->> 'url', v_search.platform),
             app.clean(regexp_replace(coalesce(x ->> 'author', ''), '^(u/|@)', ''), 80),
             app.clean(regexp_replace(coalesce(x ->> 'community', ''), '^r/', ''), 80),
             app.clean(x ->> 'title', 400), left(coalesce(x ->> 'body', ''), 8000),
             app.harvey_ts(x ->> 'posted_at'),
             (select coalesce(jsonb_object_agg(k, (x -> 'engagement' ->> k)::numeric), '{}'::jsonb)
                from unnest(array['score', 'comments', 'likes', 'reposts']) k
               where jsonb_typeof(x -> 'engagement' -> k) = 'number')
        from jsonb_array_elements(v_items) x
       where jsonb_typeof(x) = 'object'
         and char_length(app.clean(x ->> 'external_id', 120)) >= 1
         and (char_length(btrim(coalesce(x ->> 'title', ''))) > 0 or char_length(btrim(coalesce(x ->> 'body', ''))) > 0)
      on conflict (organization_id, platform, external_id) do nothing
      returning 1)
    select count(*)::int into v_new from ins;
    v_total := v_total + v_new;

    update public.scout_searches set last_run_at = now(), last_found = v_new,
           last_error = case when coalesce(v_res ->> 'ok', 'true') = 'false' then nullif(app.clean(v_res ->> 'error', 300), '') end
     where id = v_search.id;
  end loop;

  insert into public.scout_state as s (organization_id, last_run_at, last_error, runner, run_count)
  values (v_org, now(), nullif(app.clean(p_payload #>> '{runner,error}', 500), ''),
          case when jsonb_typeof(p_payload -> 'runner') = 'object' and octet_length((p_payload -> 'runner')::text) <= 4096
               then p_payload -> 'runner' else '{}'::jsonb end, 1)
  on conflict (organization_id) do update set
    last_run_at = excluded.last_run_at, last_error = excluded.last_error, runner = excluded.runner, run_count = s.run_count + 1;

  return jsonb_build_object('new', v_total);
end $$;

-- ------------------------------------------------------------ people (OPS) --
create or replace function public.create_scout_key(p_organization_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_key text; v_id uuid;
begin
  perform app.require_admin(p_organization_id);
  update public.scout_keys set revoked_at = now() where organization_id = p_organization_id and revoked_at is null;
  v_key := 'ssk_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.scout_keys (organization_id, key_hash, key_hint, created_by)
  values (p_organization_id, encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), right(v_key, 4), auth.uid())
  returning id into v_id;
  perform app.audit(p_organization_id, 'scout_key.created', 'scout_key', v_id);
  return v_key;
end $$;

create or replace function public.revoke_scout_key(p_organization_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform app.require_admin(p_organization_id);
  update public.scout_keys set revoked_at = now()
   where organization_id = p_organization_id and revoked_at is null returning id into v_id;
  if v_id is null then perform app.fail('OT404', 'no active scout key'); end if;
  perform app.audit(p_organization_id, 'scout_key.revoked', 'scout_key', v_id);
end $$;

-- "Run now": leaves a request the laptop picks up within 30 s. At most one per 10 s.
create or replace function public.request_scout_run(p_organization_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_state public.scout_state;
begin
  if not app.can_review(p_organization_id) then perform app.fail('OT403', 'admins and reviewers only'); end if;
  select * into v_state from public.scout_state where organization_id = p_organization_id for update;
  if not found then perform app.fail('OT404', 'the Scout laptop has not connected yet'); end if;
  if v_state.run_requested_at is null or v_state.run_requested_at < now() - interval '10 seconds' then
    update public.scout_state set run_requested_at = now() where organization_id = p_organization_id returning * into v_state;
  end if;
  return jsonb_build_object('requested_at', v_state.run_requested_at, 'last_run_at', v_state.last_run_at);
end $$;

-- Add a search: a keyword search (Reddit or X) or a subreddit to watch (Reddit).
create or replace function public.add_scout_search(p_organization_id uuid, p_platform text, p_kind text, p_query text) returns public.scout_searches
language plpgsql security definer set search_path = '' as $$
declare v_q text; r public.scout_searches;
begin
  if not app.can_review(p_organization_id) then perform app.fail('OT403', 'admins and reviewers only'); end if;
  if p_platform not in ('reddit', 'x') then perform app.fail('OT422', 'unknown platform'); end if;
  if p_kind not in ('search', 'subreddit') or (p_kind = 'subreddit' and p_platform <> 'reddit') then perform app.fail('OT422', 'unknown search type'); end if;
  v_q := regexp_replace(btrim(coalesce(p_query, '')), '\s+', ' ', 'g');
  if p_kind = 'subreddit' then
    v_q := regexp_replace(v_q, '^(https?://(www\.)?reddit\.com)?/?r/', '', 'i');
    v_q := regexp_replace(v_q, '/+$', '');
    if v_q !~ '^[A-Za-z0-9_]{2,40}$' then perform app.fail('OT422', 'a subreddit name is letters, numbers and _ only, like smallbusiness'); end if;
  end if;
  if char_length(v_q) not between 2 and 200 then perform app.fail('OT422', 'a search is 2 to 200 characters'); end if;
  if (select count(*) from public.scout_searches where organization_id = p_organization_id and platform = p_platform) >= 40 then
    perform app.fail('OT422', 'at most 40 searches per platform: remove some first');
  end if;
  if exists (select 1 from public.scout_searches where organization_id = p_organization_id and platform = p_platform
                and kind = p_kind and lower(query) = lower(v_q)) then
    perform app.fail('OT409', 'that search is already on the list');
  end if;
  insert into public.scout_searches (organization_id, platform, kind, query, created_by)
  values (p_organization_id, p_platform, p_kind, v_q, auth.uid()) returning * into r;
  return r;
end $$;

create or replace function public.set_scout_search(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.scout_searches where id = p_id;
  if v_org is null or not app.can_review(v_org) then perform app.fail('OT404', 'search not found'); end if;
  update public.scout_searches set active = coalesce(p_active, true) where id = p_id;
end $$;

-- Removing a search keeps the posts it found.
create or replace function public.delete_scout_search(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.scout_searches where id = p_id;
  if v_org is null or not app.can_review(v_org) then perform app.fail('OT404', 'search not found'); end if;
  delete from public.scout_searches where id = p_id;
end $$;

-- Move one or more posts along: saved, contacted, replied, won, skipped (or back to new).
create or replace function public.set_scout_status(p_ids uuid[], p_status text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if p_status not in ('new', 'saved', 'contacted', 'replied', 'won', 'skipped') then perform app.fail('OT422', 'unknown status'); end if;
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  if cardinality(p_ids) > 500 then perform app.fail('OT422', 'at most 500 at a time'); end if;
  update public.scout_leads set status = p_status, status_at = now(), status_by = auth.uid()
   where id = any (p_ids) and app.can_review(organization_id) and status <> p_status;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- A person's own edit of the message, and/or a private note.
create or replace function public.save_scout_lead(p_id uuid, p_message text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.scout_leads where id = p_id;
  if v_org is null or not app.can_review(v_org) then perform app.fail('OT404', 'post not found'); end if;
  update public.scout_leads set
    message = case when p_message is null then message else left(btrim(p_message), 2000) end,
    message_edited = case when p_message is null then message_edited else true end,
    note = case when p_note is null then note else left(btrim(p_note), 2000) end
   where id = p_id;
end $$;

-- Gemini's scores for a batch (from OPS's server, on the caller's session):
-- [{id, fit, need, why, message}]. A failed batch only counts a try, so a post
-- Gemini can't read stops being retried after 3 goes.
create or replace function public.save_scout_scores(p_organization_id uuid, p_scores jsonb, p_failed uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n int := 0;
begin
  if not app.can_review(p_organization_id) then perform app.fail('OT403', 'admins and reviewers only'); end if;
  if p_scores is not null and jsonb_typeof(p_scores) = 'array' then
    if jsonb_array_length(p_scores) > 50 then perform app.fail('OT422', 'too many scores'); end if;
    update public.scout_leads l set
      fit = least(greatest(round((x ->> 'fit')::numeric), 0), 100)::int,
      need = app.clean(x ->> 'need', 300), why = app.clean(x ->> 'why', 600),
      message = case when l.message_edited then l.message else app.clean(x ->> 'message', 2000) end,
      scored_at = now(), score_tries = l.score_tries + 1
      from jsonb_array_elements(p_scores) x
     where jsonb_typeof(x) = 'object' and jsonb_typeof(x -> 'fit') = 'number'
       and l.organization_id = p_organization_id and l.id::text = x ->> 'id';
    get diagnostics v_n = row_count;
  end if;
  if p_failed is not null and cardinality(p_failed) > 0 then
    update public.scout_leads set score_tries = score_tries + 1
     where organization_id = p_organization_id and id = any (p_failed) and scored_at is null;
  end if;
  return v_n;
end $$;

revoke execute on function
  public.scout_pull(text), public.scout_poll(text), public.scout_push(text, jsonb),
  public.create_scout_key(uuid), public.revoke_scout_key(uuid), public.request_scout_run(uuid),
  public.add_scout_search(uuid, text, text, text), public.set_scout_search(uuid, boolean), public.delete_scout_search(uuid),
  public.set_scout_status(uuid[], text), public.save_scout_lead(uuid, text, text), public.save_scout_scores(uuid, jsonb, uuid[])
from public, anon, authenticated;
-- The laptop script has no user session: anon key + the scout key.
grant execute on function public.scout_pull(text), public.scout_poll(text), public.scout_push(text, jsonb) to anon;
grant execute on function public.create_scout_key(uuid), public.revoke_scout_key(uuid), public.request_scout_run(uuid),
  public.add_scout_search(uuid, text, text, text), public.set_scout_search(uuid, boolean), public.delete_scout_search(uuid),
  public.set_scout_status(uuid[], text), public.save_scout_lead(uuid, text, text), public.save_scout_scores(uuid, jsonb, uuid[])
  to authenticated;
