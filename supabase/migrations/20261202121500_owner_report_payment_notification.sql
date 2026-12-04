-- بلاغ المالك عن دفعة: أثر في التطبيق، مش رسالة واتساب وخلاص.
--
-- المشكلة: reportOwnerPayment بيفتح واتساب وبس، فالتطبيق مش عارف إن مالك أبلغ عن دفعة،
-- والمدير ممكن يستقبل نفس البلاغ مرتين (تابين) ويسجل الدفعة مرتين.
--
-- الحل: RPC واحد بيتحقق إن المنادي مالك الشقة، وبيكتب إشعار للمدير بنوع 'payment'.
-- dedupe_key ثابت على (الشقة + الشهر + المبلغ) خلال نفس اليوم، فالتكرار بيبقى صف واحد
-- على مستوى القاعدة، مش على مستوى الواجهة.
--
-- مفيش أي تغيير في شكل الجداول: notifications موجود بالفعل و kind='payment' مسموح في الـCHECK.

create or replace function public.owner_report_payment(
  p_building_id uuid,
  p_resident_id uuid,
  p_amount numeric,
  p_month text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_resident public.residents;
  v_manager uuid;
  v_key text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- المنادي لازم يكون مالك الشقة دي بالذات، وفي نفس العمارة
  select * into v_resident
  from public.residents
  where id = p_resident_id and building_id = p_building_id;

  if v_resident.id is null or v_resident.user_id is distinct from v_uid then
    raise exception 'not_owner' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;

  -- الإشعار رايح للمدير، مش للمالك: ده اللي بيبلّغ، والمدير هو اللي بيسجّل.
  select user_id into v_manager
  from public.building_members
  where building_id = p_building_id and role = 'manager'
  order by created_at
  limit 1;

  if v_manager is null then
    raise exception 'no_manager' using errcode = '42501';
  end if;

  -- مفتاح التكرار: نفس الشقة ونفس الشهر ونفس المبلغ في نفس اليوم = بلاغ واحد
  v_key := 'owner_payment:' || p_resident_id::text || ':' || coalesce(p_month, '') || ':'
           || to_char(p_amount, 'FM999999990.00') || ':' || to_char((now() at time zone 'Africa/Cairo'), 'YYYY-MM-DD');

  -- target_scope عمود **مُولَّد** (generated) في القاعدة: COALESCE(target_user_id, zeros).
  -- فمينفعش يتكتب في الـinsert خالص؛ القيد الفريد (building_id, target_scope, dedupe_key)
  -- بيشتغل على القيمة المولّدة = المدير، فالتكرار لنفس المدير بيرجع صف واحد.
  insert into public.notifications (building_id, target_user_id, target_resident_id, kind, dedupe_key, title, body, severity, action_path, created_by)
  values (
    p_building_id,
    v_manager,
    p_resident_id,
    'payment',
    v_key,
    'بلاغ دفعة من مالك',
    'شقة ' || coalesce(v_resident.apartment_number, '—') || ' — ' || coalesce(v_resident.name, '')
      || ' أبلغ عن دفعة ' || to_char(p_amount, 'FM999999990.00') || ' ج.م'
      || coalesce(' عن ' || nullif(trim(p_month), ''), '') || '. راجع التحويل وسجّل الدفعة.',
    'info',
    '/?tab=reports&report=arrears',
    v_uid
  )
  on conflict (building_id, target_scope, dedupe_key) do update set updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.owner_report_payment(uuid, uuid, numeric, text) from public;
revoke all on function public.owner_report_payment(uuid, uuid, numeric, text) from anon;
grant execute on function public.owner_report_payment(uuid, uuid, numeric, text) to authenticated;

-- ROLLBACK (لو احتاجنا نرجّع):
--   drop function if exists public.owner_report_payment(uuid, uuid, numeric, text);
--   delete from public.notifications where dedupe_key like 'owner_payment:%';
--   (مفيش جداول أو أعمدة اتضافت، فالرجوع آمن ومحصور في الدالة والصفوف اللي كتبتها.)
