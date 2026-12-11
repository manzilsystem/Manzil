\set ON_ERROR_STOP on
\ir atomic-persistence.integration.sql

-- Apply the candidate security migration on top of the baseline fixture.
\ir ../supabase/migrations/20261209090000_security_audit_and_member_guard.sql

-- الفيكستشر المختصر بيسيب الحسابات من غير تفعيل، ودوال العضوية بتشترط حساب
-- active؛ من غير الخطوة دي كل سياسات المدير بترجع false والفحوصات تعدي من غير
-- ما تختبر حاجة. بنفعّل الحسابات عشان الفحص يبقى على مسار حقيقي.
do $activate$
begin
    if exists (select 1 from information_schema.columns
                where table_schema='public' and table_name='profiles' and column_name='status') then
        execute 'update public.profiles set status = ''active'' where status is distinct from ''active''';
    end if;
end;
$activate$;

-- 1) عزل القراءة: أي حساب مسجل مايشوفش ولا صف من عمارة مش عضو فيها، والمالك
--    مايشوفش ولا صف لوحدة مش بتاعته. الفحص بيدور على كل الجداول اللي فيها
--    building_id (أو resident_id) بدل ما يثبت أسماء، فأي جدول جديد بيدخل الفحص
--    تلقائيًا.
DO $isolation$
DECLARE
    u record;
    t record;
    v_foreign bigint;
    v_other_unit bigint;
    v_role text;
    v_ids text;
BEGIN
    FOR u IN SELECT id FROM public.profiles LOOP
        SELECT coalesce(string_agg(DISTINCT role::text, ','), 'none') INTO v_role
          FROM public.building_members WHERE user_id = u.id;

        FOR t IN
            SELECT c.relname AS tbl,
                   EXISTS (SELECT 1 FROM information_schema.columns col
                            WHERE col.table_schema='public' AND col.table_name=c.relname
                              AND col.column_name='building_id') AS has_building,
                   EXISTS (SELECT 1 FROM information_schema.columns col
                            WHERE col.table_schema='public' AND col.table_name=c.relname
                              AND col.column_name='resident_id') AS has_resident
              FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname='public' AND c.relkind='r'
        LOOP
            BEGIN
                PERFORM set_config('role','authenticated',true);
                PERFORM set_config('request.jwt.claim.sub', u.id::text, true);
                PERFORM set_config('request.jwt.claims',
                    json_build_object('sub', u.id, 'role', 'authenticated')::text, true);

                IF t.has_building THEN
                    EXECUTE format(
                        'SELECT count(*) FROM public.%I x
                          WHERE x.building_id IS NOT NULL
                            AND x.building_id NOT IN (SELECT building_id FROM public.building_members WHERE user_id = %L)',
                        t.tbl, u.id) INTO v_foreign;
                    IF v_foreign > 0 THEN
                        EXECUTE format(
                            'SELECT string_agg(x.ctid::text || ''/bld='' || coalesce(x.building_id::text,''null''), '', '') FROM public.%I x
                              WHERE x.building_id IS NOT NULL
                                AND x.building_id NOT IN (SELECT building_id FROM public.building_members WHERE user_id = %L)',
                            t.tbl, u.id) INTO v_ids;
                        RAISE EXCEPTION 'RLS leak: user % (role %) saw % rows of another building in % [%] current_user=% uid=%',
                            u.id, v_role, v_foreign, t.tbl, v_ids, current_user, auth.uid();
                    END IF;
                END IF;

                IF t.has_resident AND v_role LIKE '%owner%' THEN
                    EXECUTE format(
                        'SELECT count(*) FROM public.%I x
                          WHERE x.resident_id IS NOT NULL
                            AND x.resident_id NOT IN (SELECT id FROM public.residents WHERE user_id = %L)',
                        t.tbl, u.id) INTO v_other_unit;
                    IF v_other_unit > 0 THEN
                        EXECUTE format(
                            'SELECT string_agg(x.ctid::text || ''/res='' || coalesce(x.resident_id::text,''null''), '', '') FROM public.%I x
                              WHERE x.resident_id IS NOT NULL
                                AND x.resident_id NOT IN (SELECT id FROM public.residents WHERE user_id = %L)',
                            t.tbl, u.id) INTO v_ids;
                        RAISE EXCEPTION 'RLS leak: owner % saw % rows of another unit in % [%] current_user=% uid=%',
                            u.id, v_other_unit, t.tbl, v_ids, current_user, auth.uid();
                    END IF;
                END IF;

                RESET ROLE;
            EXCEPTION WHEN insufficient_privilege THEN
                RESET ROLE;  -- جدول إداري: ممنوع على الدور ده، وده المطلوب
            END;
        END LOOP;
    END LOOP;
END;
$isolation$;

-- 2) عزل الكتابة + تصريح الدور: كل حالة هنا لازم تترفض.
DO $authz$
DECLARE
    v_building_a uuid;
    v_building_b uuid;
    v_manager uuid;
    v_owner uuid;
    v_owner_resident uuid;
    v_resident_b uuid;
    v_stranger uuid;
    v_rows bigint;
    v_name text;
BEGIN
    -- العمارة الأولى = عمارة المدير نفسه (الفيكستشر المختصر مفيهوش مالكين لسه).
    SELECT building_id, user_id INTO v_building_a, v_manager
      FROM public.building_members WHERE role='manager' ORDER BY building_id LIMIT 1;
    -- والتانية = عمارة هو مش عضو فيها خالص، عشان الفحص يبقى على عمارة غريبة فعلًا.
    SELECT b.id INTO v_building_b FROM public.buildings b
     WHERE NOT EXISTS (SELECT 1 FROM public.building_members m
                        WHERE m.building_id=b.id AND m.user_id=v_manager)
     ORDER BY b.id LIMIT 1;
    -- إعداد: الفيكستشر المختصر فيه مدير بس ومفيش مالك مرتبط بوحدة، فبنجهز
    -- مالك حقيقي في العمارة الأولى عشان فحوصات المالك تبقى على داتا حقيقية.
    SELECT p.id INTO v_owner FROM public.profiles p
     WHERE NOT EXISTS (SELECT 1 FROM public.building_members m
                        WHERE m.user_id=p.id AND m.building_id=v_building_a)
     ORDER BY p.id LIMIT 1;
    IF v_owner IS NOT NULL THEN
        INSERT INTO public.building_members (building_id, user_id, role)
        VALUES (v_building_a, v_owner, 'owner') ON CONFLICT DO NOTHING;
        INSERT INTO public.residents (id, building_id, name, apartment_number, monthly_amount)
        VALUES ('30000000-0000-4000-8000-0000000000a1', v_building_a, 'Owner unit', 'A1', 100)
        ON CONFLICT (building_id, apartment_number) DO NOTHING;
        UPDATE public.residents SET user_id = v_owner
         WHERE building_id = v_building_a AND apartment_number = 'A1';
    END IF;
    SELECT id INTO v_owner_resident FROM public.residents WHERE user_id=v_owner LIMIT 1;
    SELECT id INTO v_resident_b FROM public.residents WHERE building_id=v_building_b ORDER BY id LIMIT 1;
    SELECT p.id INTO v_stranger FROM public.profiles p
     WHERE p.id <> v_manager AND p.id IS DISTINCT FROM v_owner
       AND NOT EXISTS (SELECT 1 FROM public.building_members m
                        WHERE m.user_id=p.id AND m.building_id=v_building_a)
     ORDER BY p.id LIMIT 1;

    IF v_building_a IS NULL OR v_building_b IS NULL OR v_manager IS NULL
       OR v_owner IS NULL OR v_owner_resident IS NULL OR v_resident_b IS NULL THEN
        RAISE EXCEPTION 'fixture incomplete: a=% b=% manager=% owner=%',
            v_building_a, v_building_b, v_manager, v_owner;
    END IF;

    PERFORM set_config('role','authenticated',true);
    PERFORM set_config('request.jwt.claim.sub', v_manager::text, true);
    PERFORM set_config('request.jwt.claims',
        json_build_object('sub', v_manager, 'role', 'authenticated')::text, true);

    BEGIN
        INSERT INTO public.residents (id, building_id, name, apartment_number)
        VALUES (gen_random_uuid(), v_building_b, 'probe', '99');
        RAISE EXCEPTION 'manager inserted a resident into another building';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    BEGIN
        INSERT INTO public.notices (id, building_id, text, created_by)
        VALUES (gen_random_uuid(), v_building_b, 'probe', v_manager);
        RAISE EXCEPTION 'manager posted a notice in another building';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    BEGIN
        INSERT INTO public.building_members (building_id, user_id, role)
        VALUES (v_building_b, v_manager, 'manager');
        RAISE EXCEPTION 'manager added themselves to another building';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    -- الثغرة اللي اتقفلت: ترقية حساب لدور مدير من المسار المباشر.
    IF v_stranger IS NOT NULL THEN
        BEGIN
            INSERT INTO public.building_members (building_id, user_id, role)
            VALUES (v_building_a, v_stranger, 'manager');
            RAISE EXCEPTION 'manager promoted an arbitrary account to manager';
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
    END IF;

    BEGIN
        SELECT name INTO v_name FROM public.buildings WHERE id = v_building_b;
        UPDATE public.buildings SET name = name WHERE id = v_building_b;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        IF v_rows > 0 THEN
            RAISE EXCEPTION 'manager renamed another building [a=% b=% mgr=% rows=% visible=% current_user=% uid=%]',
                v_building_a, v_building_b, v_manager, v_rows, v_name, current_user, auth.uid();
        END IF;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    RESET ROLE;

    PERFORM set_config('role','authenticated',true);
    PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
    PERFORM set_config('request.jwt.claims',
        json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

    BEGIN
        INSERT INTO public.income (id, building_id, resident_id, amount, month, created_by)
        VALUES (gen_random_uuid(), v_building_a, v_owner_resident, 1, '2026-12', v_owner);
        RAISE EXCEPTION 'owner recorded their own payment directly';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    BEGIN
        UPDATE public.residents SET monthly_amount = 0 WHERE id = v_owner_resident;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        IF v_rows > 0 THEN
            RAISE EXCEPTION 'owner changed their own subscription amount';
        END IF;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    BEGIN
        INSERT INTO public.building_members (building_id, user_id, role)
        VALUES (v_building_a, v_owner, 'manager');
        RAISE EXCEPTION 'owner promoted themselves to manager';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    IF to_regclass('public.platform_admins') IS NOT NULL THEN
        BEGIN
            INSERT INTO public.platform_admins (user_id) VALUES (v_owner);
            RAISE EXCEPTION 'owner made themselves a platform admin';
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
    END IF;

    RESET ROLE;
END;
$authz$;

-- 3) السجل الأمني: بيتكتب من السيرفر، فيه الفاعل والجهاز والجلسة، ومش قابل للتزوير.
DO $audit$
DECLARE
    v_building uuid;
    v_manager uuid;
    v_owner uuid;
    v_rows bigint;
    v_row record;
BEGIN
    -- الفيكستشر الأساسي بقى بيكتب صفوف أوديت لعمارات تانية (سجل المبالغ الجديد)،
    -- فبنبدأ من سجل فاضي عشان الفحص يقيس عزل المدير عن العمارة التانية، مش ضوضاء الفيكستشر.
    DELETE FROM public.security_audit;

    SELECT m.building_id INTO v_building FROM public.building_members m
     WHERE m.role='manager' ORDER BY m.building_id LIMIT 1;
    SELECT user_id INTO v_manager FROM public.building_members
     WHERE building_id=v_building AND role='manager' ORDER BY user_id LIMIT 1;
    SELECT user_id INTO v_owner FROM public.building_members
     WHERE building_id=v_building AND role='owner' ORDER BY user_id LIMIT 1;

    PERFORM set_config('role','authenticated',true);
    PERFORM set_config('request.jwt.claim.sub', v_manager::text, true);
    PERFORM set_config('request.jwt.claims',
        json_build_object('sub', v_manager, 'role', 'authenticated', 'session_id', 'sess-test')::text, true);
    PERFORM set_config('request.headers',
        '{"x-forwarded-for":"203.0.113.7, 10.0.0.1","user-agent":"probe/1.0"}', true);

    -- تغيير حقيقي: التحديث اللي مبيغيّرش أي عمود مش حدث أمني والـtrigger بيتجاهله.
    UPDATE public.buildings SET manager_name = manager_name || ' (audit probe)' WHERE id = v_building;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
        RAISE EXCEPTION 'positive control failed: the manager could not update their own building (fixture grants or RLS)';
    END IF;
    RESET ROLE;

    SELECT * INTO v_row FROM public.security_audit
     WHERE table_name='buildings' ORDER BY id DESC LIMIT 1;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'no audit row was written for the buildings update';
    END IF;
    IF v_row.actor_id IS DISTINCT FROM v_manager THEN
        RAISE EXCEPTION 'audit actor not captured (got %)', v_row.actor_id;
    END IF;
    IF v_row.client_ip IS DISTINCT FROM '203.0.113.7' THEN
        RAISE EXCEPTION 'audit client ip not captured (got %)', v_row.client_ip;
    END IF;
    IF v_row.user_agent IS DISTINCT FROM 'probe/1.0' THEN
        RAISE EXCEPTION 'audit user agent not captured (got %)', v_row.user_agent;
    END IF;
    IF v_row.session_id IS DISTINCT FROM 'sess-test' THEN
        RAISE EXCEPTION 'audit session not captured (got %)', v_row.session_id;
    END IF;
    IF v_row.building_id IS DISTINCT FROM v_building THEN
        RAISE EXCEPTION 'audit building not captured';
    END IF;

    -- المدير يقرأ سجل عمارته بس، والمالك مايشوفش حاجة، والكتابة من العميل ممنوعة.
    PERFORM set_config('role','authenticated',true);
    SELECT count(*) INTO v_rows FROM public.security_audit
     WHERE building_id IS DISTINCT FROM v_building;
    IF v_rows > 0 THEN
        RAISE EXCEPTION 'manager read % audit rows from another building', v_rows;
    END IF;

    BEGIN
        INSERT INTO public.security_audit (building_id, table_name, operation)
        VALUES (v_building, 'probe', 'INSERT');
        RAISE EXCEPTION 'client could write the security audit';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    RESET ROLE;

    IF v_owner IS NOT NULL THEN
        PERFORM set_config('role','authenticated',true);
        PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
        PERFORM set_config('request.jwt.claims',
            json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
        SELECT count(*) INTO v_rows FROM public.security_audit;
        IF v_rows > 0 THEN
            RAISE EXCEPTION 'owner read % security audit rows', v_rows;
        END IF;
        RESET ROLE;
    END IF;
END;
$audit$;

SELECT 'security isolation integration tests passed' AS result;
