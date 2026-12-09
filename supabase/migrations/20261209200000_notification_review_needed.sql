-- «محتاج مراجعة»: بلاغ دفع معلق بقاله وقت من غير قرار.
--
-- النوع الجديد بيروح لجرس المدير (target_user_id = null زي المصروفات والمتأخرات)،
-- وإشعار واحد لكل عمارة في اليوم عن طريق dedupe_key، والمفتاح في الإعدادات بيقفل
-- الصف قبل الإدراج (private.notifications_respect_preferences)، فمفيش push ولا عدّاد.
--
-- الاستدعاء: التطبيق لما المدير يفتح (public.notify_review_needed_if_needed).
-- العدد بيتحسب من owner_payment_reports نفسها، مش من العميل، والمدير ما يقدرش
-- يزوّد رقم أو يستنفد عدّاد اليوم بقيمة من عنده.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
    check (kind in ('unpaid','partial','payment','expense','collection_due','backup_stale','announcement','review_needed'));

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

        -- نفس صياغة الرئيسية بالحرف (بلاغ واحد / بلاغين / بلاغات / بلاغًا) عشان الرقم يبان مظبوط في كل حالة.
        v_body := case
            when v_count = 1 then 'بلاغ واحد بانتظار قرارك. افتح البلاغات وقرر: تقبله ولا ترفضه.'
            when v_count = 2 then 'بلاغين بانتظار قرارك. افتح البلاغات وقرر فيهم.'
            when v_count <= 10 then v_count || ' بلاغات بانتظار قرارك. افتح البلاغات وقرر فيهم.'
            else v_count || ' بلاغًا بانتظار قرارك. افتح البلاغات وقرر فيهم.'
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
