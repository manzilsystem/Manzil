\set ON_ERROR_STOP on
-- إشعار المصروف لازم يفتح على الحركة نفسها (#expense-<uuid>) مش على تبويب المصاريف.
-- الفحص بيشتغل على السكيما المولّدة من الهجرات (خطوة local-seed في CI، مش على الإنتاج).
--
-- السيناريو: المدير بيسجّل مصروف فوق حد التنبيه (ألف جنيه افتراضيًا) → إشعار واحد
-- مساره بيوصل على المصروف بعينه. مصروف تحت الحد → مفيش إشعار. تعديل المصروف
-- (نفس الصف، on conflict do update) ما يغيّرش المسار.
--
-- نفس عُرف باقي الفحوصات: فيكستشر جاهز، وكل حاجة جوه ترانزاكشن بيرجع في الآخر.

BEGIN;

ALTER TABLE public.notifications DISABLE TRIGGER notifications_notify_push;

DO $seed$
DECLARE
    v_building uuid := '2d000000-0000-4000-8000-0000000000aa';
    v_manager  uuid := '10000000-0000-4000-8000-000000000001';
BEGIN
    INSERT INTO public.buildings (id, name, primary_manager_id)
    VALUES (v_building, 'عمارة فحص مسار المصروف', v_manager)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.building_members (building_id, user_id, role)
    VALUES (v_building, v_manager, 'manager')
    ON CONFLICT DO NOTHING;
END;
$seed$;

-- المدير بيسجّل مصروف بصفة authenticated، والتريجر هو اللي بيكتب الإشعار.
GRANT INSERT, UPDATE ON public.expenses TO authenticated;
ALTER TABLE public.expenses DISABLE ROW LEVEL SECURITY;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

SET LOCAL ROLE authenticated;
INSERT INTO public.expenses (id, building_id, title, amount, category, month, created_by)
VALUES
  ('4d000000-0000-4000-8000-0000000000b1', '2d000000-0000-4000-8000-0000000000aa',
   'صيانة أسانسير', 1500, 'صيانة', 'ديسمبر 2026', '10000000-0000-4000-8000-000000000001'),
  -- تحت حد التنبيه (1000): المفروض ما يعملش إشعار.
  ('4d000000-0000-4000-8000-0000000000b2', '2d000000-0000-4000-8000-0000000000aa',
   'قهوة للمكتب', 500, 'أخرى', 'ديسمبر 2026', '10000000-0000-4000-8000-000000000001');

-- تعديل مبلغ المصروف: نفس الصف، والـupsert ما بيمسّش action_path.
UPDATE public.expenses
   SET amount = 1600
 WHERE id = '4d000000-0000-4000-8000-0000000000b1';
RESET ROLE;

DO $test$
DECLARE
    v_building uuid := '2d000000-0000-4000-8000-0000000000aa';
    v_expense  uuid := '4d000000-0000-4000-8000-0000000000b1';
    v_small    uuid := '4d000000-0000-4000-8000-0000000000b2';
    v_count    integer;
    v_path     text;
    v_key      text;
BEGIN
    SELECT count(*) INTO v_count
      FROM public.notifications
     WHERE building_id = v_building AND kind = 'expense';
    IF v_count <> 1 THEN
        RAISE EXCEPTION 'expected exactly one expense notification (the one above the threshold), got %', v_count;
    END IF;

    SELECT action_path, dedupe_key INTO v_path, v_key
      FROM public.notifications
     WHERE building_id = v_building AND kind = 'expense';

    IF v_key <> 'expense:' || v_expense::text THEN
        RAISE EXCEPTION 'unexpected dedupe_key: %', v_key;
    END IF;

    IF v_path IS DISTINCT FROM '#expense-' || v_expense::text THEN
        RAISE EXCEPTION 'expense notification does not open the movement itself: action_path=%', v_path;
    END IF;

    -- الإشعار ما بقاش «للعلم بس»: المسار بيفتح المصروف، مش تبويب عام.
    IF v_path = '#tab-expenses' THEN
        RAISE EXCEPTION 'expense notification still opens the whole tab instead of the movement';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.notifications
         WHERE building_id = v_building
           AND dedupe_key = 'expense:' || v_small::text
    ) THEN
        RAISE EXCEPTION 'an expense below the alert threshold should not notify the manager';
    END IF;

    -- القراءة لسه شغالة على الصف المختوم (المالك/المدير بيعلّم مقروء).
    UPDATE public.notifications
       SET read_at = now()
     WHERE building_id = v_building AND kind = 'expense' AND read_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'marking the stamped expense notification as read failed';
    END IF;
END;
$test$;

ROLLBACK;
