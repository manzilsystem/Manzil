-- إشعار «فيه بلاغ دفع مستني قرارك» يقول إيه البلاغ فعلًا (14 ديسمبر 2026)
--
-- المشكلة: نص الإشعار كان عدّاد بس («بلاغ واحد بانتظار قرارك»)، من غير مبلغ ولا شقة
-- ولا شهر. المدير لازم يفتح الشاشة ويعمل بحث بنفسه عشان يعرف هو بيقرر في إيه.
--
-- الحل: نص واحد مشترك (private.review_needed_body) بيبني سطور البلاغات المعلّقة:
--   «شقة ١٢ — أ / أحمد: ٢٠٠٫٠٠ ج.م عن ديسمبر ٢٠٢٦»
-- لحد ٣ بلاغات، وبعدها سطر بالباقي. الدالتين اللي بيكتبوا النص (الإدخال بعد ١٢ ساعة
-- والمزامنة بعد كل قرار) بيستخدموه، فالنص مايتفرّقش بينهم تاني.
--
-- الصفوف القديمة متتلمسش: التحديث بيمشي على الإشعارات غير المقروءة بس، وزي ما هي
-- هتتحدّث في المزامنة الجاية لما يحصل قرار.
--
-- ROLLBACK: إعادة تعريف الدالتين من 20261209200000 و20261210150000، ثم
--   drop function if exists private.review_needed_body(uuid);

-- ١) نص الإشعار: تفاصيل البلاغات المعلّقة، مش عدّاد.
create or replace function private.review_needed_body(p_building_id uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public, private
as $function$
    with pending as (
        select r.created_at,
               coalesce(nullif(btrim(res.apartment_number), ''), '—') as apartment,
               coalesce(nullif(btrim(res.name), ''), '') as owner_name,
               r.amount,
               case
                   when coalesce(btrim(r.month), '') ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
                       then (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])
                            [substring(btrim(r.month) from 6 for 2)::int] || ' ' || substring(btrim(r.month) from 1 for 4)
                   else null
               end as month_label
          from public.owner_payment_reports r
          left join public.residents res on res.id = r.resident_id
         where r.building_id = p_building_id
           and r.status = 'pending'
         order by r.created_at
    ), counted as (
        select count(*) as total from pending
    ), shown as (
        select * from pending order by created_at desc limit 3
    )
    select case
        when (select total from counted) = 0 then null
        else (
            select string_agg(
                       'شقة ' || apartment
                       || case when owner_name <> '' then ' — ' || owner_name else '' end
                       || ': ' || to_char(amount, 'FM999999990.00') || ' ج.م'
                       || coalesce(' عن ' || month_label, ''),
                       E'\n' order by created_at desc)
              from shown
        )
        || case
               when (select total from counted) > 3
                   then E'\n' || 'و' || to_char((select total from counted) - 3, 'FM999999990') || ' بلاغات تانية.'
               else ''
           end
        || E'\n' || 'افتح البلاغات وقرر: تقبله ولا ترفضه.'
    end;
$function$;

revoke all on function private.review_needed_body(uuid) from public, anon, authenticated;

-- ٢) الإدخال بعد ١٢ ساعة: نفس النص المشترك.
create or replace function public.notify_review_needed_if_needed(p_min_hours integer default 12)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_hours integer := greatest(coalesce(p_min_hours, 12), 1);
    v_building record;
    v_count integer;
    v_body text;
    v_rows integer;
    v_inserted integer := 0;
begin
    for v_building in
        select b.id
          from public.buildings b
         where auth.uid() is null or private.is_building_manager(b.id)
    loop
        select count(*)
          into v_count
          from public.owner_payment_reports r
         where r.building_id = v_building.id
           and r.status = 'pending'
           and r.created_at <= now() - make_interval(hours => v_hours);

        continue when v_count = 0;

        v_body := private.review_needed_body(v_building.id);
        continue when v_body is null;

        insert into public.notifications
            (building_id, target_user_id, target_resident_id, kind, dedupe_key, title, body, severity, action_path)
        values
            (v_building.id, null, null, 'review_needed',
             'review_needed:' || to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
             'فيه بلاغ دفع مستني قرارك',
             v_body,
             'warning',
             '/?tab=reports&report=arrears')
        on conflict do nothing;
        get diagnostics v_rows = row_count;
        v_inserted := v_inserted + v_rows;
    end loop;
    return v_inserted;
end;
$function$;

revoke all on function public.notify_review_needed_if_needed(integer) from public, anon;
grant execute on function public.notify_review_needed_if_needed(integer) to authenticated, service_role;

-- ٣) المزامنة بعد أي قرار: نفس النص المشترك بدل العدّاد.
create or replace function private.sync_review_needed_notification(p_building_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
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

    v_body := private.review_needed_body(p_building_id);
    if v_body is null then
        return;
    end if;

    update public.notifications
       set body = v_body
     where building_id = p_building_id
       and kind = 'review_needed'
       and read_at is null
       and body <> v_body;
end;
$function$;

revoke all on function private.sync_review_needed_notification(uuid) from public, anon, authenticated;
