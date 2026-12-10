\set ON_ERROR_STOP on
-- إثبات قاعدة «الإشعار اللي وراه فعل بيتقفل لما الفعل يتم»:
--   ١) بلاغين معلّقين → إشعار review_needed واحد غير مقروء.
--   ٢) قرار في واحد منهم → الإشعار بيفضل غير مقروء ونصه بيتحدّث للعدد الجديد (واحد).
--   ٣) قرار في التاني → الإشعار بيتعلّم مقروء في نفس الترانزاكشن، فمفيش شغل مفتوح وهو خلص.
-- بيتشغّل على السكيما المولّدة من الهجرات (local-seed) وبيرجع في الآخر.
BEGIN;

ALTER TABLE public.notifications DISABLE TRIGGER notifications_notify_push;

INSERT INTO public.buildings (id, name, manager_name, manager_phone, default_subscription, starting_balance, current_theme, primary_manager_id)
SELECT '2b000000-0000-4000-8000-0000000000bb', 'عمارة فحص إغلاق الإشعار', 'مدير فحص', '+201555009900', 300, 0, 'light', p.id
  FROM public.profiles p
 WHERE p.id = '10000000-0000-4000-8000-000000000001';

INSERT INTO public.residents (id, building_id, user_id, name, apartment_number, phone, monthly_amount, notes)
VALUES ('3b000000-0000-4000-8000-0000000000b1', '2b000000-0000-4000-8000-0000000000bb',
        '10000000-0000-4000-8000-000000000002', 'مالك فحص الإغلاق', '7', '+201555001102', 300, 'فحص إغلاق إشعار البلاغ');

INSERT INTO public.owner_payment_reports (id, building_id, resident_id, month, amount, status, dedupe_key, created_at, reported_by)
VALUES
  ('4b000000-0000-4000-8000-0000000000c1', '2b000000-0000-4000-8000-0000000000bb', '3b000000-0000-4000-8000-0000000000b1',
   'ديسمبر 2026', 300, 'pending', 'close-on-decision-1', now() - interval '2 days', '10000000-0000-4000-8000-000000000002'),
  ('4b000000-0000-4000-8000-0000000000c2', '2b000000-0000-4000-8000-0000000000bb', '3b000000-0000-4000-8000-0000000000b1',
   'ديسمبر 2026', 200, 'pending', 'close-on-decision-2', now() - interval '2 days', '10000000-0000-4000-8000-000000000002');

DO $test$
DECLARE
    v_unread integer;
    v_body text;
    v_report public.owner_payment_reports;
    v_income uuid;
BEGIN
    PERFORM public.generate_due_notifications();

    SELECT count(*) INTO v_unread
      FROM public.notifications
     WHERE building_id = '2b000000-0000-4000-8000-0000000000bb'
       AND kind = 'review_needed'
       AND read_at IS NULL;
    IF v_unread <> 1 THEN
        RAISE EXCEPTION 'expected one unread review_needed notification, got %', v_unread;
    END IF;

    -- المدير بيقرر: الهوية بتيجي من claims زي ما بتيجي من الـJWT في الإنتاج.
    PERFORM set_config('request.jwt.claims', json_build_object('sub', '10000000-0000-4000-8000-000000000001')::text, true);

    INSERT INTO public.income (building_id, resident_id, amount, month, purpose_code, paid_at, notes, created_by)
    VALUES ('2b000000-0000-4000-8000-0000000000bb', '3b000000-0000-4000-8000-0000000000b1', 300, 'ديسمبر 2026', 'subscription', now(), 'فحص إغلاق الإشعار', '10000000-0000-4000-8000-000000000001')
    RETURNING id INTO v_income;

    v_report := public.accept_owner_payment_report('4b000000-0000-4000-8000-0000000000c1', ARRAY[v_income]);

    SELECT count(*), max(body) INTO v_unread, v_body
      FROM public.notifications
     WHERE building_id = '2b000000-0000-4000-8000-0000000000bb'
       AND kind = 'review_needed'
       AND read_at IS NULL;
    IF v_unread <> 1 THEN
        RAISE EXCEPTION 'after deciding one of two reports the notification must stay unread, got %', v_unread;
    END IF;
    IF position('بلاغ واحد' in v_body) = 0 THEN
        RAISE EXCEPTION 'the body must drop to the remaining count, got: %', v_body;
    END IF;
    RAISE NOTICE 'after_first_decision unread=% body=%', v_unread, v_body;

    v_report := public.reject_owner_payment_report('4b000000-0000-4000-8000-0000000000c2', 'مرفوض للفحص');

    SELECT count(*) INTO v_unread
      FROM public.notifications
     WHERE building_id = '2b000000-0000-4000-8000-0000000000bb'
       AND kind = 'review_needed'
       AND read_at IS NULL;
    IF v_unread <> 0 THEN
        RAISE EXCEPTION 'after the last decision the notification must be read, got % unread', v_unread;
    END IF;

    SELECT count(*) INTO v_unread
      FROM public.owner_payment_reports
     WHERE building_id = '2b000000-0000-4000-8000-0000000000bb'
       AND status = 'pending';
    IF v_unread <> 0 THEN
        RAISE EXCEPTION 'no report should stay pending, got %', v_unread;
    END IF;

    RAISE NOTICE 'after_last_decision unread_notifications=0 pending_reports=0';
END;
$test$;

ROLLBACK;
