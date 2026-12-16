-- إشعار «محتاج مراجعة»: أقدم بلاغ بالتفصيل + قرارات الملاك المستنية في نفس النص (16 ديسمبر 2026)
--
-- البند الأول: النص كان بيسرد لغاية ٣ بلاغات بأرقام لاتينية («شقة 12 بمبلغ 200.00 ج.م عن ديسمبر 2026»)،
--   فبقى يقول أقدم بلاغ معلّق بس، بالشكل اللي اتفقنا عليه:
--   «شقة ١٢ · ٢٧٥٫٠٠ ج.م · ديسمبر ٢٠٢٦»، ولو فيه أكتر من بلاغ الباقي عدد.
--
-- البند الثاني: صف قرار المالك في whatsapp_message_log (kind = report_decision، result = pending)
--   بيتكتب من التريجر (20261214020000) ومكنش بيوصل للمدير في أي إشعار، فالقرار بيفضل واقف لحد
--   ما يفتح طابور البلاغات بالصدفة. بقى عدده جزء من نفس الإشعار، والإشعار نفسه بقى بيطلع كمان
--   لما يكون فيه قرار مستني من غير بلاغات معلّقة.
--
-- الأرقام كلها عربية-هندية من private.arabic_digits، والكسر «٫» زي باقي التطبيق.
-- مفيش تغيير في الهوية: نفس النوع 'review_needed' ونفس dedupe_key اليومي ونفس مسار الشاشة،
-- فمفيش إشعار مكرر ولا عدّاد جديد على السيرفر.
--
-- ROLLBACK: إعادة تعريف public.notify_review_needed_if_needed من
--   20261214010000_review_needed_report_details.sql، وبعدها
--   drop function private.arabic_digits(text);

-- ١) تحويل الأرقام للعربي-هندي في مكان واحد. بيحوّل الأرقام والنقطة العشرية بس،
--    وأي حرف تاني (زي «أ» في رقم شقة) بيفضل زي ما هو.
create or replace function private.arabic_digits(p_text text)
returns text
language sql
immutable
set search_path = pg_catalog
as $function$
    select translate(coalesce(p_text, ''), '0123456789.', '٠١٢٣٤٥٦٧٨٩٫');
$function$;

revoke all on function private.arabic_digits(text) from public, anon, authenticated;

-- ٢) النص الجديد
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
    v_decisions integer;
    v_detail text;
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

        -- قرارات اتحسمت واتسجلت في السجل ومستنية إرسال (نفس مصدر عدّاد تاب التقارير).
        select count(*)
          into v_decisions
          from public.whatsapp_message_log w
         where w.building_id = v_building.id
           and w.kind = 'report_decision'
           and w.result = 'pending';

        continue when v_count = 0 and v_decisions = 0;

        -- أقدم بلاغ معلّق: شقة · مبلغ · شهر، بالأرقام العربية-الهندية.
        if v_count > 0 then
            select 'شقة ' || private.arabic_digits(coalesce(nullif(btrim(res.apartment_number), ''), '—'))
                   || ' · ' || private.arabic_digits(to_char(r.amount, 'FM999999990.00')) || ' ج.م'
                   || coalesce(' · ' || (
                        case
                          when coalesce(r.month, '') ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
                            then (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])
                                 [substring(r.month from 6 for 2)::int]
                                 || ' ' || private.arabic_digits(substring(r.month from 1 for 4))
                          when nullif(btrim(coalesce(r.month, '')), '') is not null then btrim(r.month)
                          else null
                        end
                      ), '')
              into v_detail
              from public.owner_payment_reports r
              left join public.residents res on res.id = r.resident_id
             where r.building_id = v_building.id
               and r.status = 'pending'
               and r.created_at <= now() - make_interval(hours => v_hours)
             order by r.created_at, r.id
             limit 1;
        end if;

        if v_count > 0 then
            v_body := case
                when v_count = 1 then 'بلاغ واحد مستني قرارك: ' || coalesce(v_detail, '') || '. افتح البلاغات وقرر.'
                when v_count = 2 then 'بلاغين مستنيين قرارك، أقدمهم: ' || coalesce(v_detail, '') || '، وفيه بلاغ تاني.'
                when v_count <= 10 then private.arabic_digits(v_count::text) || ' بلاغات مستنية قرارك، أقدمهم: '
                    || coalesce(v_detail, '') || '، و' || private.arabic_digits((v_count - 1)::text) || ' بلاغات تانية.'
                else private.arabic_digits(v_count::text) || ' بلاغًا مستني قرارك، أقدمهم: '
                    || coalesce(v_detail, '') || '، و' || private.arabic_digits((v_count - 1)::text) || ' بلاغًا تاني.'
            end;
        end if;

        -- القرارات المستنية: نفس زرار الشاشة بالنص، عشان المدير يعرف يعمل إيه من الإشعار نفسه.
        if v_decisions > 0 then
            v_body := concat_ws(' ', v_body, case
                when v_decisions = 1 then 'وفيه قرار مالك مستني إرسال على واتساب — افتح البلاغات واضغط «ابعت القرار على واتساب».'
                when v_decisions = 2 then 'وفيه قرارين مستنيين إرسال على واتساب — افتح البلاغات واضغط «ابعت القرار على واتساب».'
                when v_decisions <= 10 then 'وفيه ' || private.arabic_digits(v_decisions::text)
                    || ' قرارات مستنية إرسال على واتساب — افتح البلاغات واضغط «ابعت القرار على واتساب».'
                else 'وفيه ' || private.arabic_digits(v_decisions::text)
                    || ' قرارًا مستني إرسال على واتساب — افتح البلاغات واضغط «ابعت القرار على واتساب».'
            end);
        end if;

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
