\set ON_ERROR_STOP on

-- تنبيه «دخول من جهاز جديد»: public.login_devices + public.login_device_touch.
-- بيشتغل على نفس داتابيز الفيكستشر (tests/table-grants.integration.sql) بعد ما بقت جاهزة،
-- وكل حاجة جوه ترانزاكشن وبترجع في الآخر (rollback) فمفيش أي كتابة بتفضل.

\ir ../supabase/migrations/20261217020000_login_devices.sql

BEGIN;

DO $login_devices$
DECLARE
    u uuid := '20000000-0000-4000-8000-0000000000b1';
    other uuid := '20000000-0000-4000-8000-0000000000b2';
    nob uuid := '20000000-0000-4000-8000-0000000000b3';
    b uuid := '20000000-0000-4000-8000-0000000000c1';
    fp_known text := repeat('a', 64);
    fp_new text := repeat('b', 64);
    fp_third text := repeat('c', 64);
    status text;
    n integer;
    v_target uuid;
    v_kind text;
BEGIN
    INSERT INTO auth.users (id) VALUES (u), (other), (nob) ON CONFLICT DO NOTHING;
    INSERT INTO public.profiles (id) VALUES (u), (other) ON CONFLICT DO NOTHING;
    INSERT INTO public.buildings (id, name, manager_name)
        VALUES (b, 'مبنى اختبار الأجهزة', '') ON CONFLICT DO NOTHING;
    INSERT INTO public.building_members (building_id, user_id, role)
        VALUES (b, u, 'owner') ON CONFLICT DO NOTHING;

    -- 0) قيود المدخلات: مفيش استثناءات، والحالة بتقول invalid
    IF public.login_device_touch(null, fp_known) <> 'invalid' THEN RAISE EXCEPTION 'null user must be invalid'; END IF;
    IF public.login_device_touch(u, 'short') <> 'invalid' THEN RAISE EXCEPTION 'short fingerprint must be invalid'; END IF;
    IF public.login_device_touch(u, repeat('z', 200)) <> 'invalid' THEN RAISE EXCEPTION 'long fingerprint must be invalid'; END IF;

    -- 1) أول جهاز في الحساب: بيتسجل من غير أي إشعار
    status := public.login_device_touch(u, fp_known, 'chrome windows', 'windows', '197.51.24.0/24');
    IF status <> 'first_device' THEN RAISE EXCEPTION 'first device should be first_device, got %', status; END IF;
    SELECT count(*) INTO n FROM public.notifications WHERE target_user_id = u;
    IF n <> 0 THEN RAISE EXCEPTION 'first device must not notify, got % rows', n; END IF;

    -- 2) نفس الجهاز تاني: معروف، ولا إشعار برضه (الحساب عنده جهاز واحد بس)
    status := public.login_device_touch(u, fp_known, 'chrome windows', 'windows', '197.51.24.0/24');
    IF status <> 'known' THEN RAISE EXCEPTION 'same device should be known, got %', status; END IF;
    SELECT count(*) INTO n FROM public.notifications WHERE target_user_id = u;
    IF n <> 0 THEN RAISE EXCEPTION 'single-device account must not notify, got % rows', n; END IF;

    -- 3) بصمة جديدة أول مرة: مرشحة، مفيش إشعار لسه
    status := public.login_device_touch(u, fp_new, 'safari ios', 'ios', '197.51.24.0/24');
    IF status <> 'candidate' THEN RAISE EXCEPTION 'new fingerprint should be candidate, got %', status; END IF;
    SELECT count(*) INTO n FROM public.notifications WHERE target_user_id = u;
    IF n <> 0 THEN RAISE EXCEPTION 'candidate must not notify yet, got % rows', n; END IF;

    -- 4) نفس البصمة تاني: دلوقتي إشعار واحد بالظبط، لصاحب الحساب نفسه
    status := public.login_device_touch(u, fp_new, 'safari ios', 'ios', '197.51.24.0/24');
    IF status <> 'notified' THEN RAISE EXCEPTION 'second login from candidate should notify, got %', status; END IF;
    SELECT count(*) INTO n FROM public.notifications WHERE target_user_id = u;
    SELECT notif.target_user_id, notif.kind INTO v_target, v_kind
      FROM public.notifications notif WHERE notif.target_user_id = u LIMIT 1;
    IF n <> 1 THEN RAISE EXCEPTION 'expected exactly one notification, got %', n; END IF;
    IF v_target <> u THEN RAISE EXCEPTION 'notification must target the account holder'; END IF;
    IF v_kind <> 'login_new_device' THEN RAISE EXCEPTION 'unexpected kind %', v_kind; END IF;
    IF (SELECT count(*) FROM public.notifications WHERE building_id = b AND target_user_id IS NULL) <> 0 THEN
        RAISE EXCEPTION 'the building manager must not get a copy';
    END IF;

    -- 5) دخول تالت من نفس الجهاز: مفيش إشعار تاني (سقف ٢٤ ساعة)
    status := public.login_device_touch(u, fp_new, 'safari ios', 'ios', '197.51.24.0/24');
    IF status <> 'known' THEN RAISE EXCEPTION 'third login should be known, got %', status; END IF;
    SELECT count(*) INTO n FROM public.notifications WHERE target_user_id = u;
    IF n <> 1 THEN RAISE EXCEPTION '24h cap failed, got % notifications', n; END IF;

    -- 6) جهاز تالت جديد: برضه محتاج دخولين، والسقف بيمنع التكرار
    status := public.login_device_touch(u, fp_third, 'firefox linux', 'linux', null);
    IF status <> 'candidate' THEN RAISE EXCEPTION 'third device first sighting should be candidate, got %', status; END IF;
    status := public.login_device_touch(u, fp_third, 'firefox linux', 'linux', null);
    IF status <> 'known' THEN RAISE EXCEPTION 'second sighting inside 24h must stay silent, got %', status; END IF;
    SELECT count(*) INTO n FROM public.notifications WHERE target_user_id = u;
    IF n <> 1 THEN RAISE EXCEPTION 'cap across devices failed, got % notifications', n; END IF;

    -- 7) الإشعار الأمني مش بيتكتم من إعدادات الإشعارات (لو جدول التفضيلات موجود
    --    في السكيما اللي الفحص بيشتغل عليها؛ الفيكستشر المصغّر مش فيه).
    IF to_regclass('public.notification_preferences') IS NOT NULL THEN
        INSERT INTO public.notification_preferences (building_id, kind, enabled)
            VALUES (b, 'login_new_device', false) ON CONFLICT DO NOTHING;
    END IF;
    -- محتوى الإشعار immutable (تريجر protect_notification_fields)، فبنمسح الصف بدل ما
    -- نغيّر وقته، وبنرجّع حالة الجهاز كأنه أول مرة: كده السقف مش بيمنع والفحص بيقيس
    -- اللي إحنا عايزينه — إن تفضيل مقفول مش بيمنع التنبيه الأمني.
    DELETE FROM public.notifications WHERE target_user_id = u;
    UPDATE public.login_devices SET notified_at = null, login_count = 1
        WHERE user_id = u AND fingerprint = fp_new;
    status := public.login_device_touch(u, fp_new, 'safari ios', 'ios', null);
    IF status <> 'notified' THEN RAISE EXCEPTION 'security alert must ignore the building preference, got %', status; END IF;
    SELECT count(*) INTO n FROM public.notifications WHERE target_user_id = u;
    IF n <> 1 THEN RAISE EXCEPTION 'expected the alert to land despite the disabled preference, got %', n; END IF;

    -- 7ب) حساب مش مرتبط بأي مبنى ولا شقة: الإشعار بيتبعت بوش بس، والدالة مابتفشلش
    INSERT INTO public.profiles (id) VALUES (nob) ON CONFLICT DO NOTHING;
    status := public.login_device_touch(nob, fp_known, 'chrome windows', 'windows', null);
    IF status <> 'first_device' THEN RAISE EXCEPTION 'no-building account first device, got %', status; END IF;
    status := public.login_device_touch(nob, fp_third, 'firefox linux', 'linux', null);
    IF status <> 'candidate' THEN RAISE EXCEPTION 'no-building account new device, got %', status; END IF;
    status := public.login_device_touch(nob, fp_third, 'firefox linux', 'linux', null);
    IF status <> 'no_building' THEN RAISE EXCEPTION 'account without a building should return no_building, got %', status; END IF;
    IF (SELECT count(*) FROM public.notifications WHERE target_user_id = nob) <> 0 THEN
        RAISE EXCEPTION 'no-building account must not get an in-app row';
    END IF;

    -- 8) حساب تاني تمامًا: أول جهاز ليه هو أول جهاز، مش «جهاز جديد»
    status := public.login_device_touch(other, fp_new, 'safari ios', 'ios', null);
    IF status <> 'first_device' THEN RAISE EXCEPTION 'another account must start from first_device, got %', status; END IF;

    -- 9) الصلاحيات: مفيش عميل عادي يقدر ينادي الدالة ولا يقرا أجهزة حد تاني
    IF has_function_privilege('authenticated', 'public.login_device_touch(uuid,text,text,text,text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'authenticated must not execute login_device_touch';
    END IF;
    IF has_function_privilege('anon', 'public.login_device_touch(uuid,text,text,text,text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'anon must not execute login_device_touch';
    END IF;
    IF NOT has_function_privilege('service_role', 'public.login_device_touch(uuid,text,text,text,text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'service_role must execute login_device_touch';
    END IF;
    IF has_table_privilege('authenticated', 'public.login_devices', 'INSERT')
       OR has_table_privilege('authenticated', 'public.login_devices', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.login_devices', 'DELETE') THEN
        RAISE EXCEPTION 'authenticated must only read its own device rows';
    END IF;

    RAISE NOTICE 'login devices: all checks passed';
END;
$login_devices$;

ROLLBACK;
