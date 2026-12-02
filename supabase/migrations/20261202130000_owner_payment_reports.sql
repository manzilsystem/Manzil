-- بلاغات دفعات المالك: جدول بحالة قرار + ربط بالدفعات + ٣ RPCs.
--
-- القاعدة الحاكمة: البلاغ **مايسجلش دفعة**. الدفعة بتتسجل لما المدير يقبل، وبتمر
-- بالمسار العادي للتحصيل في الواجهة (نفس handleIncomeSubmit وفحوصاته)، والقبول
-- بيربط البلاغ بالصفوف اللي اتسجلت فعلاً. مفيش أي كتابة في income هنا.

create table if not exists public.owner_payment_reports (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  resident_id uuid not null references public.residents(id) on delete cascade,
  month text,
  amount numeric not null check (amount > 0 and amount <= 1000000),
  method text,
  note text check (note is null or char_length(note) <= 500),
  photo_path text,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  dedupe_key text not null,
  reported_by uuid references auth.users(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  decision_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- قرار من غير وقت قرار ممنوع. decided_by **مش** جزء من الشرط: حذف حساب
  -- بيحوّله NULL (on delete set null)، ولو كان جزء من الشرط كان الحذف هيفشل.
  constraint owner_payment_reports_decided_check check (
    (status = 'pending' and decided_at is null)
    or (status in ('accepted','rejected') and decided_at is not null)
  )
);

-- التكرار بيتمنع على البلاغات **المعلّقة** بس: بلاغ اترفض أو اتقبل وجه بلاغ جديد
-- بنفس المبلغ والشهر = بلاغ جديد بيتسجل ويتبعت للمدير. بلاغ دفعة مايضيعش في صمت.
create unique index if not exists owner_payment_reports_pending_dedupe
  on public.owner_payment_reports (building_id, dedupe_key)
  where status = 'pending';

create index if not exists owner_payment_reports_building_status_idx
  on public.owner_payment_reports (building_id, status, created_at desc);

-- الربط بالدفعات: دفعة واحدة مايتربطش بيها أكتر من بلاغ.
create table if not exists public.owner_payment_report_income (
  report_id uuid not null references public.owner_payment_reports(id) on delete cascade,
  income_id uuid not null references public.income(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, income_id),
  constraint owner_payment_report_income_unique_income unique (income_id)
);

alter table public.owner_payment_reports enable row level security;
alter table public.owner_payment_report_income enable row level security;

-- زي push_deliveries: مفيش صلاحيات ضمنية، قراءة صريحة بس، وكل الكتابة من الـRPCs.
revoke all on public.owner_payment_reports from anon, authenticated;
revoke all on public.owner_payment_report_income from anon, authenticated;
grant select on public.owner_payment_reports to authenticated;
grant select on public.owner_payment_report_income to authenticated;

drop policy if exists owner_payment_reports_owner_select on public.owner_payment_reports;
create policy owner_payment_reports_owner_select on public.owner_payment_reports
  for select to authenticated
  using (exists (
    select 1 from public.residents r
    where r.id = resident_id and r.user_id = (select auth.uid())
  ));

drop policy if exists owner_payment_reports_manager_select on public.owner_payment_reports;
create policy owner_payment_reports_manager_select on public.owner_payment_reports
  for select to authenticated
  using (private.is_building_manager(building_id));

drop policy if exists owner_payment_report_income_read on public.owner_payment_report_income;
create policy owner_payment_report_income_read on public.owner_payment_report_income
  for select to authenticated
  using (exists (
    select 1 from public.owner_payment_reports r
    where r.id = report_id
      and (private.is_building_manager(r.building_id) or exists (
        select 1 from public.residents res where res.id = r.resident_id and res.user_id = (select auth.uid())
      ))
  ));

-- مفيش insert/update/delete مباشر: كل الكتابة من الـRPCs (security definer).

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
  v_key text;
  v_id uuid;
  v_pending int;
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

  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;

  -- المبلغ منزلتين عشريتين بالظبط: الجنيه مش بيقبل كسور تالتة.
  if round(p_amount, 2) <> p_amount then
    raise exception 'invalid_amount_precision' using errcode = '22023';
  end if;

  -- صورة البلاغ لازم تكون تحت مسار العمارة نفسها.
  if p_photo_path is not null and trim(p_photo_path) <> ''
     and trim(p_photo_path) not like (p_building_id::text || '/%') then
    raise exception 'invalid_photo_path' using errcode = '22023';
  end if;

  -- الشهر اختياري، لكن لو جه لازم يكون YYYY-MM.
  if p_month is not null and trim(p_month) <> '' and trim(p_month) !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'invalid_month' using errcode = '22023';
  end if;

  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'note_too_long' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.building_members
    where building_id = p_building_id and role = 'manager'
  ) then
    raise exception 'no_manager' using errcode = '42501';
  end if;

  -- قفل على الشقة: يمنع TOCTOU بين العدّ والكتابة لو مالك ضغط مرتين بسرعة.
  perform pg_advisory_xact_lock(hashtext('owner_payment_reports:' || p_resident_id::text));

  v_key := 'owner_payment:' || p_resident_id::text || ':' || coalesce(nullif(trim(p_month), ''), '') || ':'
           || to_char(p_amount, 'FM999999990.00') || ':'
           || to_char((now() at time zone 'Africa/Cairo'), 'YYYY-MM-DD');

  -- الكاب على المعلّق (٣) بيتحسب **بعد** معرفة إن ده بلاغ جديد مش تكرار:
  -- مالك عنده ٣ معلّقة وبيبلّغ عن واحد منهم تاني لازم يتحدّث صفه، مش يترفض.
  select count(*) into v_pending
  from public.owner_payment_reports
  where resident_id = p_resident_id and status = 'pending' and dedupe_key <> v_key;
  if v_pending >= 3 then
    raise exception 'too_many_pending' using errcode = '22023';
  end if;

  insert into public.owner_payment_reports
    (building_id, resident_id, month, amount, method, note, photo_path, dedupe_key, reported_by)
  values
    (p_building_id, p_resident_id, nullif(trim(p_month), ''), p_amount, p_method, p_note, p_photo_path, v_key, v_uid)
  on conflict (building_id, dedupe_key) where status = 'pending'
    -- بلاغ معلّق مكرر: بنحدّث الملاحظة/الصورة لو اتغيّرت، فالمدير يشوف آخر حاجة المالك كتبها.
    do update set updated_at = now(),
                  note = coalesce(excluded.note, public.owner_payment_reports.note),
                  photo_path = coalesce(excluded.photo_path, public.owner_payment_reports.photo_path)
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

-- القبول: قرار + ربط بالدفعات اللي اتسجلت فعلاً. **مابيكتبش في income.**
-- p_income_ids لازم تكون غير فاضية، ومجموع مبالغها = مبلغ البلاغ بالظبط.
drop function if exists public.accept_owner_payment_report(uuid, uuid);

create or replace function public.accept_owner_payment_report(
  p_report_id uuid,
  p_income_ids uuid[]
)
returns public.owner_payment_reports
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_report public.owner_payment_reports;
  v_uid uuid := (select auth.uid());
  v_count int;
  v_sum numeric;
  v_distinct int;
begin
  select * into v_report from public.owner_payment_reports where id = p_report_id for update;
  if v_report.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.is_building_manager(v_report.building_id) then
    raise exception 'not_manager' using errcode = '42501';
  end if;
  if v_report.reported_by = v_uid then
    raise exception 'self_decision' using errcode = '42501';
  end if;
  if v_report.status <> 'pending' then
    raise exception 'not_pending' using errcode = '22023';
  end if;

  if p_income_ids is null or cardinality(p_income_ids) = 0 then
    raise exception 'income_required' using errcode = '22023';
  end if;
  if array_position(p_income_ids, null) is not null then
    raise exception 'income_null' using errcode = '22023';
  end if;
  if cardinality(p_income_ids) > 50 then
    raise exception 'too_many_incomes' using errcode = '22023';
  end if;

  select count(distinct x) into v_distinct from unnest(p_income_ids) as x;
  if v_distinct <> cardinality(p_income_ids) then
    raise exception 'income_duplicate' using errcode = '22023';
  end if;

  select count(*), coalesce(sum(i.amount), 0) into v_count, v_sum
  from public.income i
  where i.id = any (p_income_ids)
    and i.building_id = v_report.building_id
    and i.resident_id = v_report.resident_id;

  if v_count <> v_distinct then
    raise exception 'income_mismatch' using errcode = '22023';
  end if;
  -- المجموع لازم يطابق مبلغ البلاغ بالظبط: الدفعة ممكن تكون متوزعة على أكتر من صف/شهر.
  if round(v_sum, 2) <> round(v_report.amount, 2) then
    raise exception 'amount_mismatch' using errcode = '22023';
  end if;

  insert into public.owner_payment_report_income (report_id, income_id)
  select p_report_id, x from unnest(p_income_ids) as x;

  update public.owner_payment_reports
     set status = 'accepted', decided_by = v_uid, decided_at = now(), updated_at = now()
   where id = p_report_id
   returning * into v_report;

  return v_report;
exception
  when unique_violation then
    raise exception 'income_already_linked' using errcode = '23505';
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
  if v_report.reported_by = v_uid then
    raise exception 'self_decision' using errcode = '42501';
  end if;
  if v_report.status <> 'pending' then
    raise exception 'not_pending' using errcode = '22023';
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
revoke all on function public.accept_owner_payment_report(uuid, uuid[]) from public, anon;
revoke all on function public.reject_owner_payment_report(uuid, text) from public, anon;
grant execute on function public.owner_report_payment(uuid, uuid, numeric, text, text, text, text) to authenticated;
grant execute on function public.accept_owner_payment_report(uuid, uuid[]) to authenticated;
grant execute on function public.reject_owner_payment_report(uuid, text) to authenticated;

-- ROLLBACK:
--   drop function if exists public.accept_owner_payment_report(uuid, uuid[]);
--   drop function if exists public.reject_owner_payment_report(uuid, text);
--   drop function if exists public.owner_report_payment(uuid, uuid, numeric, text, text, text, text);
--   drop table if exists public.owner_payment_report_income;
--   drop table if exists public.owner_payment_reports;
--   delete from public.notifications where dedupe_key like 'owner_payment:%';
