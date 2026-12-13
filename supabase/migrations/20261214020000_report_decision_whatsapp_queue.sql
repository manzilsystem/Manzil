-- قرار بلاغ ساكن بلا حساب: الرسالة تتسجل في سجل واتساب (14 ديسمبر 2026)
--
-- المشكلة: نوع الرسالة 'report_decision' كان محجوز في whatsapp_message_log من
-- 202602160000، لكن مفيش أي كود بيسجّله. فالساكن اللي مالوش حساب ومش بيروح له
-- إشعار في التطبيق كان بيفضل من غير أي مسار تواصل بعد قرار المدير.
--
-- الحل: لما المدير يحسم بلاغ مالك مالوش حساب ومفيش له رقم، بنسجّل صف «معلّق» في
-- whatsapp_message_log بـ phone = null، فيبان في السجل إن فيه قرار مستني رقم بدل
-- ما يضيع. أما لو عنده رقم، الزرار اللي في شاشة البلاغات بيسجّل الرسالة وقت
-- الإرسال نفسه (opened ثم confirmed/failed)، فمفيش صف مبدئي يتكرر معاه.
-- الصف بيتسجل مرة واحدة لكل بلاغ (receipt_ref = رقم البلاغ)، فالقرار يتعدّل من
-- غير ما يتكرر.
--
-- ليه مش إرسال تلقائي: إرسال واتساب من السيرفر محتاج WhatsApp Business API (مدفوع)
-- ومحمد طالب أدوات مجانية بالكامل. فالرسالة بتتسجل كمعلقة، والمدير بيبعتها من نفس
-- الزرار الموجود في شاشة البلاغات (wa.me) — واللي بيسجل 'opened' بعدها.
--
-- ROLLBACK: حذف الصفوف kind='report_decision' ثم
--   drop function private.queue_owner_report_decision_whatsapp(uuid);
--   وإعادة تعريف private.notify_owner_report_decision من
--   20261213140000_owner_report_decision_without_account.sql، وإرجاع القيد القديم.

-- ١) السجل يقبل صف «معلّق» بدون رقم
alter table public.whatsapp_message_log
    alter column phone drop not null;

alter table public.whatsapp_message_log
    drop constraint if exists whatsapp_message_log_result_check;
alter table public.whatsapp_message_log
    add constraint whatsapp_message_log_result_check
    check (result in ('pending', 'opened', 'confirmed', 'failed'));

alter table public.whatsapp_message_log
    drop constraint if exists whatsapp_message_log_phone_check;
alter table public.whatsapp_message_log
    add constraint whatsapp_message_log_phone_check
    check (phone is null or char_length(phone) between 6 and 20);

-- ٢) تسجيل الرسالة عند القرار
create or replace function private.queue_owner_report_decision_whatsapp(p_report_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_report record;
    v_phone text;
    v_apartment text;
    v_name text;
    v_user uuid;
begin
    select r.building_id, r.resident_id, r.status, r.decided_by
      into v_report
      from public.owner_payment_reports r
     where r.id = p_report_id;

    if v_report.building_id is null then
        return;
    end if;
    if v_report.status not in ('accepted', 'rejected') then
        return;
    end if;

    select res.user_id,
           nullif(btrim(coalesce(res.phone, '')), ''),
           nullif(btrim(coalesce(res.apartment_number, '')), ''),
           nullif(btrim(coalesce(res.name, '')), '')
      into v_user, v_phone, v_apartment, v_name
      from public.residents res
     where res.id = v_report.resident_id;

    -- عنده حساب: الإشعار في التطبيق كفاية، ومفيش رسالة خارجية.
    if v_user is not null then
        return;
    end if;

    -- عنده رقم: الإرسال بيسجّل نفسه من الشاشة، فمفيش صف مبدئي هنا.
    if v_phone is not null and char_length(v_phone) between 6 and 20 then
        return;
    end if;

    if exists (
        select 1 from public.whatsapp_message_log w
         where w.building_id = v_report.building_id
           and w.kind = 'report_decision'
           and w.receipt_ref = p_report_id::text
    ) then
        return;
    end if;

    insert into public.whatsapp_message_log
        (id, building_id, kind, resident_id, receipt_ref, apartment, owner_name, phone, result, created_by)
    values
        (gen_random_uuid(), v_report.building_id, 'report_decision', v_report.resident_id,
         p_report_id::text, left(coalesce(v_apartment, ''), 40), left(coalesce(v_name, ''), 120),
         null, 'pending', v_report.decided_by);
end;
$function$;

revoke all on function private.queue_owner_report_decision_whatsapp(uuid) from public, anon, authenticated;

-- ٣) التريجر بيسجّل الرسالة بعد ما القرار يتسجل (نفس حماية الفشل)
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
  perform private.queue_owner_report_decision_whatsapp(new.id);
  return new;
exception
  when others then
    -- إشعار أو رسالة فاشلة مايفشلوش قرار المدير أبدًا.
    return new;
end;
$$;

revoke all on function private.notify_owner_report_decision() from public, anon, authenticated;
