-- مركز الإشعارات: مصدر واحد للإشعارات اللي وقتها بيحدده الساعة.
--
-- قبل كده تلات إشعارات (backup_stale, review_needed, subscription_due قبل الميعاد) كانت
-- بتتولّد بس لما المدير يفتح التطبيق. يعني التذكير اللي اتعمل عشان يمنع التأخير كان
-- محتاج المدير يفتح التطبيق قبل الميعاد — وده بيقلب الفكرة.
--
-- الحل: الدالة دي بتجمّع التلاتة في مكان واحد، والـpg_cron بيناديها كل يوم الصبح من غير
-- ما حد يفتح حاجة، والتطبيق بينادي **نفس الدالة** كنسخة احتياطية لما المدير يفتح.
-- مفيش منطق مكرر: التلاتة الأصليين هما اللي بيحسبوا، والدالة دي بس بتنسّق.
--
-- التكرار مش خطر: كل نوع عنده dedupe_key وon conflict do nothing، فاستدعاء السيرفر
-- واستدعاء المتصفح في نفس اليوم بيسيبوا صف واحد. وفشل نوع واحد مش بيمنع التانيين.
create or replace function public.generate_due_notifications(
    p_max_backup_hours integer default 30,
    p_min_review_hours integer default 12,
    p_days_before integer default 3
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_backup integer := 0;
    v_review integer := 0;
    v_subscription integer := 0;
begin
    begin
        v_backup := coalesce(public.notify_backup_stale_if_needed(p_max_backup_hours), 0);
    exception when others then
        raise warning 'generate_due_notifications: backup_stale failed: %', sqlerrm;
    end;

    begin
        v_review := coalesce(public.notify_review_needed_if_needed(p_min_review_hours), 0);
    exception when others then
        raise warning 'generate_due_notifications: review_needed failed: %', sqlerrm;
    end;

    begin
        v_subscription := coalesce(public.notify_subscription_due_if_needed(p_days_before), 0);
    exception when others then
        raise warning 'generate_due_notifications: subscription_due failed: %', sqlerrm;
    end;

    return jsonb_build_object(
        'backup_stale', v_backup,
        'review_needed', v_review,
        'subscription_due', v_subscription
    );
end;
$function$;

revoke all on function public.generate_due_notifications(integer, integer, integer) from public, anon;
grant execute on function public.generate_due_notifications(integer, integer, integer) to authenticated, service_role;

-- الجدولة: نفس اليوم اللي فيه nudge المتأخرات (0 7 * * *)، بس بعدها بخمس دقايق عشان
-- ما يتزاحموش على نفس الدقيقة. لو pg_cron مش مفعّل، الهجرة بتعدي بصوت عالي في اللوج
-- بدل ما تفشل، والنسخة الاحتياطية في المتصفح بتفضل شغالة.
do $cron$
begin
    if exists (select 1 from pg_extension where extname = 'pg_cron') then
        perform cron.unschedule(jobid) from cron.job where jobname = 'manzil-due-notifications';
        perform cron.schedule('manzil-due-notifications', '5 7 * * *', 'select public.generate_due_notifications()');
        raise notice 'manzil-due-notifications scheduled at 07:05 daily';
    else
        raise notice 'pg_cron is not enabled: enable it in Database > Extensions, then re-run this file to create the schedule.';
    end if;
end
$cron$;
