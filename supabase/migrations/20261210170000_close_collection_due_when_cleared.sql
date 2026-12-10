-- إشعار التذكير (`collection_due`) كان بيفضل مفتوح في المركز بعد ما الشقق تسدّد.
-- القاعدة في `docs/notification-lifecycle.md`: الإشعار اللي وراه فعل بيتقفل لما الفعل يتم.
-- الفعل هنا «تحصيل المتأخرات»، وشرط الإغلاق: مفيش شقة في العمارة لسه عليها متأخرات للشهر ده.
--
-- الإغلاق = `read_at` (نفس عُرف `backup_stale` و`review_needed`): الصف بيفضل للتاريخ،
-- وبيختفي من «غير المقروء» ومن شارة الرئيسية.
--
-- المعادلة هي نفس معادلة المتأخرات المستخدمة في المولّدين (settlement + دفعات الاشتراك +
-- الدفعات المرتبطة بتسوية + إعفاء/خصم/رصيد سابق)، والشقق المعلّقة واللي لسه ما بدأش
-- اشتراكها ما بتتحسبش — عشان الإغلاق ما يخالفش التوليد.
--
-- ROLLBACK:
--   drop trigger if exists income_close_collection_due on public.income;
--   drop trigger if exists adjustments_close_collection_due on public.resident_adjustments;
--   drop trigger if exists billing_status_close_collection_due on public.resident_billing_status;
--   drop trigger if exists residents_close_collection_due on public.residents;
--   drop function if exists private.on_arrears_change_close_collection_due();
--   drop function if exists private.close_collection_due_notifications(uuid);
--   drop function if exists private.building_month_has_arrears(uuid, date);

-- 1) هل الشهر ده لسه فيه متأخرات في العمارة؟
create or replace function private.building_month_has_arrears(p_building uuid, p_month_start date)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $function$
    select exists (
        select 1
        from public.residents r
        where r.building_id = p_building
          and r.monthly_amount > 0
          and (r.billing_start_month is null or r.billing_start_month <= p_month_start)
          and not exists (
              select 1
              from public.resident_billing_status suspended
              where suspended.resident_id = r.id
                and suspended.building_id = p_building
                and suspended.since_month <= p_month_start
                and p_month_start < suspended.review_month
          )
          and (
              coalesce((
                  select settlement.amount
                  from public.resident_adjustments settlement
                  where settlement.building_id = p_building
                    and settlement.resident_id = r.id
                    and settlement.effective_month = p_month_start
                    and settlement.kind = 'settlement'
                  limit 1
              ), r.monthly_amount)
              - coalesce((
                  select sum(sub_payment.amount)
                  from public.income sub_payment
                  where sub_payment.building_id = p_building
                    and sub_payment.resident_id = r.id
                    and sub_payment.month = (
                        (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])[extract(month from p_month_start)::int]
                        || ' ' || extract(year from p_month_start)::int
                    )
                    and sub_payment.purpose_code = 'subscription'
              ), 0)
              - coalesce((
                  select sum(linked_payment.amount)
                  from public.income linked_payment
                  join public.resident_adjustments settlement_link
                    on settlement_link.id = linked_payment.settlement_adjustment_id
                   and settlement_link.building_id = p_building
                   and settlement_link.resident_id = r.id
                   and settlement_link.effective_month = p_month_start
                   and settlement_link.kind = 'settlement'
                  where linked_payment.building_id = p_building
                    and linked_payment.resident_id = r.id
              ), 0)
              - coalesce((
                  select sum(adjustment.amount)
                  from public.resident_adjustments adjustment
                  where adjustment.building_id = p_building
                    and adjustment.resident_id = r.id
                    and adjustment.effective_month = p_month_start
                    and adjustment.kind = any (array['waiver', 'discount', 'prior_balance'])
              ), 0)
              > 0
          )
    );
$function$;

revoke all on function private.building_month_has_arrears(uuid, date) from public, anon, authenticated;

-- 2) اقفل كل تذكير مفتوح لشهر اتسدد.
--    المفتاح `arrears-nudge:YYYY-MM` (بعد الميعاد) و`subscription-due:YYYY-MM` (قبل الميعاد).
create or replace function private.close_collection_due_notifications(p_building uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_row record;
    v_month date;
    v_closed integer := 0;
begin
    if p_building is null then
        return 0;
    end if;

    for v_row in
        select id, dedupe_key
        from public.notifications
        where building_id = p_building
          and kind = 'collection_due'
          and read_at is null
          and (dedupe_key like 'arrears-nudge:%' or dedupe_key like 'subscription-due:%')
    loop
        begin
            v_month := to_date(substring(v_row.dedupe_key from '([0-9]{4}-[0-9]{2})$') || '-01', 'YYYY-MM-DD');
        exception when others then
            v_month := null;
        end;

        -- مفتاح مش مفهوم؟ ما نلمسش الصف بدل ما نقفله غلط.
        continue when v_month is null;
        continue when private.building_month_has_arrears(p_building, v_month);

        update public.notifications
           set read_at = now(),
               updated_at = now()
         where id = v_row.id
           and read_at is null;
        v_closed := v_closed + 1;
    end loop;

    return v_closed;
end;
$function$;

revoke all on function private.close_collection_due_notifications(uuid) from public, anon, authenticated;

-- 3) التريجر: أي تغيير بيغيّر المتأخرات بيحاول يقفل التذكير.
create or replace function private.on_arrears_change_close_collection_due()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_building uuid;
begin
    -- في DELETE مفيش NEW أصلاً، وقراءة حقل من record مش متعيّن بترمي خطأ.
    if tg_op = 'DELETE' then
        v_building := old.building_id;
    else
        v_building := new.building_id;
    end if;

    perform private.close_collection_due_notifications(v_building);
    return null;
end;
$function$;

revoke all on function private.on_arrears_change_close_collection_due() from public, anon, authenticated;

drop trigger if exists income_close_collection_due on public.income;
create trigger income_close_collection_due
after insert or update or delete on public.income
for each row execute function private.on_arrears_change_close_collection_due();

drop trigger if exists adjustments_close_collection_due on public.resident_adjustments;
create trigger adjustments_close_collection_due
after insert or update or delete on public.resident_adjustments
for each row execute function private.on_arrears_change_close_collection_due();

drop trigger if exists billing_status_close_collection_due on public.resident_billing_status;
create trigger billing_status_close_collection_due
after insert or update or delete on public.resident_billing_status
for each row execute function private.on_arrears_change_close_collection_due();

-- تغيير قيمة الاشتراك أو بداية الفوترة بيغيّر المتأخرات برضه.
drop trigger if exists residents_close_collection_due on public.residents;
create trigger residents_close_collection_due
after update of monthly_amount, billing_start_month on public.residents
for each row execute function private.on_arrears_change_close_collection_due();
