-- جدولتين cron شغالين على الإنتاج وعمرهم ما دخلوا هجرة:
--   manzil-arrears-reminder-nudge  0 7 * * *  (من supabase/manual/20261126_arrears_reminder_nudge.sql)
--   manzil-daily-error-check       0 6 * * *  (اتعملوا من لوحة Supabase، ومش في الريبو خالص)
-- أي بيئة مبنية من الهجرات كانت بتقوم من غير الجدولتين، فالتذكيرات وفحص الأخطاء
-- بيشتغلوا في الإنتاج بس. الهجرة دي بتسجّل اللي مش موجود وبتسيب الموجود على حاله
-- (مفيش churn على الإنتاج: نفس الـjobid ونفس الأمر).
-- ROLLBACK: select cron.unschedule('manzil-arrears-reminder-nudge'); select cron.unschedule('manzil-daily-error-check');

do $cron$
begin
    if not exists (select 1 from pg_extension where extname = 'pg_cron') then
        raise notice 'pg_cron مش مفعّل: فعّله من Database > Extensions وأعد تشغيل الملف.';
        return;
    end if;

    if not exists (select 1 from cron.job where jobname = 'manzil-arrears-reminder-nudge') then
        perform cron.schedule(
            'manzil-arrears-reminder-nudge',
            '0 7 * * *',
            'select private.queue_arrears_reminder_nudges()'
        );
        raise notice 'manzil-arrears-reminder-nudge scheduled at 07:00 daily';
    end if;

    -- فحص أخطاء التطبيق بينادي دالة edge بسر من vault، والسر موجود في الإنتاج بس،
    -- فبنسجّلها بس لما يكون فيه سر — عشان بيئة جديدة تفضل نضيفة.
    if exists (select 1 from pg_extension where extname = 'supabase_vault')
       and exists (select 1 from vault.decrypted_secrets where name = 'manzil_cron_secret')
       and not exists (select 1 from cron.job where jobname = 'manzil-daily-error-check') then
        perform cron.schedule(
            'manzil-daily-error-check',
            '0 6 * * *',
            $cmd$select net.http_post(url := 'https://musvcrkljccubwbcrtjs.supabase.co/functions/v1/monitor-client-errors', headers := '{"Content-Type":"application/json"}'::jsonb, body := jsonb_build_object('cron','daily_error_check','secret',(select decrypted_secret from vault.decrypted_secrets where name='manzil_cron_secret')));$cmd$
        );
        raise notice 'manzil-daily-error-check scheduled at 06:00 daily';
    end if;
end
$cron$;
