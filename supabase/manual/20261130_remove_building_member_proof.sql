-- Guard proof for remove_building_member / primary_manager_id.
-- Run AFTER migration 20261130130000_primary_manager_and_remove_member.sql.
-- Safe on any project: all fixtures are created inside a sub-transaction that is
-- rolled back at the end (variables survive the rollback, rows do not). The
-- script returns ONE result set: label, expected, actual, pass.
create or replace function pg_temp.proof()
returns table (label text, expected text, actual text, pass boolean)
language plpgsql
as $fn$
declare
  res jsonb := '[]'::jsonb;
  bx uuid := gen_random_uuid(); by_ uuid := gen_random_uuid(); bz uuid := gen_random_uuid(); bw uuid := gen_random_uuid();
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  ud uuid := gen_random_uuid(); ue uuid := gen_random_uuid(); uf uuid := gen_random_uuid();
  ug uuid := gen_random_uuid(); uo uuid := gen_random_uuid(); um uuid := gen_random_uuid();
  uid_ uuid;
  r json; n int; msg text;
begin
  begin
    -- fixtures ---------------------------------------------------------
    foreach uid_ in array array[ua, ub, uc, ud, ue, uf, ug, uo, um] loop
      insert into auth.users (id, aud, role, email)
      values (uid_, 'authenticated', 'authenticated', uid_::text || '@proof.invalid');
      insert into public.profiles (id, full_name, phone, status)
      values (uid_, 'proof ' || left(uid_::text, 4), null, 'active')
      on conflict (id) do update set status = 'active';
    end loop;
    insert into public.buildings (id, name, primary_manager_id) values
      (bx, 'proof X', ua), (by_, 'proof Y', ud), (bz, 'proof Z', ue), (bw, 'proof W', um);
    insert into public.building_members (building_id, user_id, role, created_at) values
      (bx, ua, 'manager', now() - interval '3 days'),
      (bx, ub, 'manager', now() - interval '2 days'),
      (bx, uc, 'manager', now() - interval '1 day'),
      (bx, uo, 'owner', now()),
      (by_, ud, 'manager', now()),
      (by_, uf, 'manager', now() + interval '1 second'),
      (bz, ue, 'manager', now() - interval '3 days'),
      (bz, ub, 'manager', now()),
      (bw, um, 'manager', now());
    set constraints all immediate;  -- proves the primary FK accepts these fixtures
    res := res || jsonb_build_array(jsonb_build_array('fixture: primary FK satisfied', 'ok', 'ok', true));

    -- helper: act as a user
    -- T1 primary removes self
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', ua::text, true);
    r := public.remove_building_member(bx, ua);
    res := res || jsonb_build_array(jsonb_build_array('T1 primary removes self', 'cannot_remove_primary', r->>'error', r->>'error' = 'cannot_remove_primary'));

    -- T2 co-manager B removes primary A
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', ub::text, true);
    r := public.remove_building_member(bx, ua);
    res := res || jsonb_build_array(jsonb_build_array('T2 co-manager removes primary', 'cannot_remove_primary', r->>'error', r->>'error' = 'cannot_remove_primary'));

    -- T4 manager of Y tries to remove B from X
    perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', ud::text, true);
    r := public.remove_building_member(bx, ub);
    res := res || jsonb_build_array(jsonb_build_array('T4 manager of another building', 'not_a_manager', r->>'error', r->>'error' = 'not_a_manager'));

    -- T4b non-member user entirely
    perform set_config('request.jwt.claims', json_build_object('sub', ug, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', ug::text, true);
    r := public.remove_building_member(bx, ub);
    res := res || jsonb_build_array(jsonb_build_array('T4b user with no membership', 'not_a_manager', r->>'error', r->>'error' = 'not_a_manager'));

    -- T5/T6 target not a manager of the building
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', ua::text, true);
    r := public.remove_building_member(bx, ug);
    res := res || jsonb_build_array(jsonb_build_array('T5 target not in building', 'not_a_member', r->>'error', r->>'error' = 'not_a_member'));
    r := public.remove_building_member(bx, uo);
    res := res || jsonb_build_array(jsonb_build_array('T6 target is an owner, not a manager', 'target_not_a_manager', r->>'error', r->>'error' = 'target_not_a_manager'));
    select count(*) into n from public.building_members where building_id = bx and user_id = uo and role = 'owner';
    res := res || jsonb_build_array(jsonb_build_array('T6a owner membership untouched', '1', n::text, n = 1));

    -- T8 direct DELETE by a manager no longer works (policy dropped)
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', ub::text, true);
    set local role authenticated;
    delete from public.building_members where building_id = bx and user_id = uc;
    get diagnostics n = row_count;
    reset role;
    res := res || jsonb_build_array(jsonb_build_array('T8 direct DELETE by manager', '0 rows', n || ' rows', n = 0));

    -- T9 direct UPDATE cannot demote the primary
    begin
      update public.building_members set role = 'owner' where building_id = bx and user_id = ua;
      get diagnostics n = row_count;
      msg := 'updated ' || n || ' rows';
    exception when others then
      msg := sqlerrm;
    end;
    res := res || jsonb_build_array(jsonb_build_array('T9 demote primary via UPDATE', 'cannot_change_primary_membership', msg, msg = 'cannot_change_primary_membership'));

    -- T10 legit removal: B removes C. Only that row goes.
    r := public.remove_building_member(bx, uc);
    res := res || jsonb_build_array(jsonb_build_array('T10 co-manager removes co-manager', 'ok=true', (r->>'ok'), (r->>'ok') = 'true'));
    select count(*) into n from public.building_members where building_id = bx and user_id = uc;
    res := res || jsonb_build_array(jsonb_build_array('T10a C no longer in X', '0', n::text, n = 0));
    select count(*) into n from public.building_members where building_id = bx;
    res := res || jsonb_build_array(jsonb_build_array('T10b X members left (A,B,owner)', '3', n::text, n = 3));
    select count(*) into n from public.profiles where id = uc;
    res := res || jsonb_build_array(jsonb_build_array('T10c C profile untouched', '1', n::text, n = 1));
    select count(*) into n from auth.users where id = uc;
    res := res || jsonb_build_array(jsonb_build_array('T10d C auth account untouched', '1', n::text, n = 1));

    -- T11 B (also manager of Z) removes self from X: allowed, Z untouched
    r := public.remove_building_member(bx, ub);
    res := res || jsonb_build_array(jsonb_build_array('T11 co-manager removes self', 'ok=true', (r->>'ok'), (r->>'ok') = 'true'));
    select count(*) into n from public.building_members where building_id = bz and user_id = ub and role = 'manager';
    res := res || jsonb_build_array(jsonb_build_array('T11a B still manager of Z', '1', n::text, n = 1));
    select count(*) into n from public.building_members where building_id = by_;
    res := res || jsonb_build_array(jsonb_build_array('T11b building Y untouched', '2', n::text, n = 2));
    select count(*) into n from public.building_members where building_id = bz;
    res := res || jsonb_build_array(jsonb_build_array('T11c building Z untouched', '2', n::text, n = 2));
    r := public.remove_building_member(bx, ub);
    res := res || jsonb_build_array(jsonb_build_array('T11d removed B can no longer act in X', 'not_a_manager', r->>'error', r->>'error' = 'not_a_manager'));

    -- T12 sole remaining manager (primary A) cannot remove self
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', ua::text, true);
    r := public.remove_building_member(bx, ua);
    res := res || jsonb_build_array(jsonb_build_array('T12 last manager is also primary', 'cannot_remove_primary', r->>'error', r->>'error' = 'cannot_remove_primary'));

    -- T13 last-manager guard on its own: break the primary link (only inside this
    -- rolled-back sub-transaction) so the guard is reached.
    alter table public.buildings drop constraint buildings_primary_manager_fk;
    update public.buildings set primary_manager_id = ua where id = bw;
    perform set_config('request.jwt.claims', json_build_object('sub', um, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', um::text, true);
    r := public.remove_building_member(bw, um);
    res := res || jsonb_build_array(jsonb_build_array('T13 last manager (primary link bypassed)', 'cannot_remove_last_manager', r->>'error', r->>'error' = 'cannot_remove_last_manager'));

    -- T14 primary FK blocks deleting the primary membership even as postgres
    -- (constraint was dropped above, so check it exists in the live schema instead)
    raise exception using errcode = 'P0777', message = 'proof-rollback';
  exception when sqlstate 'P0777' then
    null;  -- all fixture rows are rolled back here
  end;

  -- FK present in the live schema (outside the rolled-back block)
  select count(*) into n from pg_constraint where conname = 'buildings_primary_manager_fk';
  res := res || jsonb_build_array(jsonb_build_array('T14 primary FK exists after rollback', '1', n::text, n = 1));
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'building_members' and policyname = 'members_manager_delete';
  res := res || jsonb_build_array(jsonb_build_array('T15 members_manager_delete policy dropped', '0', n::text, n = 0));
  select count(*) into n from public.buildings where id in (bx, by_, bz, bw);
  res := res || jsonb_build_array(jsonb_build_array('T16 fixtures rolled back', '0', n::text, n = 0));

  return query
    select e->>0, e->>1, e->>2, (e->>3)::boolean from jsonb_array_elements(res) e;
end;
$fn$;

select * from pg_temp.proof();
