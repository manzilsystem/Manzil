-- إشعار «معدل الأخطاء عالي» (kind = 'announcement') كان بيوصل المدير على
-- «الإعدادات ← الإشعارات» — إشعار بيوديك لمكان مالوش علاقة بالحاجة نفسها،
-- ومفيش في التطبيق أي سجل أخطاء يفتح عليه. المنتج بيتوقف هنا.
--
-- اللي **مش** بيتغيّر: جدول client_errors وتسجيل الأخطاء شغالين (تشخيص)، والنوع
-- 'announcement' فاضل في القيد (محجوز لحد ما يبقى فيه سجل أخطاء يفتح عليه)،
-- والصفوف القديمة مكانها زي ما هي.
--
-- ROLLBACK: إعادة تعريف public.notify_client_error_spike بالنسخة اللي في
-- supabase/migrations/20261209160000_notification_action_paths.sql (سطر 55).

drop function if exists public.notify_client_error_spike(integer, integer);
