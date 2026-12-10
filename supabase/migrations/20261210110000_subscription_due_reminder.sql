-- تذكير قبل ميعاد الاشتراك: ٣ أيام قبل subscription_due_day، إشعار واحد في الشهر لكل عمارة،
-- وبس لو فيه شقق لسه ما سددتش. التذكير اللي بعد الميعاد (collection_due من
-- private.queue_arrears_reminder_nudges) بيفضل زي ما هو — ده إضافة قبله مش بديل.
--
-- الاستدعاء: التطبيق لما المدير يفتح (نفس نمط public.notify_review_needed_if_needed).
-- العدد بيتحسب من الجداول نفسها بنفس معادلة المتأخرات (settlement + دفعات الاشتراك +
-- الدفعات المرتبطة بتسوية + إعفاء/خصم/رصيد سابق)، والشقق المعلّقة (resident_billing_status)
-- والشقق اللي لسه ما بدأش اشتراكها ما بتتحسبش.
--
-- مفتاح الـdedupe لكل شهر بيضمن إن الإشعار مايتكررش لنفس الشهر، وفيه كمان NOT EXISTS صريح
-- لأن target_scope ممكن يكون NULL فـON CONFLICT لوحده مش كفاية.
--
-- ROLLBACK: drop function if exists public.notify_subscription_due_if_needed(integer);

create or replace function public.notify_subscription_due_if_needed(p_days_before integer default 3)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_today date := (now() at time zone 'Africa/Cairo')::date;
    v_month_start date := date_trunc('month', (now() at time zone 'Africa/Cairo'))::date;
    v_month_names text[] := array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    v_label text;
    v_days integer := greatest(coalesce(p_days_before, 3), 1);
    v_dedupe_key text := 'subscription-due:' || to_char(date_trunc('month', (now() at time zone 'Africa/Cairo'))::date, 'YYYY-MM');
    v_building record;
    v_due_date date;
    v_left integer;
    v_unpaid integer;
    v_days_label text;
    v_units_label text;
    v_rows integer;
    v_inserted integer := 0;
begin
    v_label := v_month_names[extract(month from v_month_start)::int] || ' ' || extract(year from v_month_start)::int;

    for v_building in
        select b.id, greatest(least(b.subscription_due_day, 28), 1) as due_day
          from public.buildings b
         where auth.uid() is null or private.is_building_manager(b.id)
    loop
        v_due_date := v_month_start + (v_building.due_day - 1);
        v_left := v_due_date - v_today;

        -- نافذة الأيام اللي قبل الميعاد بس. بعد الميعاد التذكير القديم بيتولّى الأمر.
        continue when v_left < 1 or v_left > v_days;

        select count(*)
          into v_unpaid
          from public.residents r
         where r.building_id = v_building.id
           and r.monthly_amount > 0
           and (r.billing_start_month is null or r.billing_start_month <= v_month_start)
           and not exists (
             select 1
             from public.resident_billing_status suspended
             where suspended.resident_id = r.id
               and suspended.building_id = v_building.id
               and suspended.since_month <= v_month_start
               and v_month_start < suspended.review_month
           )
           and (
             coalesce((
               select settlement.amount
               from public.resident_adjustments settlement
               where settlement.building_id = v_building.id
                 and settlement.resident_id = r.id
                 and settlement.effective_month = v_month_start
                 and settlement.kind = 'settlement'
               limit 1
             ), r.monthly_amount)
             - coalesce((
               select sum(sub_payment.amount)
               from public.income sub_payment
               where sub_payment.building_id = v_building.id
                 and sub_payment.resident_id = r.id
                 and sub_payment.month = v_label
                 and sub_payment.purpose_code = 'subscription'
             ), 0)
             - coalesce((
               select sum(linked_payment.amount)
               from public.income linked_payment
               join public.resident_adjustments settlement_link
                 on settlement_link.id = linked_payment.settlement_adjustment_id
                and settlement_link.building_id = v_building.id
                and settlement_link.resident_id = r.id
                and settlement_link.effective_month = v_month_start
                and settlement_link.kind = 'settlement'
               where linked_payment.building_id = v_building.id
                 and linked_payment.resident_id = r.id
             ), 0)
             - coalesce((
               select sum(adjustment.amount)
               from public.resident_adjustments adjustment
               where adjustment.building_id = v_building.id
                 and adjustment.resident_id = r.id
                 and adjustment.effective_month = v_month_start
                 and adjustment.kind = any (array['waiver', 'discount', 'prior_balance'])
             ), 0)
             > 0
           );

        -- مفيش شقق مستحقة؟ مفيش إشعار. الشهر المسدد أو المقفول ما بيولّدش كلام.
        continue when v_unpaid = 0;

        v_days_label := case v_left
            when 1 then 'يوم واحد'
            when 2 then 'يومين'
            else v_left || ' أيام'
        end;
        v_units_label := case
            when v_unpaid = 1 then 'شقة واحدة'
            when v_unpaid = 2 then 'شقتين'
            when v_unpaid <= 10 then v_unpaid || ' شقق'
            else v_unpaid || ' شقة'
        end;

        insert into public.notifications (
            building_id, target_user_id, target_resident_id, kind, dedupe_key,
            title, body, severity, action_path, created_by
        )
        select
            v_building.id, null, null, 'collection_due', v_dedupe_key,
            'اشتراك الشهر قرّب',
            format('فاضل %s على اشتراك %s — %s لسه ما سددتش.', v_days_label, v_label, v_units_label),
            'warning', '#arrears-reminders', null
        where not exists (
            select 1 from public.notifications n
            where n.building_id = v_building.id
              and n.dedupe_key = v_dedupe_key
        )
        on conflict (building_id, target_scope, dedupe_key) do nothing;
        get diagnostics v_rows = row_count;
        v_inserted := v_inserted + v_rows;
    end loop;

    return v_inserted;
end;
$function$;

revoke all on function public.notify_subscription_due_if_needed(integer) from public, anon;
grant execute on function public.notify_subscription_due_if_needed(integer) to authenticated, service_role;
