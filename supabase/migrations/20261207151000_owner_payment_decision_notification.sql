-- إشعار المالك بقرار بلاغ الدفع، جوه البرنامج.
--
-- لما المدير يقبل أو يرفض بلاغ، المالك بياخد صف في notifications مستهدف ليه هو
-- (target_user_id = صاحب الشقة)، فالبل يظهر في جرس الإشعارات في بوابة المالك،
-- والتريجر الموجود `notifications_notify_push` بيبعته push تلقائيًا لو الجهاز
-- مسجّل إشعارات. لو المستخدم قافل الإشعارات من الإعدادات، اشتراك الجهاز بيتشال
-- ومفيش push، والإشعار بيفضل جوه التطبيق زي أي إشعار تاني.
--
-- إضافي بحت: تريجر جديد بس. مفيش تغيير على الجداول ولا على دوال القبول/الرفض،
-- فأي مسار بيحسم بلاغ (واجهة، RPC، إصلاح يدوي) بياخد نفس الإشعار.
--
-- kind = 'payment' موجود في قيد notifications من الأول، فمفيش أي تعديل على القيد.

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
  else
    v_body := 'بلاغ الدفعة بمبلغ ' || v_amount || ' ج.م'
      || coalesce(' عن ' || v_month, '')
      || ' اترفض'
      || coalesce(': ' || v_reason, '')
      || '. كلّم المدير لو محتاج توضيح.';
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
    null,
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

drop trigger if exists owner_payment_reports_notify_decision on public.owner_payment_reports;
create trigger owner_payment_reports_notify_decision
  after update of status on public.owner_payment_reports
  for each row execute function private.notify_owner_report_decision();

-- ROLLBACK:
--   drop trigger if exists owner_payment_reports_notify_decision on public.owner_payment_reports;
--   drop function if exists private.notify_owner_report_decision();
--   delete from public.notifications where dedupe_key like 'owner_report_decision:%';
