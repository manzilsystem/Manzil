\set ON_ERROR_STOP on
-- الفيكستشر (tests/atomic-persistence.fixture.sql) بيتشغّل مرة واحدة في أول خطوة في نفس
-- الداتابيز (manzil_test). إعادة تشغيله هنا بتفشل بـ role "authenticated" already exists،
-- فبنمشي على نفس عُرف باقي ملفات tests/*.integration.sql: بنستخدم الداتابيز الجاهزة.

-- مالك واحد بأكتر من شقة: القيد اللي كان بيرفض الشقة التانية بيتشال،
-- والحسابات بتفضل منفصلة، وإشعارات المالك بقت تقول الشقة.
--
-- كل حاجة بعد الفيكستشر بتحصل جوه ترانزاكشن وبتترجع في الآخر (rollback)،
-- فالفحص بيثبت الشكل الجديد من غير ما يسيب أي كتابة على الداتابيز.

-- 0) الشكل اللي قبل الهجرة: residents.user_id unique، يعني شقة واحدة لكل حساب.
DO $baseline$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        JOIN pg_namespace ns ON ns.oid = rel.relnamespace
        WHERE ns.nspname = 'public' AND rel.relname = 'residents' AND con.contype = 'u'
          AND (
              SELECT array_agg(att.attname::text ORDER BY att.attname)
              FROM pg_attribute att
              WHERE att.attrelid = rel.oid AND att.attnum = ANY (con.conkey)
          ) = ARRAY['user_id']::text[]
    ) THEN
        RAISE EXCEPTION 'baseline is not the single-unit shape: residents.user_id has no UNIQUE constraint';
    END IF;
END;
$baseline$;

BEGIN;

-- رقم واحد = بروفايل واحد: الفهرس ده موجود في الإنتاج ومعمول هنا صراحة
-- عشان الفحص يتأكد إن الهجرة ما لمستهوش.
ALTER TABLE public.profiles ADD COLUMN phone text;
CREATE UNIQUE INDEX profiles_phone_unique_idx ON public.profiles (phone) WHERE phone IS NOT NULL;

\ir ../supabase/migrations/20261210090000_owner_multi_unit_profile.sql
\ir ../supabase/migrations/20261210091000_owner_notification_apartment_label.sql
\ir ../supabase/migrations/20261210092000_owner_report_decision_apartment_label.sql
-- مسار الإدخال (اللي بيشتغل وقت تسجيل الدفعة) دالة تانية، فمحتاج ملفه هو كمان.
\ir ../supabase/migrations/20261210093000_owner_income_insert_apartment_label.sql

-- 1) القيد اتشال من residents، وفهرس البحث المركّب اتعمل.
DO $shape$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        JOIN pg_namespace ns ON ns.oid = rel.relnamespace
        WHERE ns.nspname = 'public' AND rel.relname = 'residents' AND con.contype = 'u'
          AND (
              SELECT array_agg(att.attname::text ORDER BY att.attname)
              FROM pg_attribute att
              WHERE att.attrelid = rel.oid AND att.attnum = ANY (con.conkey)
          ) = ARRAY['user_id']::text[]
    ) THEN
        RAISE EXCEPTION 'residents.user_id is still UNIQUE after the migration';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_index idx
        WHERE idx.indrelid = 'public.residents'::regclass
          AND idx.indisunique
          AND idx.indpred IS NULL
          AND (
              SELECT array_agg(att.attname::text ORDER BY att.attname)
              FROM pg_attribute att
              WHERE att.attrelid = idx.indrelid AND att.attnum = ANY (idx.indkey)
          ) = ARRAY['user_id']::text[]
    ) THEN
        RAISE EXCEPTION 'a UNIQUE index on residents(user_id) survived the migration';
    END IF;

    IF to_regclass('public.residents_user_building_idx') IS NULL THEN
        RAISE EXCEPTION 'residents_user_building_idx was not created';
    END IF;
END;
$shape$;

-- 2) رقم واحد لسه بيفتح بروفايل واحد بس.
DO $phone_unique$
DECLARE
    v_first uuid := '11111111-1111-4111-8111-111111111111';
    v_second uuid := '22222222-2222-4222-8222-222222222222';
BEGIN
    INSERT INTO public.profiles (id, phone) VALUES (v_first, '+201000000001');
    BEGIN
        INSERT INTO public.profiles (id, phone) VALUES (v_second, '+201000000001');
        RAISE EXCEPTION 'profiles_phone_unique_idx no longer enforces one profile per phone';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;
    DELETE FROM public.profiles WHERE id = v_first;
END;
$phone_unique$;

-- 3) حساب واحد على شقتين في نفس العمارة.
DO $seed$
DECLARE
    v_building uuid := '33333333-3333-4333-8333-333333333333';
    v_manager uuid := '44444444-4444-4444-8444-444444444444';
    v_owner uuid := '55555555-5555-4555-8555-555555555555';
BEGIN
    INSERT INTO public.buildings (id, name) VALUES (v_building, 'برج الاختبار');
    INSERT INTO auth.users (id, email) VALUES
        (v_manager, 'manager@test.invalid'),
        (v_owner, 'owner@test.invalid');
    INSERT INTO public.profiles (id, phone) VALUES
        (v_manager, '+201000000002'),
        (v_owner, '+201000000003');
    INSERT INTO public.building_members (building_id, user_id, role)
    VALUES (v_building, v_manager, 'manager');

    INSERT INTO public.residents (id, building_id, user_id, name, apartment_number, monthly_amount)
    VALUES
        ('66666666-6666-4666-8666-666666666666', v_building, v_owner, 'مالك تجريبي', '4', 1300),
        ('77777777-7777-4777-8777-777777777777', v_building, v_owner, 'مالك تجريبي', '6', 900);

    IF (SELECT count(*) FROM public.residents WHERE user_id = v_owner) <> 2 THEN
        RAISE EXCEPTION 'one owner account could not hold two units';
    END IF;
END;
$seed$;

-- 4) التريجرين لسه شغالين بعد الهجرة وبعد الـREVOKE اللي في آخر الدالة:
--    المدير بيسجّل تحصيل على الشقتين بنفس الحساب (بصفة authenticated، مش superuser)،
--    والتريجر هو اللي بيكتب الإشعار — مفيش نداء مباشر للدالة هنا.
GRANT INSERT ON public.income TO authenticated;
ALTER TABLE public.income DISABLE ROW LEVEL SECURITY;
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);

SET LOCAL ROLE authenticated;
INSERT INTO public.income (id, building_id, resident_id, amount, month, created_by) VALUES
    ('88888888-8888-4888-8888-888888888888', '33333333-3333-4333-8333-333333333333',
     '66666666-6666-4666-8666-666666666666', 1300, '2026-11', '44444444-4444-4444-8444-444444444444'),
    ('99999999-9999-4999-8999-999999999999', '33333333-3333-4333-8333-333333333333',
     '77777777-7777-4777-8777-777777777777', 900, '2026-11', '44444444-4444-4444-8444-444444444444');
RESET ROLE;

DO $notifications$
DECLARE
    v_building uuid := '33333333-3333-4333-8333-333333333333';
    v_unit4 uuid := '66666666-6666-4666-8666-666666666666';
    v_unit6 uuid := '77777777-7777-4777-8777-777777777777';
    v_count integer;
    v_body4 text;
    v_body6 text;
    v_decision text;
BEGIN
    SELECT count(*) INTO v_count
    FROM public.notifications
    WHERE building_id = v_building AND dedupe_key LIKE 'income:%';
    IF v_count <> 2 THEN
        RAISE EXCEPTION 'expected two payment notifications (one per unit), got %', v_count;
    END IF;

    SELECT body INTO v_body4
    FROM public.notifications
    WHERE building_id = v_building AND target_resident_id = v_unit4
      AND dedupe_key = 'income:88888888-8888-4888-8888-888888888888';
    SELECT body INTO v_body6
    FROM public.notifications
    WHERE building_id = v_building AND target_resident_id = v_unit6
      AND dedupe_key = 'income:99999999-9999-4999-8999-999999999999';

    IF v_body4 IS NULL OR v_body6 IS NULL THEN
        RAISE EXCEPTION 'a per-unit payment notification is missing (unit4: %, unit6: %)', v_body4, v_body6;
    END IF;
    IF v_body4 NOT LIKE '%· شقة 4%' OR v_body4 LIKE '%شقة 6%' THEN
        RAISE EXCEPTION 'unit 4 notification does not name only its own apartment: %', v_body4;
    END IF;
    IF v_body6 NOT LIKE '%· شقة 6%' OR v_body6 LIKE '%شقة 4%' THEN
        RAISE EXCEPTION 'unit 6 notification does not name only its own apartment: %', v_body6;
    END IF;

    -- نفس الحاجة لإشعار قرار بلاغ الدفع. التريجر مش موجود في الفيكستشر المختصر،
    -- فالنص بيتقرا من تعريف الدالة نفسها بعد الهجرة.
    v_decision := pg_get_functiondef('private.notify_owner_report_decision()'::regprocedure);
    IF v_decision NOT LIKE '%'' · شقة '' || v_apartment%' THEN
        RAISE EXCEPTION 'report decision notification does not append the apartment';
    END IF;
    IF v_decision NOT LIKE '%#owner-receipts%' OR v_decision NOT LIKE '%#owner-reports%' THEN
        RAISE EXCEPTION 'report decision notification lost an action path';
    END IF;
END;
$notifications$;

\echo '--- owner multi-unit: per-unit payment notifications ---'
SELECT target_resident_id, dedupe_key, body
FROM public.notifications
WHERE building_id = '33333333-3333-4333-8333-333333333333'
  AND dedupe_key LIKE 'income:%'
ORDER BY target_resident_id;
\echo '--- end owner multi-unit ---'

ROLLBACK;

-- 5) الرجوع ساب الداتابيز زي ما كانت: القيد رجع، ومفيش صفوف جديدة.
DO $rolled_back$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        JOIN pg_namespace ns ON ns.oid = rel.relnamespace
        WHERE ns.nspname = 'public' AND rel.relname = 'residents' AND con.contype = 'u'
          AND (
              SELECT array_agg(att.attname::text ORDER BY att.attname)
              FROM pg_attribute att
              WHERE att.attrelid = rel.oid AND att.attnum = ANY (con.conkey)
          ) = ARRAY['user_id']::text[]
    ) THEN
        RAISE EXCEPTION 'the transaction did not roll back: residents.user_id is still not UNIQUE';
    END IF;

    IF EXISTS (SELECT 1 FROM public.residents WHERE apartment_number IN ('4', '6')) THEN
        RAISE EXCEPTION 'the transaction left resident rows behind';
    END IF;
END;
$rolled_back$;
