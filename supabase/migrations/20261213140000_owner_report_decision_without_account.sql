-- قرار بلاغ الدفع يوصل للساكن اللي كان بلا حساب، لحظة ما يربط حسابه (13 ديسمبر 2026)
--
-- المشكلة: تريجر notify_owner_report_decision بيرجع بدري لو الساكن مالوش user_id،
-- فالقرار مكانش بيوصل لأي مكان في التطبيق بعد كده.
--
-- ليه مش بنسجّل الإشعار وقت القرار بـ target_user_id = null: قيد
-- notifications_target_check بيمنع كده (إشعار موجّه لساكن لازم يكون له حساب)،
-- وتغييره تعديل في جدول أساسي — مؤجل بعد التسليم.
--
-- الحل: القرار متسجل أصلًا من لحظة حسمه في صف البلاغ + السجل الأمني، والساكن
-- بيشوفه في سجل بلاغاته أول ما يدخل. اللي ناقص كان الإشعار، فبقى بيتولّد لحظة
-- ربط الحساب من نفس صف البلاغ — بنفس النص ونفس الـdedupe_key اللي التريجر
-- بيكتبهم، عشان مايبقاش فيه مصدرين لنص واحد.
--
-- ROLLBACK: إعادة تعريف الدالتين من 20261210092000_owner_report_decision_apartment_label.sql
-- و 20261210220000_owner_notifications_on_unit_link.sql.

-- ١) بانِي إشعار القرار: مصدر واحد للنص، بينده من التريجر ومن التعويض عند الربط
create or replace function private.owner_report_decision_notification(p_report_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report record;
  v_user uuid;
  v_apartment text;
  v_amount text;
  v_month text;
  v_reason text;
  v_body text;
  v_action text;
begin
  select r.building_id, r.resident_id, r.status, r.amount, r.month,
         r.decision_reason, r.decided_by
    into v_report
  from public.owner_payment_reports r
  where r.id = p_report_id;

  if v_report.building_id is null then
    return;
  end if;
  if v_report.status not in ('accepted', 'rejected') then
    return;
  end if;

  select resident.user_id, resident.apartment_number
    into v_user, v_apartment
  from public.residents resident
  where resident.id = v_report.resident_id;

  -- شقة من غير حساب بوابة: القرار محفوظ في صف البلاغ، والإشعار بيتولّد لحظة الربط.
  if v_user is null then
    return;
  end if;

  v_amount := to_char(v_report.amount, 'FM999999990.00');
  v_month := nullif(trim(coalesce(v_report.month, '')), '');
  v_reason := nullif(trim(coalesce(v_report.decision_reason, '')), '');

  -- الشهر مخزّن YYYY-MM؛ الرسالة بتقول «ديسمبر 2026» زي باقي التطبيق.
  if v_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    v_month := (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])
      [substring(v_month from 6 for 2)::int] || ' ' || substring(v_month from 1 for 4);
  end if;

  if v_report.status = 'accepted' then
    v_body := 'اتقبل بلاغ الدفعة بمبلغ ' || v_amount || ' ج.م'
      || coalesce(' عن ' || v_month, '')
      || coalesce(' · شقة ' || v_apartment, '')
      || '، واتسجلت في تحصيلات العمارة. شكرًا لالتزامك.';
    v_action := '#owner-receipts';
  else
    v_body := 'بلاغ الدفعة بمبلغ ' || v_amount || ' ج.م'
      || coalesce(' عن ' || v_month, '')
      || coalesce(' · شقة ' || v_apartment, '')
      || ' اترفض'
      || coalesce(': ' || v_reason, '')
      || '. كلّم المدير لو محتاج توضيح.';
    v_action := '#owner-reports';
  end if;

  insert into public.notifications
    (building_id, target_user_id, target_resident_id, kind, dedupe_key, title, body, severity, action_path, created_by)
  values (
    v_report.building_id,
    v_user,
    v_report.resident_id,
    'payment',
    'owner_report_decision:' || p_report_id::text,
    case when v_report.status = 'accepted' then 'بلاغ دفعتك اتقبل' else 'بلاغ دفعتك اترفض' end,
    v_body,
    case when v_report.status = 'accepted' then 'success' else 'warning' end,
    v_action,
    v_report.decided_by
  )
  on conflict (building_id, target_scope, dedupe_key) do update set updated_at = now();
end;
$$;

revoke all on function private.owner_report_decision_notification(uuid) from public, anon, authenticated;

-- ٢) التريجر: نفس السلوك القديم، بس بينده الدالة المشتركة
create or replace function private.notify_owner_report_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if new.status not in ('accepted', 'rejected') then
    return new;
  end if;

  perform private.owner_report_decision_notification(new.id);
  return new;
exception
  when others then
    -- إشعار فاشل مايفشلش قرار المدير أبدًا.
    return new;
end;
$$;

revoke all on function private.notify_owner_report_decision() from public, anon, authenticated;

-- ٣) التعويض عند ربط الحساب: كل بلاغ محسوم لسه مالوش إشعار بيتولّد له إشعار
create or replace function private.backfill_owner_notifications_on_unit_link()
returns trigger
language plpgsql
security definer
set search_path TO 'pg_catalog', 'public', 'private'
as $function$
declare
    v_payment record;
    v_report uuid;
    v_reference text;
    v_dedupe_key text;
begin
    if new.user_id is null then
        return new;
    end if;

    for v_payment in
        select payment.id, payment.notes
        from public.income payment
        where payment.building_id = new.building_id
          and payment.resident_id = new.id
        order by payment.paid_at, payment.id
    loop
        perform private.sync_owner_income_notification(
            new.building_id,
            new.id,
            v_payment.id,
            v_payment.notes,
            true
        );

        v_reference := substring(
            coalesce(v_payment.notes, '')
            from '^دفعة موزعة ([A-F0-9]{12}) [(][0-9]+/[0-9]+[)]'
        );
        v_dedupe_key := case
            when v_reference is not null then 'income-batch:' || v_reference
            else 'income:' || v_payment.id::text
        end;

        update public.notifications
        set read_at = coalesce(read_at, now())
        where building_id = new.building_id
          and target_resident_id = new.id
          and dedupe_key = v_dedupe_key;
    end loop;

    -- قرارات البلاغات اللي اتحسمت قبل ما الشقة يكون لها حساب.
    for v_report in
        select report.id
        from public.owner_payment_reports report
        where report.building_id = new.building_id
          and report.resident_id = new.id
          and report.status in ('accepted', 'rejected')
        order by report.created_at, report.id
    loop
        perform private.owner_report_decision_notification(v_report);
    end loop;

    return new;
exception
    -- تعويض الإشعارات مايوقفش ربط الشقة: لو حصل خطأ هنا، الربط بيكمل والإشعارات تتعوّض بعدين.
    when others then
        raise warning 'owner notification backfill skipped for resident %: %', new.id, sqlerrm;
        return new;
end;
$function$;
