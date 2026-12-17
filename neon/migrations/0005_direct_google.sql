begin;
create table public.eviroot_sessions (
  digest text primary key, owner_id text not null, profile jsonb not null,
  expires_at timestamptz not null default now()+interval '7 days'
);
create index on public.eviroot_sessions(expires_at);
alter table public.eviroot_sessions enable row level security;
revoke all on public.eviroot_sessions from public,anonymous,authenticated;
create function public.eviroot_owner() returns text language sql stable as
$$select nullif(current_setting('eviroot.owner',true),'')$$;
do $$
declare t text;
begin
foreach t in array array['workspaces','run_metadata','bundle_versions','published_reports','account_limits','account_daily_usage','execution_usage'] loop
  execute format('create policy eviroot_scope on public.%I as restrictive for all to authenticated using (owner_id=public.eviroot_owner()) with check (owner_id=public.eviroot_owner())',t);
  execute format('create policy eviroot_read on public.%I for select to authenticated using (owner_id=public.eviroot_owner())',t);
  if t in ('workspaces','run_metadata','bundle_versions','published_reports') then
    execute format('create policy eviroot_write on public.%I for insert to authenticated with check (owner_id=public.eviroot_owner())',t);
    execute format('revoke update, delete on public.%I from authenticated',t);
  end if;
end loop;
end $$;
grant select on public.execution_usage to authenticated;
revoke all on public.profiles from authenticated;
create or replace function public.ai_google_identity(p_owner text) returns text
language sql stable security invoker set search_path = pg_catalog, public
as $$ select p_owner where p_owner ~ '^[0-9a-f]{64}$' $$;
create or replace view public.my_account_usage
with (security_invoker = true)
as
select
  limits.owner_id,
  limits.storage_limit_bytes,
  limits.bundle_limit_bytes,
  limits.version_limit,
  limits.report_limit,
  limits.daily_cloud_write_limit,
  limits.daily_hosted_run_limit,
  limits.created_at,
  coalesce(bundle_usage.bytes, 0) + coalesce(report_usage.bytes, 0) as storage_used_bytes,
  coalesce(bundle_usage.items, 0)::integer as bundle_versions,
  coalesce(report_usage.items, 0)::integer as published_reports,
  coalesce(daily.cloud_writes, 0) as cloud_writes_today,
  coalesce(hosted.runs_count, 0) as hosted_runs_today
from public.account_limits limits
left join lateral (
  select sum(object_size) as bytes, count(*) as items
  from public.bundle_versions
  where owner_id = limits.owner_id
) bundle_usage on true
left join lateral (
  select sum(object_size) as bytes, count(*) as items
  from public.published_reports
  where owner_id = limits.owner_id
) report_usage on true
left join public.account_daily_usage daily
  on daily.owner_id = limits.owner_id and daily.usage_date = current_date
left join public.execution_usage hosted
  on hosted.owner_id = limits.owner_id and hosted.usage_date = current_date
where limits.owner_id = (select public.eviroot_owner());
commit;
