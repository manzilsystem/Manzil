-- صلاحيات public.login_devices: القراءة بس لصاحب الحساب.
--
-- Supabase بيدي anon/authenticated صلاحيات كاملة على أي جدول جديد في public
-- (default privileges)، والهجرة السابقة سحبت من public و anon بس. النتيجة على
-- الإنتاج: authenticated كان معاه INSERT/UPDATE/DELETE على الجدول، ومتمنعش غير
-- بالـRLS (مفيش policy للكتابة). الدفاع في العمق بيقول نسحب الصلاحية نفسها كمان:
-- الجدول ده بيتكتب من service_role بس عن طريق login_device_touch.
--
-- الرجوع: grant insert, update, delete on public.login_devices to authenticated;

revoke insert, update, delete, truncate, references, trigger on public.login_devices from authenticated;
revoke all on public.login_devices from anon;
grant select on public.login_devices to authenticated;
