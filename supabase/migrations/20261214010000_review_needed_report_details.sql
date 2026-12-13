-- إشعار «فيه بلاغ دفع مستني قرارك» يقول المبلغ والشقة والشهر (14 ديسمبر 2026)
--
-- المشكلة: النص كان عدد بلاغات بس («بلاغ واحد بانتظار قرارك») من غير مبلغ ولا شقة
-- ولا شهر، فالمدير لازم يفتح الشاشة عشان يعرف هو بيسأل عن إيه.
--
-- الحل: النص بيتبني من صفوف البلاغات نفسها (مش من العميل):
--   • بلاغ واحد  → «بلاغ من شقة ١٢ بمبلغ ٢٠٠.٠٠ ج.م عن ديسمبر ٢٠٢٦ …»
--   • لغاية ٣    → سطر لكل بلاغ
--   • أكتر من ٣  → أول ٣ أسطر + «وN بلاغات تانية بانتظار قرارك»
-- الشهر المخزّن YYYY-MM بيتحول لعربي زي باقي التطبيق، والمبلغ بنفس صيغة إشعار الساكن.
--
-- مفيش تغيير في الهوية: نفس dedupe_key اليومي ونفس النوع ومسار الشاشة، فمفيش تكرار
-- إشعارات ولا عدّاد جديد.
--
-- ROLLBACK: إعادة تعريف public.notify_review_needed_if_needed من
-- 20261209200000_notification_review_needed.sql.

create or replace function public.notify_review_needed_if_needed(p_min_hours integer default 12)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_hours integer := greatest(coalesce(p_min_hours, 12), 1);
    v_building record;
    v_count integer;
    v_lines text;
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

        -- تفاصيل أقدم ٣ بلاغات: الشقة والمبلغ والشهر، بنفس صياغة إشعار الساكن.
        select string_agg(line, ' · ' order by created_at, id)
          into v_lines
          from (
            select r.id,
                   r.created_at,
                   'شقة ' || coalesce(nullif(btrim(res.apartment_number), ''), '—')
                     || ' بمبلغ ' || to_char(r.amount, 'FM999999990.00') || ' ج.م'
                     || coalesce(' عن ' || (
                          case
                            when coalesce(r.month, '') ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
                              then (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])
                                   [substring(r.month from 6 for 2)::int] || ' ' || substring(r.month from 1 for 4)
                            when nullif(btrim(coalesce(r.month, '')), '') is not null then btrim(r.month)
                            else null
                          end
                        ), '') as line
              from public.owner_payment_reports r
              left join public.residents res on res.id = r.resident_id
             where r.building_id = v_building.id
               and r.status = 'pending'
               and r.created_at <= now() - make_interval(hours => v_hours)
             order by r.created_at, r.id
             limit 3
          ) details;

        v_body := case
            when v_count = 1 then 'بلاغ واحد بانتظار قرارك: ' || coalesce(v_lines, '')
                || '. افتح البلاغات وقرر: تقبله ولا ترفضه.'
            when v_count <= 3 then v_count || ' بلاغات بانتظار قرارك: ' || coalesce(v_lines, '')
                || '. افتح البلاغات وقرر فيهم.'
            else 'بلاغات بانتظار قرارك: ' || coalesce(v_lines, '')
                || '، و' || (v_count - 3) || ' بلاغات تانية. افتح البلاغات وقرر فيهم.'
        end;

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
