-- إشعار «معدل الأخطاء عالي» (kind = 'announcement') كان بيوصل المدير على
-- «الإعدادات ← الإشعارات» — إشعار بيوديك لمكان مالوش علاقة بالحاجة نفسها،
-- ومفيش في التطبيق أي سجل أخطاء يفتح عليه. المنتج بيتوقف هنا.
--
-- الدالة نفسها بتفضل موجودة بنفس التوقيع بالظبط، بس بقت no-op: بترجع صفر من غير
-- أي insert في notifications. كده الفحص اليومي (monitor-client-errors) بيكمّل
-- بنجاح (٢٠٠) من غير إشعار، والنسخة المنشورة من الدالة مش محتاجة نشر عاجل.
--
-- اللي **مش** بيتغيّر: جدول client_errors وتسجيل الأخطاء شغالين (تشخيص)، والنوع
-- 'announcement' فاضل في القيد (محجوز لحد ما يبقى فيه سجل أخطاء يفتح عليه)،
-- والصفوف القديمة مكانها زي ما هي.
--
-- ROLLBACK: النسخة القديمة (اللي بتعمل insert) محفوظة في artifact
-- rollback-notify-client-error-spike، وأصلها في
-- supabase/migrations/20261209160000_notification_action_paths.sql.

create or replace function public.notify_client_error_spike(p_count integer, p_threshold integer)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
    -- المنتج متوقف: مفيش أي إشعار بيتسجل، والدالة بترجع صفر دايمًا.
    return 0;
end;
$function$;

revoke all on function public.notify_client_error_spike(integer, integer) from public, anon, authenticated;
grant execute on function public.notify_client_error_spike(integer, integer) to service_role;
