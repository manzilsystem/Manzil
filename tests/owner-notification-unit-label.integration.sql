\set ON_ERROR_STOP on
-- إثبات حقيقي لتوليد إشعار المالك: دفعة على شقة ١ ودفعة على شقة ٢ لنفس حساب المالك،
-- كل إشعار بيطلع لوحده، نصه فيه رقم شقته («· شقة 1» / «· شقة 2»)، ومساره بيفتح الإيصالات،
-- وإدخال تاني لنفس الدفعة ما بيكررش الإشعار.
--
-- بيتشغّل على السكيما المولّدة من الهجرات (local-seed)، والترانزاكشن بيرجع في الآخر.
BEGIN;

-- trigger الـpush بيكلم الشبكة؛ بنقفله في الترانزاكشن ده بس (بيرجع مع الـROLLBACK).
ALTER TABLE public.notifications DISABLE TRIGGER notifications_notify_push;

-- حساب مالك رابع (الـseed بيعمل تلاتة).
INSERT INTO auth.users (id, aud, role, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES (
    '10000000-0000-4000-8000-000000000099', 'authenticated', 'authenticated',
    extensions.crypt('unit-label-2026', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"مالك بوحدتين فحص","phone":"+201555009977"}'::jsonb, now(), now()
);

INSERT INTO public.buildings (id, name, manager_name, manager_phone, default_subscription, starting_balance, current_theme, primary_manager_id)
SELECT '2b000000-0000-4000-8000-0000000000aa', 'عمارة فحص شقة N', 'مدير فحص', '+201555009900', 300, 0, 'light', p.id
  FROM public.profiles p
 WHERE p.id = '10000000-0000-4000-8000-000000000001';

INSERT INTO public.residents (id, building_id, user_id, name, apartment_number, phone, monthly_amount, notes)
VALUES
  ('3b000000-0000-4000-8000-0000000000a1', '2b000000-0000-4000-8000-0000000000aa',
   '10000000-0000-4000-8000-000000000099', 'مالك بوحدتين فحص', '1', '+201555009977', 300, 'فحص شقة N — الوحدة ١'),
  ('3b000000-0000-4000-8000-0000000000a2', '2b000000-0000-4000-8000-0000000000aa',
   '10000000-0000-4000-8000-000000000099', 'مالك بوحدتين فحص', '2', '+201555009977', 300, 'فحص شقة N — الوحدة ٢');

DO $test$
DECLARE
    v_body_1 text;
    v_body_2 text;
    v_action_1 text;
    v_action_2 text;
    v_count integer;
BEGIN
    INSERT INTO public.income (building_id, resident_id, amount, month, purpose_code, paid_at, notes, created_by)
    VALUES
      ('2b000000-0000-4000-8000-0000000000aa', '3b000000-0000-4000-8000-0000000000a1', 300, 'ديسمبر 2026', 'subscription', now(), 'فحص شقة N', '10000000-0000-4000-8000-000000000001'),
      ('2b000000-0000-4000-8000-0000000000aa', '3b000000-0000-4000-8000-0000000000a2', 300, 'ديسمبر 2026', 'subscription', now(), 'فحص شقة N', '10000000-0000-4000-8000-000000000001');

    SELECT count(*) INTO v_count
      FROM public.notifications
     WHERE building_id = '2b000000-0000-4000-8000-0000000000aa'
       AND target_user_id = '10000000-0000-4000-8000-000000000099'
       AND kind = 'payment';
    IF v_count <> 2 THEN
        RAISE EXCEPTION 'expected one payment notification per unit (2), got %', v_count;
    END IF;

    SELECT body, action_path INTO v_body_1, v_action_1
      FROM public.notifications
     WHERE building_id = '2b000000-0000-4000-8000-0000000000aa'
       AND target_resident_id = '3b000000-0000-4000-8000-0000000000a1';
    SELECT body, action_path INTO v_body_2, v_action_2
      FROM public.notifications
     WHERE building_id = '2b000000-0000-4000-8000-0000000000aa'
       AND target_resident_id = '3b000000-0000-4000-8000-0000000000a2';

    IF position('· شقة 1' in v_body_1) = 0 THEN
        RAISE EXCEPTION 'unit 1 notification must name its unit, got: %', v_body_1;
    END IF;
    IF position('· شقة 2' in v_body_2) = 0 THEN
        RAISE EXCEPTION 'unit 2 notification must name its unit, got: %', v_body_2;
    END IF;
    IF coalesce(v_action_1, '') = '' OR coalesce(v_action_2, '') = '' THEN
        RAISE EXCEPTION 'every owner notification needs an action_path (unit1=%, unit2=%)', v_action_1, v_action_2;
    END IF;
    IF v_action_1 <> v_action_2 THEN
        RAISE EXCEPTION 'the same owner action should be used for both units: % vs %', v_action_1, v_action_2;
    END IF;

    -- تشغيل تاني لنفس الدفعة: مفيش صف جديد.
    INSERT INTO public.income (building_id, resident_id, amount, month, purpose_code, paid_at, notes, created_by)
    VALUES ('2b000000-0000-4000-8000-0000000000aa', '3b000000-0000-4000-8000-0000000000a1', 300, 'ديسمبر 2026', 'subscription', now(), 'فحص شقة N — تكرار', '10000000-0000-4000-8000-000000000001');
    SELECT count(*) INTO v_count
      FROM public.notifications
     WHERE building_id = '2b000000-0000-4000-8000-0000000000aa'
       AND target_user_id = '10000000-0000-4000-8000-000000000099'
       AND kind = 'payment';
    RAISE NOTICE 'unit1_body=% unit2_body=% action=% rows_after_second=%', v_body_1, v_body_2, v_action_1, v_count;
END;
$test$;

ROLLBACK;
