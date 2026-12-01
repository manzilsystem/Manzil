-- Push delivery observability (L10): one row per notification the send-push Edge Function handled.
-- Until now a failed delivery was invisible by design: the trigger swallows errors and the only
-- trace was net._http_response, which nothing reads. This table is written ONLY by the send-push
-- function with the service role; managers can read their own building's rows.
-- ADDITIVE: new table + indexes + one SELECT policy. No existing table, function or trigger changes.
-- Rollback: drop table public.push_deliveries; deploy the previous send-push version.

create table if not exists public.push_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid references public.notifications(id) on delete set null,
  building_id uuid not null references public.buildings(id) on delete cascade,
  status text not null check (status in ('delivered', 'partial', 'no_devices', 'no_recipients', 'failed', 'error')),
  sent_count integer not null default 0,
  removed_count integer not null default 0,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists push_deliveries_building_idx on public.push_deliveries(building_id, created_at desc);
create index if not exists push_deliveries_notification_idx on public.push_deliveries(notification_id);

alter table public.push_deliveries enable row level security;

-- The service role bypasses RLS for the function's INSERT; clients only ever read.
revoke all on public.push_deliveries from anon, authenticated;
grant select on public.push_deliveries to authenticated;

drop policy if exists push_deliveries_select_managers on public.push_deliveries;
create policy push_deliveries_select_managers on public.push_deliveries
  for select to authenticated
  using (private.is_building_manager(building_id));
