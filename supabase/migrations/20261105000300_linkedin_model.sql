-- Which Claude model Lincoln uses to read pasted pages and write notes.
-- Admins switch it on the Lincoln page. Starts on Haiku (the cheapest).
-- Tags: LEADS SEC-AUTHZ
alter table public.linkedin_settings
  add column model text not null default 'claude-haiku-5-5'
  check (model in ('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'));

create or replace function public.save_linkedin_model(p_organization_id uuid, p_model text) returns public.linkedin_settings
language plpgsql security definer set search_path = '' as $$
declare s public.linkedin_settings;
begin
  perform app.require_admin(p_organization_id);
  if p_model is null or p_model not in ('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5') then
    perform app.fail('OT422', 'unknown model');
  end if;
  insert into public.linkedin_settings (organization_id, model, updated_by)
  values (p_organization_id, p_model, auth.uid())
  on conflict (organization_id) do update set model = excluded.model, updated_by = excluded.updated_by, updated_at = now()
  returning * into s;
  perform app.audit(p_organization_id, 'linkedin_model.updated', 'linkedin_settings', null, jsonb_build_object('model', p_model));
  return s;
end $$;
revoke execute on function public.save_linkedin_model(uuid, text) from public, anon, authenticated;
grant execute on function public.save_linkedin_model(uuid, text) to authenticated;
