\set ON_ERROR_STOP on
-- إثبات إن public.generate_due_notifications() آمنة للتكرار: استدعاء مرتين في نفس اليوم
-- بيسيب إشعار واحد لكل نوع، مش اتنين. ده اللي بيسمح للسيرفر (pg_cron) والمتصفح
-- (نسخة احتياطية) إنهم ينادوا نفس الدالة في نفس اليوم.
--
-- الفيكستشر بيشغّل مرة واحدة قبل الملفات دي (نفس عُرف tests/*.integration.sql)،
-- وكل حاجة هنا جوه ترانزاكشن وبترجع في الآخر.

BEGIN;

-- عمارة تجريبية بحساب واحد معلّق أقدم من ١٢ ساعة: ده اللي بيخلي «محتاج مراجعة» مستحق
-- النهاردة، فالدالة عندها حاجة تكتبها وبنشوف التكرار بعينه.
INSERT INTO public.buildings (
    id, name, manager_name, manager_phone, default_subscription,
    starting_balance, current_theme, state_version, primary_manager_id
) VALUES (
    '2b000000-0000-4000-8000-000000000001',
    'عمارة فحص التكرار',
    'مدير فحص',
    '+201555009900',
    300,
    0,
    'light',
    1,
    '10000000-0000-4000-8000-000000000001'
);

INSERT INTO public.residents (
    id, building_id, user_id, name, apartment_number, phone, monthly_amount, notes
) VALUES (
    '3b000000-0000-4000-8000-000000000001',
    '2b000000-0000-4000-8000-000000000001',
    NULL,
    'شقة فحص التكرار',
    '901',
    '+201555009901',
    300,
    'فحص تكرار الإشعارات المجدولة'
);

INSERT INTO public.owner_payment_reports (
    building_id, resident_id, month, amount, status, dedupe_key, created_at
) VALUES (
    '2b000000-0000-4000-8000-000000000001',
    '3b000000-0000-4000-8000-000000000001',
    'ديسمبر 2026',
    300,
    'pending',
    'probe-generate-due-notifications-1',
    now() - interval '2 days'
);

-- ١) الاستدعاء الأول: لازم يرجّع الشكل المتفق عليه ويكتب صف واحد.
DO $first$
DECLARE
    v_result jsonb;
    v_rows integer;
BEGIN
    v_result := public.generate_due_notifications();

    IF v_result IS NULL
       OR NOT (v_result ? 'backup_stale')
       OR NOT (v_result ? 'review_needed')
       OR NOT (v_result ? 'subscription_due') THEN
        RAISE EXCEPTION 'the aggregate must return the three counters, got: %', v_result;
    END IF;

    SELECT count(*) INTO v_rows
      FROM public.notifications
     WHERE building_id = '2b000000-0000-4000-8000-000000000001'
       AND kind = 'review_needed';

    IF v_rows <> 1 THEN
        RAISE EXCEPTION 'first call should write exactly one review_needed row, got %', v_rows;
    END IF;

    RAISE NOTICE 'first_call=% rows_after_first=%', v_result, v_rows;
END;
$first$;

-- ٢) الاستدعاء الثاني في نفس اليوم (ده اللي بيعمله المتصفح بعد ما الـcron اشتغل):
-- ممنوع يزوّد صف، وممنوع يرجّع عدّاد أكبر من صفر للنوع اللي اتكتب.
DO $second$
DECLARE
    v_result jsonb;
    v_rows integer;
BEGIN
    v_result := public.generate_due_notifications();

    SELECT count(*) INTO v_rows
      FROM public.notifications
     WHERE building_id = '2b000000-0000-4000-8000-000000000001'
       AND kind = 'review_needed';

    IF v_rows <> 1 THEN
        RAISE EXCEPTION 'the second call in the same day duplicated the row: % rows', v_rows;
    END IF;

    IF coalesce((v_result ->> 'review_needed')::int, -1) <> 0 THEN
        RAISE EXCEPTION 'the second call reported review_needed=% instead of 0', v_result ->> 'review_needed';
    END IF;

    RAISE NOTICE 'second_call=% rows_after_second=%', v_result, v_rows;
END;
$second$;

-- ٣) الجدولة نفسها: الـjob موجود على الدقيقة اللي بعد nudge المتأخرات.
DO $cron$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        IF NOT EXISTS (
            SELECT 1 FROM cron.job
             WHERE jobname = 'manzil-due-notifications'
               AND schedule = '5 7 * * *'
               AND active
        ) THEN
            RAISE EXCEPTION 'manzil-due-notifications is not scheduled at 07:05';
        END IF;
        RAISE NOTICE 'cron job present: manzil-due-notifications @ 5 7 * * *';
    ELSE
        RAISE NOTICE 'pg_cron is not installed in this database: schedule check skipped';
    END IF;
END;
$cron$;

ROLLBACK;
