-- الموافقة على طلب تسجيل مدير: الموافق بيختار الطريقة (قرار محمد، ١٧ ديسمبر ٢٠٢٦).
--
-- قبل كده كانت الموافقة معناها حاجة واحدة: ضم المدير الجديد على مبنى اللي وافق.
-- دلوقتي فيه اختيارين:
--   • 'join'          — نفس السلوك القديم بالحرف (الافتراضي، فمفيش أي تغيير لعميل قديم).
--   • 'new_building'  — مبنى جديد فاضي للمدير الجديد. ده **لصاحب المنصة بس**: أي حد تاني
--                       بيترفض قبل أي كتابة، عشان موافقة مدير عادي ما تبقاش باب لفتح مبانٍ.
--
-- الاسم الافتراضي للمبنى الجديد «مبنى <اسم المدير>»، وممكن الموافق يبعته صريح.
-- العملية بتتسجل في audit_logs، وtrigger السجل الموثوق بيسجل إنشاء المبنى نفسه.
--
-- ROLLBACK:
--   drop function if exists public.respond_manager_activation(uuid, boolean, text, text);
--   (وبعدها رجّع النسخة القديمة بوسيطين من هجرة 20261130000000)

drop function if exists public.respond_manager_activation(uuid, boolean);

create or replace function public.respond_manager_activation(
    target_user uuid,
    approve boolean,
    mode text default 'join',
    building_name text default null
)
returns json
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  caller_building uuid;
  v_mode text := coalesce(nullif(btrim(mode), ''), 'join');
  v_target public.profiles%rowtype;
  v_building uuid;
  v_name text;
begin
  if not private.is_active_account() then
    return json_build_object('ok', false, 'error', 'inactive_account');
  end if;

  if v_mode not in ('join', 'new_building') then
    return json_build_object('ok', false, 'error', 'invalid_mode');
  end if;

  -- «ضم على مبناي»: نفس فحص المدير الأول زي القديم بالحرف.
  if v_mode = 'join' then
    select bm.building_id into caller_building
    from public.building_members bm
    where bm.user_id = (select auth.uid())
      and bm.role = 'manager'
    limit 1;

    if caller_building is null then
      return json_build_object('ok', false, 'error', 'not_a_manager');
    end if;
  elsif not public.is_platform_admin() then
    return json_build_object('ok', false, 'error', 'platform_admin_only');
  end if;

  select * into v_target
  from public.profiles
  where id = target_user
    and status = 'frozen';

  if not found then
    return json_build_object('ok', false, 'error', 'no_pending_request');
  end if;

  if not approve then
    update public.profiles set status = 'rejected' where id = target_user;
    return json_build_object('ok', true, 'status', 'rejected', 'mode', 'reject');
  end if;

  if v_mode = 'new_building' then
    v_name := btrim(coalesce(building_name, ''));
    if char_length(v_name) < 2 then
      v_name := 'مبنى ' || coalesce(nullif(btrim(v_target.full_name), ''), 'مدير جديد');
    end if;
    if char_length(v_name) > 120 then
      return json_build_object('ok', false, 'error', 'invalid_building_name');
    end if;

    insert into public.buildings (name, manager_name, manager_phone, primary_manager_id)
    values (
      v_name,
      btrim(coalesce(v_target.full_name, '')),
      nullif(btrim(coalesce(v_target.phone, '')), ''),
      target_user
    )
    returning id into v_building;

    insert into public.building_members (building_id, user_id, role)
    values (v_building, target_user, 'manager');

    update public.profiles set status = 'active' where id = target_user;

    insert into public.audit_logs (building_id, action, details, actor_id)
    values (
      v_building,
      'إنشاء عقار',
      format('مبنى «%s» اتعمل من موافقة صاحب المنصة على طلب تسجيل مدير', v_name),
      auth.uid()
    );

    return json_build_object('ok', true, 'status', 'active', 'mode', 'new_building', 'building_id', v_building);
  end if;

  update public.profiles set status = 'active' where id = target_user;
  insert into public.building_members (building_id, user_id, role)
  values (caller_building, target_user, 'manager')
  on conflict (building_id, user_id, role) do nothing;
  return json_build_object('ok', true, 'status', 'active', 'mode', 'join', 'building_id', caller_building);
end;
$$;

revoke all on function public.respond_manager_activation(uuid, boolean, text, text) from public, anon;
grant execute on function public.respond_manager_activation(uuid, boolean, text, text) to authenticated;
