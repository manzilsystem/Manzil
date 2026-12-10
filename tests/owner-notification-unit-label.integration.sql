\set ON_ERROR_STOP on
-- إثبات على السكيما المولّدة من الهجرات نفسها (خطوة local-seed في CI، مش على الإنتاج):
-- حساب مالك واحد على شقتين في نفس العمارة، المدير بيسجّل تحصيل على كل شقة،
-- فبيطلع إشعار لكل شقة لوحده، نصه فيه رقم شقته، ومساره بيفتح الإيصالات،
-- ونفس الدفعة ما بتتكررش (dedupe_key = income:<id> + الفهرس الفريد على الإشعارات).
--
-- بنستخدم نفس عُرف باقي ملفات tests/*.integration.sql: فيكستشر جاهز، وكل حاجة
-- جوه ترانزاكشن بيرجع في الآخر (ROLLBACK) فما بيسيبش أي كتابة.

BEGIN;

-- تريجر الـpush بيكلم الشبكة؛ بنقفله في الترانزاكشن ده بس (بيرجع مع الـROLLBACK).
ALTER TABLE public.notifications DISABLE TRIGGER notifications_notify_push;

-- 1) الحساب والعمارة والشقتين.
DO $seed$
DECLARE
    v_building uuid := '2b000000-0000-4000-8000-0000000000aa';
    v_manager  uuid := '10000000-0000-4000-8000-000000000001';
    v_owner    uuid := '10000000-0000-4000-8000-000000000099';
BEGIN
    INSERT INTO auth.users (id, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES (
        v_owner, 'authenticated', 'authenticated', now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{"full_name":"مالك بوحدتين فحص","phone":"+201555009977"}'::jsonb, now(), now()
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profiles (id, full_name, phone)
    VALUES (v_owner, 'مالك بوحدتين فحص', '+201555009977')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.buildings (id, name, primary_manager_id)
    VALUES (v_building, 'عمارة فحص شقة N', v_manager)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.building_members (building_id, user_id, role)
    VALUES (v_building, v_manager, 'manager')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.residents (id, building_id, user_id, name, apartment_number, phone, monthly_amount, notes)
    VALUES
      ('3b000000-0000-4000-8000-0000000000a1', v_building, v_owner,
       'مالك بوحدتين فحص', '1', '+201555009977', 300, 'فحص شقة N — الوحدة ١'),
      ('3b000000-0000-4000-8000-0000000000a2', v_building, v_owner,
       'مالك بوحدتين فحص', '2', '+201555009977', 300, 'فحص شقة N — الوحدة ٢')
    ON CONFLICT (id) DO NOTHING;

    IF (SELECT count(*) FROM public.residents WHERE user_id = v_owner) <> 2 THEN
        RAISE EXCEPTION 'the owner account does not hold two units in the same building';
    END IF;
END;
$seed$;

-- 2) المدير بيسجّل تحصيل على الشقتين بصفة authenticated (مش superuser)،
--    والتريجر هو اللي بيكتب الإشعار — مفيش نداء مباشر للدالة هنا.
GRANT INSERT ON public.income TO authenticated;
ALTER TABLE public.income DISABLE ROW LEVEL SECURITY;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

SET LOCAL ROLE authenticated;
INSERT INTO public.income (id, building_id, resident_id, amount, month, purpose_code, paid_at, notes, created_by)
VALUES
  ('4b000000-0000-4000-8000-0000000000b1', '2b000000-0000-4000-8000-0000000000aa',
   '3b000000-0000-4000-8000-0000000000a1', 300, 'ديسمبر 2026', 'subscription', now(),
   'فحص شقة N — الوحدة ١', '10000000-0000-4000-8000-000000000001'),
  ('4b000000-0000-4000-8000-0000000000b2', '2b000000-0000-4000-8000-0000000000aa',
   '3b000000-0000-4000-8000-0000000000a2', 300, 'ديسمبر 2026', 'subscription', now(),
   'فحص شقة N — الوحدة ٢', '10000000-0000-4000-8000-000000000001');
RESET ROLE;

-- 3) إشعار لكل شقة، رقم الشقة في النص، وفعل واحد مشترك.
DO $test$
DECLARE
    v_building uuid := '2b000000-0000-4000-8000-0000000000aa';
    v_owner    uuid := '10000000-0000-4000-8000-000000000099';
    v_unit1    uuid := '3b000000-0000-4000-8000-0000000000a1';
    v_unit2    uuid := '3b000000-0000-4000-8000-0000000000a2';
    v_count integer;
    v_body_1 text;
    v_body_2 text;
    v_action_1 text;
    v_action_2 text;
BEGIN
    SELECT count(*) INTO v_count
      FROM public.notifications
     WHERE building_id = v_building
       AND target_user_id = v_owner
       AND kind = 'payment';
    IF v_count <> 2 THEN
        RAISE EXCEPTION 'expected one payment notification per unit (2), got %', v_count;
    END IF;

    SELECT body, action_path INTO v_body_1, v_action_1
      FROM public.notifications
     WHERE building_id = v_building AND target_resident_id = v_unit1
       AND dedupe_key = 'income:4b000000-0000-4000-8000-0000000000b1';
    SELECT body, action_path INTO v_body_2, v_action_2
      FROM public.notifications
     WHERE building_id = v_building AND target_resident_id = v_unit2
       AND dedupe_key = 'income:4b000000-0000-4000-8000-0000000000b2';

    IF v_body_1 IS NULL OR v_body_2 IS NULL THEN
        RAISE EXCEPTION 'a per-unit payment notification is missing (unit1=%, unit2=%)', v_body_1, v_body_2;
    END IF;
    IF position('· شقة 1' in v_body_1) = 0 OR position('· شقة 2' in v_body_1) > 0 THEN
        RAISE EXCEPTION 'unit 1 notification does not name only its own apartment: %', v_body_1;
    END IF;
    IF position('· شقة 2' in v_body_2) = 0 OR position('· شقة 1' in v_body_2) > 0 THEN
        RAISE EXCEPTION 'unit 2 notification does not name only its own apartment: %', v_body_2;
    END IF;
    IF coalesce(v_action_1, '') = '' OR coalesce(v_action_2, '') = '' THEN
        RAISE EXCEPTION 'every owner notification needs an action_path (unit1=%, unit2=%)', v_action_1, v_action_2;
    END IF;
    IF v_action_1 <> v_action_2 THEN
        RAISE EXCEPTION 'the same owner action should be used for both units: % vs %', v_action_1, v_action_2;
    END IF;

    -- نفس الدفعة ما بتعملش إشعار تاني: الفهرس الفريد على (building, scope, dedupe_key) بيرفضه.
    BEGIN
        INSERT INTO public.notifications (
            building_id, target_user_id, target_resident_id,
            kind, dedupe_key, title, body, severity, action_path
        )
        VALUES (
            v_building, v_owner, v_unit1,
            'payment', 'income:4b000000-0000-4000-8000-0000000000b1',
            'تم تسجيل تحصيل', v_body_1, 'success', v_action_1
        );
        RAISE EXCEPTION 'the same income row produced a second notification';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;

    SELECT count(*) INTO v_count
      FROM public.notifications
     WHERE building_id = v_building AND target_user_id = v_owner AND kind = 'payment';
    IF v_count <> 2 THEN
        RAISE EXCEPTION 'payment notifications changed after the duplicate attempt: %', v_count;
    END IF;
END;
$test$;

\echo '--- owner notification unit label (migrations schema) ---'
SELECT target_resident_id, dedupe_key, body, action_path
FROM public.notifications
WHERE building_id = '2b000000-0000-4000-8000-0000000000aa'
  AND kind = 'payment'
ORDER BY target_resident_id;
\echo '--- end owner notification unit label ---'

ROLLBACK;
