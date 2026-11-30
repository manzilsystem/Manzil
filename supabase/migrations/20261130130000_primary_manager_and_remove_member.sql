-- Co-manager removal. A building has one protected primary manager; any other
-- manager can be removed by an active manager of that building, only through
-- remove_building_member(). Removal deletes that one membership row, never the
-- account, its profile or its other buildings.

-- 1. Primary manager column. Backfilled to the oldest manager membership.
alter table public.buildings
  add column if not exists primary_manager_id uuid,
  add column if not exists primary_manager_role public.app_role generated always as ('manager'::public.app_role) stored;

update public.buildings b
set primary_manager_id = pick.user_id
from (
  select distinct on (building_id) building_id, user_id
  from public.building_members
  where role = 'manager'
  order by building_id, created_at, user_id
) pick
where pick.building_id = b.id
  and b.primary_manager_id is null;

-- Safety: a building with no manager at all cannot be backfilled. Fail loudly
-- rather than invent one.
do $$
begin
  if exists (select 1 from public.buildings where primary_manager_id is null) then
    raise exception 'primary_manager_id backfill incomplete: building(s) without a manager membership';
  end if;
end $$;

alter table public.buildings alter column primary_manager_id set not null;

-- 2. The primary must be a MANAGER member of that same building. A composite
--    foreign key onto the existing unique (building_id, user_id, role) enforces
--    this in plain Postgres (role is pinned to 'manager' by the generated
--    column), so no trigger is needed. RESTRICT also blocks any delete of the
--    primary's membership, including through the service role. Deferred so a
--    new building and its first manager can be created in one transaction.
alter table public.buildings
  drop constraint if exists buildings_primary_manager_fk;
alter table public.buildings
  add constraint buildings_primary_manager_fk
  foreign key (id, primary_manager_id, primary_manager_role)
  references public.building_members (building_id, user_id, role)
  on delete restrict
  deferrable initially deferred;

-- 3. The primary cannot be demoted or re-pointed through an UPDATE either.
create or replace function private.protect_primary_membership()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1 from public.buildings b
    where b.id = old.building_id and b.primary_manager_id = old.user_id
  ) and (new.role is distinct from old.role
         or new.user_id is distinct from old.user_id
         or new.building_id is distinct from old.building_id) then
    raise exception 'cannot_change_primary_membership' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.protect_primary_membership() from public, anon, authenticated;

drop trigger if exists building_members_protect_primary on public.building_members;
create trigger building_members_protect_primary
before update on public.building_members
for each row execute function private.protect_primary_membership();

-- 4. Removal goes through the RPC only.
drop policy if exists members_manager_delete on public.building_members;

create or replace function public.remove_building_member(p_building_id uuid, p_target_user uuid)
returns json
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := (select auth.uid());
  v_primary uuid;
  v_managers integer;
begin
  if v_caller is null or not private.is_building_manager(p_building_id) then
    return json_build_object('ok', false, 'error', 'not_a_manager');
  end if;

  select primary_manager_id into v_primary from public.buildings where id = p_building_id for update;

  if not exists (
    select 1 from public.building_members
    where building_id = p_building_id and user_id = p_target_user
  ) then
    return json_build_object('ok', false, 'error', 'not_a_member');
  end if;

  -- A member who is not a manager (an apartment owner) is managed from owner
  -- access, never from here. Refuse explicitly instead of deleting 0 rows.
  if not exists (
    select 1 from public.building_members
    where building_id = p_building_id and user_id = p_target_user and role = 'manager'
  ) then
    return json_build_object('ok', false, 'error', 'target_not_a_manager');
  end if;

  if p_target_user = v_primary then
    return json_build_object('ok', false, 'error', 'cannot_remove_primary');
  end if;

  select count(*) into v_managers
  from public.building_members
  where building_id = p_building_id and role = 'manager';

  if v_managers <= 1 then
    return json_build_object('ok', false, 'error', 'cannot_remove_last_manager');
  end if;

  -- Self-removal: allowed only for a non-primary manager while another remains
  -- (both already guaranteed above, the primary always remains in that case).
  delete from public.building_members
  where building_id = p_building_id and user_id = p_target_user and role = 'manager';

  return json_build_object('ok', true, 'removed_user', p_target_user, 'self', p_target_user = v_caller);
end;
$$;
revoke all on function public.remove_building_member(uuid, uuid) from public, anon;
grant execute on function public.remove_building_member(uuid, uuid) to authenticated;

-- 5. Manager list with role labels for the UI.
create or replace function public.list_building_managers(p_building_id uuid)
returns table (user_id uuid, full_name text, phone text, is_primary boolean, is_self boolean)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select bm.user_id, p.full_name, p.phone,
         (bm.user_id = b.primary_manager_id) as is_primary,
         (bm.user_id = (select auth.uid())) as is_self
  from public.building_members bm
  join public.buildings b on b.id = bm.building_id
  join public.profiles p on p.id = bm.user_id
  where bm.building_id = p_building_id
    and bm.role = 'manager'
    and private.is_building_manager(p_building_id)
  order by (bm.user_id = b.primary_manager_id) desc, bm.created_at;
$$;
revoke all on function public.list_building_managers(uuid) from public, anon;
grant execute on function public.list_building_managers(uuid) to authenticated;
