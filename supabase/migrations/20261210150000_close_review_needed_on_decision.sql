-- قاعدة: الإشعار اللي وراه فعل بيتقفل لما الفعل يتم.
--
-- إشعار «فيه بلاغ دفع مستني قرارك» (kind = review_needed) كان بيفضل غير مقروء بعد ما
-- المدير يقرر في البلاغات، فمركز الإشعارات بيفضل يقول فيه شغل مستني وهو خلص — وده بيدمّر
-- الثقة أسرع من أي باج. العدّاد المباشر في الرئيسية كان بينزل والإشعار بيفضل، فبقى فيه
-- رقمين لنفس الحاجة من مصدرين.
--
-- الحل: بعد أي قرار (قبول أو رفض) بنعيد حساب البلاغات المعلّقة في نفس الترانزاكشن:
--   * مفيش معلّق  → الإشعار يتعلّم مقروء (بيختفي من الشارة).
--   * لسه فيه معلّق → نص الإشعار يتحدّث بالعدد الجديد (مش عدد قديم).
--
-- ROLLBACK: drop function private.sync_review_needed_notification(uuid);
--           وإعادة تعريف accept/reject بالنسخة السابقة من الهجرة 20261202130000.

create or replace function private.sync_review_needed_notification(p_building_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_pending integer;
    v_body text;
begin
    select count(*) into v_pending
      from public.owner_payment_reports
     where building_id = p_building_id
       and status = 'pending';

    if v_pending = 0 then
        update public.notifications
           set read_at = now()
         where building_id = p_building_id
           and kind = 'review_needed'
           and read_at is null;
        return;
    end if;

    v_body := case
        when v_pending = 1 then 'بلاغ واحد بانتظار قرارك. افتح البلاغات وقرر: تقبله ولا ترفضه.'
        when v_pending = 2 then 'بلاغين بانتظار قرارك. افتح البلاغات وقرر فيهم.'
        when v_pending <= 10 then v_pending || ' بلاغات بانتظار قرارك. افتح البلاغات وقرر فيهم.'
        else v_pending || ' بلاغًا بانتظار قرارك. افتح البلاغات وقرر فيهم.'
    end;

    update public.notifications
       set body = v_body
     where building_id = p_building_id
       and kind = 'review_needed'
       and read_at is null
       and body <> v_body;
end;
$$;

revoke all on function private.sync_review_needed_notification(uuid) from public, anon, authenticated;

-- نفس دالة القبول بالحرف + نداء المزامنة قبل الإرجاع.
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
  if round(v_sum, 2) <> round(v_report.amount, 2) then
    raise exception 'amount_mismatch' using errcode = '22023';
  end if;

  insert into public.owner_payment_report_income (report_id, income_id)
  select p_report_id, x from unnest(p_income_ids) as x;

  update public.owner_payment_reports
     set status = 'accepted', decided_by = v_uid, decided_at = now(), updated_at = now()
   where id = p_report_id
   returning * into v_report;

  perform private.sync_review_needed_notification(v_report.building_id);

  return v_report;
exception
  when unique_violation then
    raise exception 'income_already_linked' using errcode = '23505';
end;
$$;

-- نفس دالة الرفض بالحرف + نداء المزامنة قبل الإرجاع.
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
     set status = 'rejected', decided_by = v_uid, decided_at = now(), updated_at = now(),
         decision_reason = nullif(btrim(coalesce(p_reason, '')), '')
   where id = p_report_id
   returning * into v_report;

  perform private.sync_review_needed_notification(v_report.building_id);

  return v_report;
end;
$$;
