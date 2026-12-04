-- قرار بلاغ دفعة المالك بقى بيتبعت للمالك على واتساب، والسجل لازم يميّزه عن
-- الإيصالات والتذكيرات: نفس الجدول ونفس الأعمدة، قيمة kind جديدة بس.
-- تغيير إضافي: مفيش أي صف قديم بيتأثر، ومفيش عمود جديد.

alter table public.whatsapp_message_log
  drop constraint if exists whatsapp_message_log_kind_check;

alter table public.whatsapp_message_log
  add constraint whatsapp_message_log_kind_check
  check (kind in ('receipt', 'reminder', 'report_decision'));

-- ROLLBACK (بيمسح صفوف القرار الأول عشان القيد الضيق يقبل):
--   delete from public.whatsapp_message_log where kind = 'report_decision';
--   alter table public.whatsapp_message_log drop constraint if exists whatsapp_message_log_kind_check;
--   alter table public.whatsapp_message_log add constraint whatsapp_message_log_kind_check
--     check (kind in ('receipt', 'reminder'));
