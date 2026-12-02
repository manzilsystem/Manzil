-- بلاغات دفعات المالك: جدول بحالة قرار + ٣ RPCs.
--
-- القاعدة الحاكمة: البلاغ **مايسجلش دفعة**. الدفعة بتتسجل لما المدير يقبل،
-- وبتمر بالمسار العادي للتحصيل في الواجهة (نفس handleIncomeSubmit وفحوصاته).
-- ده الملف بيعمل الحالة والصلاحيات بس؛ مفيش أي كتابة في income هنا.

create table if not exists public.owner_payment_reports (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  resident_id uuid not null references public.residents(id) on delete cascade,
  month text,
  amount numeric not null check (amount > 0),
  method text,
  note text,
  photo_path text,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  dedupe_key text not null,
  reported_by uuid references auth.users(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  decision_reason text,
  income_id uuid references public.income(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint owner_payment_reports_decided_check check (
    (status = 'pending' and decided_at is null and decided_by is null)
    or (status in ('accepted','rejected') and decided_at is not null and decided_by is not null)
  ),
  constraint owner_payment_reports_income_check check (
    (status = 'accepted') or income_id is null
  )
);

-- التكرار بيتمنع على البلاغات **المعلّقة** بس: لو بلاغ اترفض أو اتقبل وجه بلاغ جديد
-- بنفس المبلغ والشهر، ده بلاغ جديد بيتسجل ويتبعت للمدير — بلاغ دفعة مايضيعش في صمت.
create unique index if not exists owner_payment_reports_pending_dedupe
  on public.owner_payment_reports (building_id, dedupe_key)
  where status = 'pending';

create index if not exists owner_payment_reports_building_status_idx
  on public.owner_payment_reports (building_id, status, created_at desc);

alter table public.owner_payment_reports enable row level security;

-- المالك يشوف بلاغاته هو بس.
drop policy if exists owner_payment_reports_owner_select on public.owner_payment_reports;
create policy owner_payment_reports_owner_select on public.owner_payment_reports
  for select to authenticated
  using (exists (
    select 1 from public.residents r
    where r.id = resident_id and r.user_id = (select auth.uid())
  ));

-- المدير يشوف بلاغات عمارته.
drop policy if exists owner_payment_reports_manager_select on public.owner_payment_reports;
create policy owner_payment_reports_manager_select on public.owner_payment_reports
  for select to authenticated
  using (private.is_building_manager(building_id));

-- مفيش insert/update/delete مباشر لأي حد: كل الكتابة من الـRPCs (security definer).

-- التوقيع القديم (٤ معاملات، من migration الإشعار) لازم يتشال، وإلا النداء بيبقى غامض:
-- ERROR 42725: function public.owner_report_payment(unknown, unknown, integer, unknown) is not unique
drop function if exists public.owner_report_payment(uuid, uuid, numeric, text);

create or replace function public.owner_report_payment(
  p_building_id uuid,
  p_resident_id uuid,
  p_amount numeric,
  p_month text,
  p_method text default null,
  p_note text default null,
  p_photo_path text default null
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

  select * into v_resident
  from public.residents
  where id = p_resident_id and building_id = p_building_id;

  if v_resident.id is null or v_resident.user_id is distinct from v_uid then
    raise exception 'not_owner' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.building_members
    where building_id = p_building_id and role = 'manager'
  ) then
    raise exception 'no_manager' using errcode = '42501';
  end if;

  -- نفس الشقة ونفس الشهر ونفس المبلغ في نفس اليوم = بلاغ واحد
  v_key := 'owner_payment:' || p_resident_id::text || ':' || coalesce(p_month, '') || ':'
           || to_char(p_amount, 'FM999999990.00') || ':'
           || to_char((now() at time zone 'Africa/Cairo'), 'YYYY-MM-DD');

  insert into public.owner_payment_reports
    (building_id, resident_id, month, amount, method, note, photo_path, dedupe_key, reported_by)
  values
    (p_building_id, p_resident_id, nullif(trim(p_month), ''), p_amount, p_method, p_note, p_photo_path, v_key, v_uid)
  on conflict (building_id, dedupe_key) where status = 'pending'
    do update set updated_at = now()
  returning id into v_id;

  -- إشعار **لكل** مديري العمارة، ومفتاحه فيه معرّف البلاغ فبلاغ جديد = إشعار جديد.
  -- target_scope عمود مُولَّد (COALESCE(target_user_id, zeros)) فمينفعش يتكتب.
  insert into public.notifications
    (building_id, target_user_id, target_resident_id, kind, dedupe_key, title, body, severity, action_path, created_by)
  select
    p_building_id,
    bm.user_id,
    p_resident_id,
    'payment',
    v_key || ':' || v_id::text,
    'بلاغ دفعة من مالك',
    'شقة ' || coalesce(v_resident.apartment_number, '—') || ' — ' || coalesce(v_resident.name, '')
      || ' أبلغ عن دفعة ' || to_char(p_amount, 'FM999999990.00') || ' ج.م'
      || coalesce(' عن ' || nullif(trim(p_month), ''), '') || '. راجع البلاغ واقبله أو ارفضه.',
    'info',
    '/?tab=reports&report=arrears',
    v_uid
  from public.building_members bm
  where bm.building_id = p_building_id and bm.role = 'manager'
  on conflict (building_id, target_scope, dedupe_key) do update set updated_at = now();

  return v_id;
end;
$$;

-- القبول: بيسجّل القرار بس، ومابيكتبش في income. p_income_id = الدفعة اللي اتسجلت بالمسار العادي.
create or replace function public.accept_owner_payment_report(
  p_report_id uuid,
  p_income_id uuid default null
)
returns public.owner_payment_reports
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_report public.owner_payment_reports;
  v_uid uuid := (select auth.uid());
begin
  select * into v_report from public.owner_payment_reports where id = p_report_id for update;
  if v_report.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.is_building_manager(v_report.building_id) then
    raise exception 'not_manager' using errcode = '42501';
  end if;
  if v_report.status <> 'pending' then
    raise exception 'not_pending' using errcode = '22023';
  end if;
  if v_report.reported_by = v_uid then
    raise exception 'self_decision' using errcode = '42501';
  end if;
  if p_income_id is not null and not exists (
    select 1 from public.income i
    where i.id = p_income_id and i.building_id = v_report.building_id and i.resident_id = v_report.resident_id
      -- المبلغ لازم يطابق البلاغ. الشهر مش شرط: الدفعة ممكن تتوزع على أكتر من شهر.
      and i.amount = v_report.amount
  ) then
    raise exception 'income_mismatch' using errcode = '22023';
  end if;

  update public.owner_payment_reports
     set status = 'accepted', decided_by = v_uid, decided_at = now(), income_id = p_income_id, updated_at = now()
   where id = p_report_id
   returning * into v_report;

  return v_report;
end;
$$;

-- الرفض: قرار بس، صفر أثر مالي.
create or replace function public.reject_owner_payment_report(
  p_report_id uuid,
  p_reason text default null
)
returns public.owner_payment_reports
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_report public.owner_payment_reports;
  v_uid uuid := (select auth.uid());
begin
  select * into v_report from public.owner_payment_reports where id = p_report_id for update;
  if v_report.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.is_building_manager(v_report.building_id) then
    raise exception 'not_manager' using errcode = '42501';
  end if;
  if v_report.status <> 'pending' then
    raise exception 'not_pending' using errcode = '22023';
  end if;
  if v_report.reported_by = v_uid then
    raise exception 'self_decision' using errcode = '42501';
  end if;

  update public.owner_payment_reports
     set status = 'rejected', decided_by = v_uid, decided_at = now(),
         decision_reason = nullif(trim(p_reason), ''), updated_at = now()
   where id = p_report_id
   returning * into v_report;

  return v_report;
end;
$$;

revoke all on function public.owner_report_payment(uuid, uuid, numeric, text, text, text, text) from public, anon;
revoke all on function public.accept_owner_payment_report(uuid, uuid) from public, anon;
revoke all on function public.reject_owner_payment_report(uuid, text) from public, anon;
grant execute on function public.owner_report_payment(uuid, uuid, numeric, text, text, text, text) to authenticated;
grant execute on function public.accept_owner_payment_report(uuid, uuid) to authenticated;
grant execute on function public.reject_owner_payment_report(uuid, text) to authenticated;

-- ROLLBACK:
--   drop function if exists public.accept_owner_payment_report(uuid, uuid);
--   drop function if exists public.reject_owner_payment_report(uuid, text);
--   drop function if exists public.owner_report_payment(uuid, uuid, numeric, text, text, text, text);
--   drop table if exists public.owner_payment_reports;
--   delete from public.notifications where dedupe_key like 'owner_payment:%';
--   (الفهرس الجزئي owner_payment_reports_pending_dedupe بيتشال مع الجدول.)
