-- إشعار قرار بلاغ الدفع بقى وراه فعل.
--
-- القرار اللي أخده محمد: مفيش زرار «سجل دفعاتك» جديد — القسم موجود أصلًا في
-- البوابة باسم «إيصالات دفعاتك». اللي كان ناقص إن الإشعار نفسه طريق مسدود:
-- title + body + «اعتبره مقروءًا» وبس. فبقى الإشعار بيفتح القسم اللي بيتكلم عنه:
--   • اتقبل  → «إيصالات دفعاتك» (الدفعة اتسجلت هناك فعلًا).
--   • اترفض  → «بلاغات الدفع» (السبب وإعادة الإرسال هناك).
--
-- إضافي بحت: نفس التريجر، بس بقى بيكتب action_path. مفيش شاشة جديدة ومفيش
-- جدول جديد ومفيش تغيير على قيد kind. المسارات محصورة في اتنين والعميل هو اللي
-- بيترجمهم لأقسام البوابة (js/access.js: OWNER_NOTIFICATION_TARGETS).
--
-- ملاحظة: صف الإشعار بيتكتب مرة واحدة لكل بلاغ (dedupe_key)، فلو نفس البلاغ
-- اتحسم تاني الصف بيفضل على أول قرار بنصه ومساره — الاتنين متسقين مع بعض.

create or replace function private.notify_owner_report_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_amount text;
  v_month text;
  v_reason text;
  v_body text;
  v_action text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if new.status not in ('accepted', 'rejected') then
    return new;
  end if;

  select r.user_id into v_user
  from public.residents r
  where r.id = new.resident_id;

  -- شقة من غير حساب بوابة مالهاش إشعار جوه التطبيق.
  if v_user is null then
    return new;
  end if;

  v_amount := to_char(new.amount, 'FM999999990.00');
  v_month := nullif(trim(coalesce(new.month, '')), '');
  v_reason := nullif(trim(coalesce(new.decision_reason, '')), '');

  -- الشهر مخزّن YYYY-MM؛ الرسالة بتقول «ديسمبر 2026» زي باقي التطبيق.
  if v_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    v_month := (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])
      [substring(v_month from 6 for 2)::int] || ' ' || substring(v_month from 1 for 4);
  end if;

  if new.status = 'accepted' then
    v_body := 'اتقبل بلاغ الدفعة بمبلغ ' || v_amount || ' ج.م'
      || coalesce(' عن ' || v_month, '')
      || '، واتسجلت في تحصيلات العمارة. شكرًا لالتزامك.';
    v_action := '#owner-receipts';
  else
    v_body := 'بلاغ الدفعة بمبلغ ' || v_amount || ' ج.م'
      || coalesce(' عن ' || v_month, '')
      || ' اترفض'
      || coalesce(': ' || v_reason, '')
      || '. كلّم المدير لو محتاج توضيح.';
    v_action := '#owner-reports';
  end if;

  insert into public.notifications
    (building_id, target_user_id, target_resident_id, kind, dedupe_key, title, body, severity, action_path, created_by)
  values (
    new.building_id,
    v_user,
    new.resident_id,
    'payment',
    'owner_report_decision:' || new.id::text,
    case when new.status = 'accepted' then 'بلاغ دفعتك اتقبل' else 'بلاغ دفعتك اترفض' end,
    v_body,
    case when new.status = 'accepted' then 'success' else 'warning' end,
    v_action,
    new.decided_by
  )
  on conflict (building_id, target_scope, dedupe_key) do update set updated_at = now();

  return new;
exception
  when others then
    -- إشعار فاشل مايفشلش قرار المدير أبدًا.
    return new;
end;
$$;

revoke all on function private.notify_owner_report_decision() from public, anon, authenticated;

-- ROLLBACK:
--   إعادة تعريف الدالة بالنسخة اللي قبل الهجرة (action_path = null):
--   supabase/migrations/20261207151000_owner_payment_decision_notification.sql
