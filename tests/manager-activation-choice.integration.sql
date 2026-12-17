\set ON_ERROR_STOP on

-- الموافقة على طلب تسجيل مدير: اختيار الطريقة (ضم على مبنى الموافق / مبنى جديد له).
--
-- اللي بيتأكد هنا:
--   ١. النداء القديم بوسيطين لسه شغال وبيعمل نفس السلوك القديم (ضم على مبنى الموافق).
--   ٢. مدير عادي ما يقدرش يعمل مبنى جديد — بيترفض قبل أي كتابة، والحساب بيفضل مجمّد.
--   ٣. صاحب المنصة بس هو اللي ينشئ مبنى جديد من الموافقة، والاسم الافتراضي «مبنى <الاسم>».
--   ٤. الرفض لسه شغال بنفس الشكل.
--
-- الفحص بيشتغل على السكيما المولّدة من الهجرات (خطوة local-seed في CI، مش على الإنتاج).
-- كل حاجة جوه ترانزاكشن وبترجع في الآخر (rollback).

BEGIN;

DO $seed$
DECLARE
    v_admin    uuid := '50000000-0000-4000-8000-0000000000a1';
    v_manager  uuid := '50000000-0000-4000-8000-0000000000a2';
    v_pending1 uuid := '50000000-0000-4000-8000-0000000000a3';
    v_pending2 uuid := '50000000-0000-4000-8000-0000000000a4';
    v_pending3 uuid := '50000000-0000-4000-8000-0000000000a5';
    v_building uuid := '50000000-0000-4000-8000-0000000000b1';
BEGIN
    INSERT INTO auth.users (id, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES
        (v_admin,    'authenticated', 'authenticated', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"صاحب المنصة فحص"}'::jsonb, now(), now()),
        (v_manager,  'authenticated', 'authenticated', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"مدير موجود فحص"}'::jsonb, now(), now()),
        (v_pending1, 'authenticated', 'authenticated', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"مدير طالب واحد"}'::jsonb, now(), now()),
        (v_pending2, 'authenticated', 'authenticated', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"مدير طالب اتنين"}'::jsonb, now(), now()),
        (v_pending3, 'authenticated', 'authenticated', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"مدير طالب تلاتة"}'::jsonb, now(), now())
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profiles (id, full_name, phone, status)
    VALUES
        (v_admin,    'صاحب المنصة فحص', '201000008801', 'active'),
        (v_manager,  'مدير موجود فحص',  '201000008802', 'active'),
        (v_pending1, 'مدير طالب واحد',  '201000008803', 'frozen'),
        (v_pending2, 'مدير طالب اتنين', '201000008804', 'frozen'),
        (v_pending3, 'مدير طالب تلاتة', '201000008805', 'frozen')
    ON CONFLICT (id) DO UPDATE SET status = excluded.status, full_name = excluded.full_name, phone = excluded.phone;

    INSERT INTO public.platform_admins (user_id, note) VALUES (v_admin, 'فحص الموافقة')
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.buildings (id, name, primary_manager_id)
    VALUES (v_building, 'مبنى المدير الموجود', v_manager)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.building_members (building_id, user_id, role)
    VALUES (v_building, v_manager, 'manager')
    ON CONFLICT DO NOTHING;
END;
$seed$;

-- ١) النداء القديم (وسيطين) بيعمل «ضم على مبناي» زي الأول.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-0000000000a2', true);
DO $legacy_call$
DECLARE
    v_result json;
    v_count integer;
BEGIN
    v_result := public.respond_manager_activation('50000000-0000-4000-8000-0000000000a3', true);
    IF v_result->>'ok' IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'legacy call failed: %', v_result;
    END IF;
    IF v_result->>'mode' IS DISTINCT FROM 'join' THEN
        RAISE EXCEPTION 'legacy call mode=% (expected join)', v_result->>'mode';
    END IF;
    IF (v_result->>'building_id')::uuid <> '50000000-0000-4000-8000-0000000000b1' THEN
        RAISE EXCEPTION 'legacy call attached the manager to another building';
    END IF;
    SELECT count(*) INTO v_count FROM public.building_members
     WHERE building_id = '50000000-0000-4000-8000-0000000000b1'
       AND user_id = '50000000-0000-4000-8000-0000000000a3'
       AND role = 'manager';
    IF v_count <> 1 THEN RAISE EXCEPTION 'membership was not created by the legacy call'; END IF;
END;
$legacy_call$;

-- ٢) مدير عادي ما يقدرش ينشئ مبنى من الموافقة.
DO $plain_manager_new_building$
DECLARE
    v_result json;
    v_buildings integer;
    v_status text;
BEGIN
    SELECT count(*) INTO v_buildings FROM public.buildings;
    v_result := public.respond_manager_activation('50000000-0000-4000-8000-0000000000a4', true, 'new_building', 'مبنى محاولة');
    IF v_result->>'ok' IS DISTINCT FROM 'false' OR v_result->>'error' IS DISTINCT FROM 'platform_admin_only' THEN
        RAISE EXCEPTION 'a plain manager created a building from an approval: %', v_result;
    END IF;
    IF (SELECT count(*) FROM public.buildings) <> v_buildings THEN
        RAISE EXCEPTION 'a rejected approval still created a building';
    END IF;
    SELECT status INTO v_status FROM public.profiles WHERE id = '50000000-0000-4000-8000-0000000000a4';
    IF v_status <> 'frozen' THEN RAISE EXCEPTION 'the rejected account was unfrozen (status=%)', v_status; END IF;
END;
$plain_manager_new_building$;
RESET ROLE;

-- ٣) صاحب المنصة: مبنى جديد باسم صريح، ثم مبنى تاني بالاسم الافتراضي.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-0000000000a1', true);
DO $admin_new_building$
DECLARE
    v_result json;
BEGIN
    v_result := public.respond_manager_activation('50000000-0000-4000-8000-0000000000a4', true, 'new_building', 'مبنى الطالب الجديد');
    IF v_result->>'ok' IS DISTINCT FROM 'true' OR v_result->>'mode' IS DISTINCT FROM 'new_building' THEN
        RAISE EXCEPTION 'platform admin could not create a building from an approval: %', v_result;
    END IF;
END;
$admin_new_building$;
RESET ROLE;

-- التحقق من الصفوف بصلاحية المالك: جلسة صاحب المنصة مش بتشوف سجل التدقيق (RLS)
-- ولا صفوف المبنى الجديد اللي هو مش عضو فيه.
DO $verify_admin_new_building$
DECLARE
    v_building uuid;
    v_row public.buildings%rowtype;
    v_status text;
    v_audit integer;
    v_sec integer;
BEGIN
    SELECT id INTO v_building FROM public.buildings WHERE name = 'مبنى الطالب الجديد';
    IF v_building IS NULL THEN RAISE EXCEPTION 'the approval did not create the building'; END IF;

    SELECT * INTO v_row FROM public.buildings WHERE id = v_building;
    IF v_row.primary_manager_id <> '50000000-0000-4000-8000-0000000000a4' THEN
        RAISE EXCEPTION 'the new building has another primary manager';
    END IF;

    SELECT status INTO v_status FROM public.profiles WHERE id = '50000000-0000-4000-8000-0000000000a4';
    IF v_status <> 'active' THEN RAISE EXCEPTION 'the approved account is still %', v_status; END IF;

    -- المدير الجديد ما اتضمش لأي مبنى تاني
    IF EXISTS (
        SELECT 1 FROM public.building_members
         WHERE user_id = '50000000-0000-4000-8000-0000000000a4'
           AND building_id <> v_building
    ) THEN
        RAISE EXCEPTION 'the new building manager was attached to another building too';
    END IF;

    SELECT count(*) INTO v_audit FROM public.audit_logs
     WHERE building_id = v_building AND action = 'إنشاء عقار';
    IF v_audit <> 1 THEN RAISE EXCEPTION 'audit row for the approval-created building = %', v_audit; END IF;

    SELECT count(*) INTO v_sec FROM public.security_audit
     WHERE building_id = v_building AND table_name = 'buildings' AND operation = 'INSERT';
    IF v_sec <> 1 THEN RAISE EXCEPTION 'trusted audit row for the building insert = %', v_sec; END IF;
END;
$verify_admin_new_building$;

-- الاسم الافتراضي لما الموافق ما يبعتش اسم
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-0000000000a1', true);
DO $admin_default_name$
DECLARE
    v_result json;
BEGIN
    v_result := public.respond_manager_activation('50000000-0000-4000-8000-0000000000a5', true, 'new_building');
    IF v_result->>'ok' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'default-name approval failed: %', v_result; END IF;
END;
$admin_default_name$;
RESET ROLE;

DO $verify_default_name$
DECLARE
    v_name text;
BEGIN
    SELECT name INTO v_name FROM public.buildings
     WHERE primary_manager_id = '50000000-0000-4000-8000-0000000000a5';
    IF v_name IS DISTINCT FROM 'مبنى مدير طالب تلاتة' THEN RAISE EXCEPTION 'default building name=%', v_name; END IF;
END;
$verify_default_name$;

-- ٤) الرفض لسه شغال زي الأول.
DO $seed_reject$
BEGIN
    INSERT INTO auth.users (id, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES ('50000000-0000-4000-8000-0000000000a6', 'authenticated', 'authenticated', now(),
            '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"طالب مرفوض"}'::jsonb, now(), now())
    ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.profiles (id, full_name, status)
    VALUES ('50000000-0000-4000-8000-0000000000a6', 'طالب مرفوض', 'frozen')
    ON CONFLICT (id) DO UPDATE SET status = 'frozen';
END;
$seed_reject$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-0000000000a2', true);
DO $reject$
DECLARE
    v_result json;
BEGIN
    v_result := public.respond_manager_activation('50000000-0000-4000-8000-0000000000a6', false);
    IF v_result->>'ok' IS DISTINCT FROM 'true' OR v_result->>'status' IS DISTINCT FROM 'rejected' THEN
        RAISE EXCEPTION 'reject did not work: %', v_result;
    END IF;
END;
$reject$;
RESET ROLE;

DO $verify_reject$
DECLARE
    v_status text;
BEGIN
    SELECT status INTO v_status FROM public.profiles WHERE id = '50000000-0000-4000-8000-0000000000a6';
    IF v_status <> 'rejected' THEN RAISE EXCEPTION 'rejected account status=%', v_status; END IF;
END;
$verify_reject$;

SELECT 'manager activation choice integration tests passed' AS result;

ROLLBACK;
