\set ON_ERROR_STOP on

-- إنشاء عقار من لوحة المنصة: public.create_building_with_manager.
--
-- اللي بيتأكد هنا:
--   ١. صاحب المنصة بس اللي ينفّذها (anon ممنوع، وأي مدير عادي بيترفض قبل أي كتابة).
--   ٢. المبنى وعضوية المدير الأساسي بيتعملوا مع بعض (قيد buildings_primary_manager_fk
--      بيمنع مبنى بلا عضوية، والدالة بتكتب الاتنين في استدعاء واحد).
--   ٣. الشقق بتتولد مرة واحدة من التوزيع: العدد = أدوار × شقق لكل دور، بترقيم 1..N
--      والدور محسوب من الرقم، ومن غير مالك ومن غير اشتراك.
--   ٤. بداية المحاسبة والرصيد الافتتاحي والاشتراك الافتراضي فاضيين.
--   ٥. العملية بتتسجل في سجل التدقيق (audit_logs + security_audit).
--   ٦. مبنى جديد ما بيطلّعش أي إشعارات ولا تذكيرات.
--   ٧. نفس المدير يقدر يبقى مدير أساسي لأكتر من مبنى.
--
-- الفحص بيشتغل على السكيما المولّدة من الهجرات (خطوة local-seed في CI، مش على الإنتاج).
-- كل حاجة جوه ترانزاكشن وبترجع في الآخر (rollback) فمفيش أي كتابة بتفضل.

BEGIN;

DO $seed$
DECLARE
    v_admin   uuid := '40000000-0000-4000-8000-0000000000a1';
    v_manager uuid := '40000000-0000-4000-8000-0000000000a2';
    v_frozen  uuid := '40000000-0000-4000-8000-0000000000a3';
    v_other   uuid := '40000000-0000-4000-8000-0000000000a4';
BEGIN
    INSERT INTO auth.users (id, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES
        (v_admin,   'authenticated', 'authenticated', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"صاحب المنصة فحص"}'::jsonb, now(), now()),
        (v_manager, 'authenticated', 'authenticated', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"مدير عقار فحص"}'::jsonb, now(), now()),
        (v_frozen,  'authenticated', 'authenticated', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"حساب مجمد فحص"}'::jsonb, now(), now()),
        (v_other,   'authenticated', 'authenticated', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"مدير تاني فحص"}'::jsonb, now(), now())
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profiles (id, full_name, phone, status)
    VALUES
        (v_admin,   'صاحب المنصة فحص', '201000009901', 'active'),
        (v_manager, 'مدير عقار فحص',   '201000009902', 'active'),
        (v_frozen,  'حساب مجمد فحص',   '201000009903', 'frozen'),
        (v_other,   'مدير تاني فحص',   '201000009904', 'active')
    ON CONFLICT (id) DO UPDATE
        SET full_name = excluded.full_name,
            phone = excluded.phone,
            status = excluded.status;

    INSERT INTO public.platform_admins (user_id, note)
    VALUES (v_admin, 'فحص إنشاء عقار')
    ON CONFLICT (user_id) DO NOTHING;
END;
$seed$;

-- ٠) الصلاحيات على مستوى الدالة نفسها.
DO $privileges$
BEGIN
    IF has_function_privilege('anon', 'public.create_building_with_manager(text,text,uuid,integer,integer)', 'execute') THEN
        RAISE EXCEPTION 'anon can execute create_building_with_manager';
    END IF;
    IF NOT has_function_privilege('authenticated', 'public.create_building_with_manager(text,text,uuid,integer,integer)', 'execute') THEN
        RAISE EXCEPTION 'authenticated cannot execute create_building_with_manager';
    END IF;
END;
$privileges$;

-- ١) مدير عادي (مش صاحب منصة) مرفوض، ومفيش أي مبنى بيتكتب.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-0000000000a4', true);
DO $plain_manager$
DECLARE
    v_before integer;
    v_after integer;
BEGIN
    SELECT count(*) INTO v_before FROM public.buildings;
    BEGIN
        PERFORM public.create_building_with_manager(
            'عقار مرفوض', 'طنطا', '40000000-0000-4000-8000-0000000000a2', 1, 1);
        RAISE EXCEPTION 'a plain building manager was allowed to create a building';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;
    SELECT count(*) INTO v_after FROM public.buildings;
    IF v_after <> v_before THEN
        RAISE EXCEPTION 'a rejected caller still wrote a building (% -> %)', v_before, v_after;
    END IF;
END;
$plain_manager$;
RESET ROLE;

-- ٢) صاحب المنصة: قيم غير صالحة بتترفض برسالة واضحة ومفيش كتابة.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-0000000000a1', true);

DO $invalid_input$
DECLARE
    v_manager uuid := '40000000-0000-4000-8000-0000000000a2';
    v_frozen  uuid := '40000000-0000-4000-8000-0000000000a3';
    v_before  integer;
    v_after   integer;
    v_sqlstate text;
BEGIN
    SELECT count(*) INTO v_before FROM public.buildings;

    BEGIN
        PERFORM public.create_building_with_manager(' ', 'طنطا', v_manager, 1, 1);
        RAISE EXCEPTION 'empty building name was accepted';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
        IF v_sqlstate <> '22023' THEN RAISE EXCEPTION 'empty name raised % not 22023', v_sqlstate; END IF;
    END;

    BEGIN
        PERFORM public.create_building_with_manager('عقار', 'طنطا', v_manager, 3, 0);
        RAISE EXCEPTION 'layout 3 floors with 0 apartments was accepted';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
        IF v_sqlstate <> '22023' THEN RAISE EXCEPTION 'bad layout raised % not 22023', v_sqlstate; END IF;
    END;

    BEGIN
        PERFORM public.create_building_with_manager('عقار', 'طنطا', null, 1, 1);
        RAISE EXCEPTION 'null manager was accepted';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
        IF v_sqlstate <> '22023' THEN RAISE EXCEPTION 'null manager raised % not 22023', v_sqlstate; END IF;
    END;

    BEGIN
        PERFORM public.create_building_with_manager('عقار', 'طنطا', '40000000-0000-4000-8000-0000000000ff', 1, 1);
        RAISE EXCEPTION 'unknown manager account was accepted';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
        IF v_sqlstate <> 'P0002' THEN RAISE EXCEPTION 'unknown manager raised % not P0002', v_sqlstate; END IF;
    END;

    BEGIN
        PERFORM public.create_building_with_manager('عقار', 'طنطا', v_frozen, 1, 1);
        RAISE EXCEPTION 'a frozen manager account was accepted';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
        IF v_sqlstate <> '42501' THEN RAISE EXCEPTION 'frozen manager raised % not 42501', v_sqlstate; END IF;
    END;

    SELECT count(*) INTO v_after FROM public.buildings;
    IF v_after <> v_before THEN
        RAISE EXCEPTION 'invalid input still wrote a building (% -> %)', v_before, v_after;
    END IF;
END;
$invalid_input$;

-- ٣) الحالة الناجحة: ٣ أدوار × ٤ شقق = ١٢ شقة (الاستدعاء بجلسة صاحب المنصة).
DO $create_building$
DECLARE
    v_manager uuid := '40000000-0000-4000-8000-0000000000a2';
    v_result  jsonb;
BEGIN
    v_result := public.create_building_with_manager('برج الفحص', 'طنطا', v_manager, 3, 4);

    IF v_result->>'ok' IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'create returned ok=%', v_result->>'ok';
    END IF;
    IF (v_result->>'apartments_created')::integer <> 12 THEN
        RAISE EXCEPTION 'expected 12 apartments, got %', v_result->>'apartments_created';
    END IF;
    IF (v_result->>'primary_manager_id')::uuid <> v_manager THEN
        RAISE EXCEPTION 'create returned another primary manager';
    END IF;
END;
$create_building$;
RESET ROLE;

-- ٣ب) التحقق من الصفوف نفسها بصلاحية المالك: القراءة بجلسة صاحب المنصة مش بتشوف
-- سجل التدقيق (RLS على audit_logs)، والصف اللي بيتحقق منه لازم يتقري من مكانه.
DO $verify_building$
DECLARE
    v_manager  uuid := '40000000-0000-4000-8000-0000000000a2';
    v_building uuid;
    v_n        integer;
    v_floors   integer;
    v_row      public.buildings%rowtype;
    v_audit    integer;
    v_sec      integer;
BEGIN
    SELECT id INTO v_building FROM public.buildings WHERE name = 'برج الفحص';
    IF v_building IS NULL THEN RAISE EXCEPTION 'building row missing'; END IF;

    SELECT * INTO v_row FROM public.buildings WHERE id = v_building;
    IF v_row.name <> 'برج الفحص' THEN RAISE EXCEPTION 'name=%', v_row.name; END IF;
    IF v_row.city <> 'طنطا' THEN RAISE EXCEPTION 'city=%', v_row.city; END IF;
    IF v_row.primary_manager_id <> v_manager OR v_row.primary_manager_role <> 'manager' THEN
        RAISE EXCEPTION 'primary manager not set on the building';
    END IF;
    IF v_row.manager_name <> 'مدير عقار فحص' OR v_row.manager_phone <> '201000009902' THEN
        RAISE EXCEPTION 'manager contact not copied from the profile (%, %)', v_row.manager_name, v_row.manager_phone;
    END IF;
    IF v_row.floor_count <> 3 OR v_row.apartments_per_floor <> 4 THEN
        RAISE EXCEPTION 'layout not stored (%, %)', v_row.floor_count, v_row.apartments_per_floor;
    END IF;
    IF v_row.starting_balance <> 0 OR v_row.default_subscription <> 0 THEN
        RAISE EXCEPTION 'starting balance or default subscription was filled (% , %)', v_row.starting_balance, v_row.default_subscription;
    END IF;

    SELECT count(*) INTO v_n FROM public.building_members WHERE building_id = v_building AND user_id = v_manager AND role = 'manager';
    IF v_n <> 1 THEN RAISE EXCEPTION 'primary manager membership count=%', v_n; END IF;

    SELECT count(*) INTO v_n FROM public.residents WHERE building_id = v_building;
    IF v_n <> 12 THEN RAISE EXCEPTION 'residents count=%', v_n; END IF;

    SELECT count(DISTINCT apartment_number) INTO v_n FROM public.residents WHERE building_id = v_building;
    IF v_n <> 12 THEN RAISE EXCEPTION 'apartment numbers are not unique (distinct=%)', v_n; END IF;

    SELECT count(*) INTO v_n FROM public.residents
     WHERE building_id = v_building
       AND apartment_number IN ('1','12')
       AND name = ''
       AND monthly_amount = 0
       AND billing_start_month IS NULL;
    IF v_n <> 2 THEN RAISE EXCEPTION 'generated apartments are not empty (matched %)', v_n; END IF;

    SELECT count(DISTINCT floor) INTO v_floors FROM public.residents WHERE building_id = v_building;
    IF v_floors <> 3 THEN RAISE EXCEPTION 'floors=%', v_floors; END IF;
    -- الشقة ١ و٤ و٥ و١٢ على الأدوار ١ و١ و٢ و٣ على الترتيب.
    IF EXISTS (
        SELECT 1 FROM public.residents
         WHERE building_id = v_building
           AND ((apartment_number = '1' AND floor <> '1')
             OR (apartment_number = '4' AND floor <> '1')
             OR (apartment_number = '5' AND floor <> '2')
             OR (apartment_number = '12' AND floor <> '3'))
    ) THEN
        RAISE EXCEPTION 'floor of a generated apartment is wrong';
    END IF;

    SELECT count(*) INTO v_n FROM public.income WHERE building_id = v_building;
    IF v_n <> 0 THEN RAISE EXCEPTION 'a new building got % income rows', v_n; END IF;
    SELECT count(*) INTO v_n FROM public.expenses WHERE building_id = v_building;
    IF v_n <> 0 THEN RAISE EXCEPTION 'a new building got % expense rows', v_n; END IF;
    SELECT count(*) INTO v_n FROM public.notifications WHERE building_id = v_building;
    IF v_n <> 0 THEN RAISE EXCEPTION 'a new building got % notifications', v_n; END IF;

    SELECT count(*) INTO v_audit FROM public.audit_logs
     WHERE building_id = v_building AND action = 'إنشاء عقار' AND actor_id = '40000000-0000-4000-8000-0000000000a1';
    IF v_audit <> 1 THEN RAISE EXCEPTION 'audit_logs row for the creation = %', v_audit; END IF;

    -- السجل الموثوق: صف INSERT للمبنى نفسه وصف INSERT لعضوية المدير الأساسي،
    -- الاتنين بالفاعل الحقيقي. (الشقق مش مسجلة صف-بصف عن قصد: جدول residents
    -- بيتسجل في security_audit على التعديل بس، وحفظ المبنى بيتسجل مرة واحدة
    -- على building_mutations — نفس عُرف الملف 20261209090000.)
    SELECT count(*) INTO v_sec FROM public.security_audit
     WHERE building_id = v_building
       AND actor_id = '40000000-0000-4000-8000-0000000000a1'
       AND table_name = 'buildings'
       AND operation = 'INSERT';
    IF v_sec <> 1 THEN RAISE EXCEPTION 'security_audit building insert rows = %', v_sec; END IF;

    SELECT count(*) INTO v_sec FROM public.security_audit
     WHERE building_id = v_building
       AND actor_id = '40000000-0000-4000-8000-0000000000a1'
       AND table_name = 'building_members'
       AND operation = 'INSERT';
    IF v_sec <> 1 THEN RAISE EXCEPTION 'security_audit membership insert rows = %', v_sec; END IF;
END;
$verify_building$;

-- ٤) نفس المدير: مبنى تاني (مدير عنده أكتر من مبنى).
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-0000000000a1', true);
DO $second_building$
DECLARE
    v_manager uuid := '40000000-0000-4000-8000-0000000000a2';
    v_result  jsonb;
BEGIN
    v_result := public.create_building_with_manager('برج الفحص التاني', 'المحلة', v_manager, 2, 2);
    IF (v_result->>'apartments_created')::integer <> 4 THEN
        RAISE EXCEPTION 'second building apartments=%', v_result->>'apartments_created';
    END IF;
END;
$second_building$;
RESET ROLE;

DO $second_building_verify$
DECLARE
    v_manager uuid := '40000000-0000-4000-8000-0000000000a2';
    v_count   integer;
    v_floors  integer;
BEGIN
    SELECT count(*) INTO v_count FROM public.building_members WHERE user_id = v_manager AND role = 'manager';
    IF v_count <> 2 THEN RAISE EXCEPTION 'manager memberships=%', v_count; END IF;
    SELECT count(DISTINCT floor) INTO v_floors FROM public.residents
     WHERE building_id = (SELECT id FROM public.buildings WHERE name = 'برج الفحص التاني');
    IF v_floors <> 2 THEN RAISE EXCEPTION 'second building floors=%', v_floors; END IF;
END;
$second_building_verify$;

-- ٥) المدير بيشوف المبنيين الجداد بجلسة عادية (RLS)، ومش بيقدر ينشئ مبنى.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-0000000000a2', true);
DO $manager_sees_them$
DECLARE
    v_buildings integer;
    v_residents integer;
BEGIN
    SELECT count(*) INTO v_buildings FROM public.buildings WHERE name LIKE 'برج الفحص%';
    IF v_buildings <> 2 THEN RAISE EXCEPTION 'manager sees % of the new buildings', v_buildings; END IF;
    SELECT count(*) INTO v_residents FROM public.residents WHERE building_id IN (
        SELECT id FROM public.buildings WHERE name LIKE 'برج الفحص%');
    IF v_residents <> 16 THEN RAISE EXCEPTION 'manager sees % generated apartments', v_residents; END IF;
END;
$manager_sees_them$;
RESET ROLE;

-- ٦) مفيش تذكيرات فلوس بتطلع من مبنى لسه من غير ملاك (الاشتراك صفر وبداية المحاسبة فاضية).
--    إشعارات المبنى العامة (زي backup_stale أو review_needed) مش تذكيرات مستحقات،
--    فالمقصود هنا أي إشعار مربوط بشقة أو بأي نوع تحصيل/دفع.
DO $no_reminders$
DECLARE
    v_building uuid;
    v_n integer;
BEGIN
    SELECT id INTO v_building FROM public.buildings WHERE name = 'برج الفحص';
    SELECT count(*) INTO v_n FROM public.notifications WHERE building_id = v_building;
    IF v_n <> 0 THEN RAISE EXCEPTION 'a fresh building started with % notifications', v_n; END IF;

    IF to_regprocedure('public.generate_due_notifications(integer,integer,integer)') IS NOT NULL THEN
        PERFORM public.generate_due_notifications(6, 12, 3);
    END IF;

    SELECT count(*) INTO v_n FROM public.notifications
     WHERE building_id = v_building
       AND (target_resident_id IS NOT NULL
            OR kind IN ('unpaid', 'partial', 'payment', 'collection_due', 'subscription_due'));
    IF v_n <> 0 THEN RAISE EXCEPTION 'the new building produced % money notifications', v_n; END IF;
END;
$no_reminders$;

SELECT 'platform building creation integration tests passed' AS result;

ROLLBACK;
