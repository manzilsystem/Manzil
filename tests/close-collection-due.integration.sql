\set ON_ERROR_STOP on
-- إشعار التذكير (`collection_due`) لازم يقفل لما المتأخرات تتصفّر — على سكيما الهجرات
-- نفسها (خطوة local-seed في CI، مش على الإنتاج).
--
-- السيناريو: عمارة فيها شقتين مستحقتين للشهر الحالي، وفيه تذكير واحد مفتوح.
-- دفعة لشقة واحدة → التذكير يفضل مفتوح (لسه فيه متأخرات).
-- دفعة للشقة التانية → التذكير يتقفل (read_at).
--
-- نفس عُرف باقي الفحوصات: فيكستشر جاهز، وكل حاجة جوه ترانزاكشن بيرجع في الآخر.

BEGIN;

ALTER TABLE public.notifications DISABLE TRIGGER notifications_notify_push;

DO $seed$
DECLARE
    v_building uuid := '2c000000-0000-4000-8000-0000000000aa';
    v_manager  uuid := '10000000-0000-4000-8000-000000000001';
    v_month_start date := date_trunc('month', (now() at time zone 'Africa/Cairo'))::date;
    v_label text := (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])[extract(month from v_month_start)::int]
        || ' ' || extract(year from v_month_start)::int;
    v_key text := 'arrears-nudge:' || to_char(v_month_start, 'YYYY-MM');
    v_unit1 uuid := '3c000000-0000-4000-8000-0000000000a1';
    v_unit2 uuid := '3c000000-0000-4000-8000-0000000000a2';
    v_closed integer;
    v_read timestamptz;
BEGIN
    INSERT INTO public.buildings (id, name, primary_manager_id)
    VALUES (v_building, 'عمارة فحص إغلاق التذكير', v_manager)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.building_members (building_id, user_id, role)
    VALUES (v_building, v_manager, 'manager')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.residents (id, building_id, name, apartment_number, monthly_amount)
    VALUES
      (v_unit1, v_building, 'ساكن أول', '1', 300),
      (v_unit2, v_building, 'ساكن تاني', '2', 300)
    ON CONFLICT (id) DO NOTHING;

    -- التذكير اللي المولّد بيكتبه (نفس المفتاح والنوع والمسار).
    INSERT INTO public.notifications (
        building_id, target_user_id, target_resident_id, kind, dedupe_key,
        title, body, severity, action_path
    )
    VALUES (
        v_building, null, null, 'collection_due', v_key,
        'وقت تذكيرات المتأخرات',
        'عدّى ميعاد اشتراك ' || v_label || '، وفيه شقق ممكن تكون لسه ما دفعتش.',
        'warning', '#arrears-reminders'
    );

    -- 1) دفعة لشقة واحدة بس: لسه فيه متأخرات، فالتذكير بيفضل مفتوح.
    INSERT INTO public.income (building_id, resident_id, amount, month, purpose_code, paid_at, created_by)
    VALUES (v_building, v_unit1, 300, v_label, 'subscription', now(), v_manager);

    SELECT read_at INTO v_read
      FROM public.notifications
     WHERE building_id = v_building AND dedupe_key = v_key;
    IF v_read IS NOT NULL THEN
        RAISE EXCEPTION 'the reminder closed while a second apartment still owes money';
    END IF;

    -- 2) دفعة للشقة التانية: المتأخرات صفرت، فالتذكير لازم يتقفل.
    INSERT INTO public.income (building_id, resident_id, amount, month, purpose_code, paid_at, created_by)
    VALUES (v_building, v_unit2, 300, v_label, 'subscription', now(), v_manager);

    SELECT read_at INTO v_read
      FROM public.notifications
     WHERE building_id = v_building AND dedupe_key = v_key;
    IF v_read IS NULL THEN
        RAISE EXCEPTION 'the reminder stayed open after every apartment paid for %', v_label;
    END IF;

    -- 3) التذكير اللي قبل الميعاد (`subscription-due:`) بيتقفل بنفس الشرط.
    INSERT INTO public.notifications (
        building_id, target_user_id, target_resident_id, kind, dedupe_key,
        title, body, severity, action_path
    )
    VALUES (
        v_building, null, null, 'collection_due',
        'subscription-due:' || to_char(v_month_start, 'YYYY-MM'),
        'اشتراك الشهر قرّب',
        'فاضل ٣ أيام على اشتراك ' || v_label || '.',
        'warning', '#arrears-reminders'
    );

    v_closed := private.close_collection_due_notifications(v_building);
    IF v_closed <> 1 THEN
        RAISE EXCEPTION 'expected the pre-due reminder to close too, closed %', v_closed;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.notifications
        WHERE building_id = v_building AND kind = 'collection_due' AND read_at IS NULL
    ) THEN
        RAISE EXCEPTION 'a collection_due reminder is still open after the building was fully paid';
    END IF;

    -- 4) مفتاح مش مفهوم مايتقفلش غلط.
    INSERT INTO public.notifications (
        building_id, target_user_id, target_resident_id, kind, dedupe_key,
        title, body, severity, action_path
    )
    VALUES (v_building, null, null, 'collection_due', 'arrears-nudge:unknown',
            'تذكير بمفتاح غير معروف', 'نص', 'warning', '#arrears-reminders');

    PERFORM private.close_collection_due_notifications(v_building);
    IF NOT EXISTS (
        SELECT 1 FROM public.notifications
        WHERE building_id = v_building AND dedupe_key = 'arrears-nudge:unknown' AND read_at IS NULL
    ) THEN
        RAISE EXCEPTION 'a reminder with an unparseable dedupe key was closed';
    END IF;

    RAISE NOTICE 'collection_due closed on full payment; unit1-only payment kept it open';
END;
$seed$;

\echo '--- collection_due lifecycle (migrations schema) ---'
SELECT dedupe_key, read_at IS NOT NULL AS closed
FROM public.notifications
WHERE building_id = '2c000000-0000-4000-8000-0000000000aa'
  AND kind = 'collection_due'
ORDER BY dedupe_key;
\echo '--- end collection_due lifecycle ---'

ROLLBACK;
