-- إشعار المصروف كان بيفتح تبويب المصاريف (#tab-expenses) ومش بيقول أنهي حركة،
-- والـrouter في js/access.js بيفهم '#expense-<uuid>' وبيوصل على الحركة نفسها.
-- الفرق: التبويب بيوديك على قايمة، والمسار الدقيق بيوديك على المصروف اللي الإشعار بيتكلم عنه.
--
-- المفتاح 'expense:<uuid>' مكتوب من المنتج (20261209180000) فمفيش حاجة جديدة تتخزّن:
-- التريجر بيقرأ نفس الـuuid ويكتب المسار الدقيق وقت الـinsert.
--
-- الصفوف اللي اتكتبت قبل كده بتتصلح في نفس الهجرة: protect_notification_fields
-- بيرفض تغيير action_path من غير مدير، فبنقفله جوه الترانزاكشن ده بس ونرجّعه فورًا.
-- الرجوع (rollback): القيم القديمة كانت null أو '#tab-expenses'، والصفوف نفسها بتفضل موجودة.

create or replace function private.point_expense_notification_at_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expense text;
begin
  if new.kind <> 'expense' then
    return new;
  end if;

  v_expense := substring(
    coalesce(new.dedupe_key, '')
    from '^expense:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$'
  );

  -- مفتاح مش بالشكل المتوقع: نسيب المنتج زي ما هو بدل ما نخمّن.
  if v_expense is null then
    return new;
  end if;

  new.action_path := '#expense-' || lower(v_expense);
  return new;
end;
$$;

revoke all on function private.point_expense_notification_at_movement() from public;

drop trigger if exists notifications_point_expense_at_movement on public.notifications;
create trigger notifications_point_expense_at_movement
  before insert on public.notifications
  for each row execute function private.point_expense_notification_at_movement();

comment on function private.point_expense_notification_at_movement() is
  'يوجّه إشعار المصروف على الحركة نفسها (#expense-<uuid>) بدل تبويب المصاريف.';

-- ١) المصاريف: من التبويب العام (أو مسار فاضي) على الحركة نفسها.
alter table public.notifications disable trigger protect_notification_fields;

update public.notifications
   set action_path = '#expense-' || lower(substring(dedupe_key from '^expense:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$'))
 where kind = 'expense'
   and dedupe_key ~ '^expense:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
   and (action_path is null or btrim(action_path) = '' or action_path = '#tab-expenses');

-- ٢) أي إشعار شغل تاني من غير مسار: وجهته الافتراضية حسب نوعه وجمهوره.
--    (announcement مستثنى: نوع محجوز مش بيتبعت، ومكانه القديم كان مالوش علاقة بالحاجة.)
update public.notifications
   set action_path = case
         when kind = 'payment' and target_user_id is not null and target_resident_id is not null
           then '#ownerPaymentHistoryTitle'
         when kind = 'payment' then '/?tab=reports&report=arrears'
         when kind = 'collection_due' then '#arrears-reminders'
         when kind = 'review_needed' then '/?tab=reports&report=arrears'
         when kind = 'backup_stale' then '#settings-backup'
       end
 where (kind = 'payment' or kind = 'collection_due' or kind = 'review_needed' or kind = 'backup_stale')
   and (action_path is null or btrim(action_path) = '');

alter table public.notifications enable trigger protect_notification_fields;

-- التحقق: مفيش إشعار شغل بلا مسار بعد الهجرة.
do $$
declare
  v_orphans integer;
begin
  select count(*) into v_orphans
    from public.notifications
   where kind <> 'announcement'
     and (action_path is null or btrim(action_path) = '');
  if v_orphans > 0 then
    raise exception 'still % work notifications without an action_path', v_orphans;
  end if;
end;
$$;

-- proof branch only: touches a migration file so the gate sees one
