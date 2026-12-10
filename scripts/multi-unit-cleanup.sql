-- تنضيف عمارة الفحص: حذف البناية بيكسح الأعضاء والإشعارات والشقق بالـcascade،
-- وحذف العضو الأول بيفشل لأن مفتاح المدير الأساسي بيرجع له.
begin;
delete from public.buildings where id = :'building_id';
commit;
