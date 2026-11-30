-- Item 95: open manager self-registration with frozen-until-activated accounts.
-- A new public signup starts FROZEN: no membership, no building data. An
-- existing active manager lists pending accounts and approves (active +
-- manager membership in their building) or rejects. Owner accounts created by
-- the manage-owner-access Edge Function are marked active by that function
-- (service role) right after creation, so owner login keeps working.

-- 1. Account status. Existing accounts stay active.
alter table public.profiles
  add column if not exists status text not null default 'active';

alter table public.profiles
  drop constraint if exists profiles_status_check;
alter table public.profiles
  add constraint profiles_status_check check (status in ('active', 'frozen', 'rejected'));

create index if not exists profiles_status_idx on public.profiles(status);

-- 2. Every new auth signup starts frozen. Profile updates stay server-managed
--    (authenticated already has no UPDATE grant on profiles), so a frozen user
--    cannot activate itself.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(nullif(new.raw_user_meta_data->>'phone', ''), new.phone),
    'frozen'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 3. True when the caller's own profile is active. Frozen and rejected
--    accounts fail every membership check, so they read and write nothing.
create or replace function private.is_active_account()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and status = 'active'
  );
$$;

revoke all on function private.is_active_account() from public, anon;
grant execute on function private.is_active_account() to authenticated;

-- 4. Membership helpers only recognize active accounts.
create or replace function private.is_building_member(target_building uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select private.is_active_account()
    and exists (
      select 1
      from public.building_members
      where building_id = target_building
        and user_id = (select auth.uid())
    );
$$;

create or replace function private.is_building_manager(target_building uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select private.is_active_account()
    and exists (
      select 1
      from public.building_members
      where building_id = target_building
        and user_id = (select auth.uid())
        and role = 'manager'
    );
$$;

-- 5. A manager cannot attach a frozen or rejected account to a building.
--    The target-status check goes through a security definer helper: a direct
--    profiles subquery here would expand profiles RLS, whose
--    profiles_select_self_or_manager policy references building_members and
--    loops straight back into this policy (infinite recursion).
create or replace function private.is_target_account_active(target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.profiles
    where id = target_user
      and status = 'active'
  );
$$;

revoke all on function private.is_target_account_active(uuid) from public, anon;
grant execute on function private.is_target_account_active(uuid) to authenticated;

drop policy if exists members_manager_insert on public.building_members;
create policy members_manager_insert on public.building_members
for insert to authenticated
with check (
  private.is_building_manager(building_id)
  and private.is_target_account_active(user_id)
);

-- 6. Pending self-registrations, visible to any active manager.
create or replace function public.pending_manager_activations()
returns table (id uuid, full_name text, phone text, requested_at timestamptz)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select p.id, p.full_name, p.phone, p.created_at
  from public.profiles p
  where p.status = 'frozen'
    and private.is_active_account()
    and exists (
      select 1
      from public.building_members bm
      where bm.user_id = (select auth.uid())
        and bm.role = 'manager'
    )
  order by p.created_at;
$$;

revoke all on function public.pending_manager_activations() from public, anon;
grant execute on function public.pending_manager_activations() to authenticated;

-- 7. Approve (activate + manager membership in the caller's building) or
--    reject (stays locked out). Only active managers, only frozen targets.
create or replace function public.respond_manager_activation(target_user uuid, approve boolean)
returns json
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  caller_building uuid;
begin
  if not private.is_active_account() then
    return json_build_object('ok', false, 'error', 'inactive_account');
  end if;

  select bm.building_id into caller_building
  from public.building_members bm
  where bm.user_id = (select auth.uid())
    and bm.role = 'manager'
  limit 1;

  if caller_building is null then
    return json_build_object('ok', false, 'error', 'not_a_manager');
  end if;

  if not exists (select 1 from public.profiles where id = target_user and status = 'frozen') then
    return json_build_object('ok', false, 'error', 'no_pending_request');
  end if;

  if approve then
    update public.profiles set status = 'active' where id = target_user;
    insert into public.building_members (building_id, user_id, role)
    values (caller_building, target_user, 'manager')
    on conflict (building_id, user_id, role) do nothing;
    return json_build_object('ok', true, 'status', 'active', 'building_id', caller_building);
  else
    update public.profiles set status = 'rejected' where id = target_user;
    return json_build_object('ok', true, 'status', 'rejected');
  end if;
end;
$$;

revoke all on function public.respond_manager_activation(uuid, boolean) from public, anon;
grant execute on function public.respond_manager_activation(uuid, boolean) to authenticated;
