-- تنضيف عمارة الفحص في ترانزاكشن واحد.
begin;
delete from public.notifications where building_id = :'building_id';
delete from public.building_members where building_id = :'building_id';
delete from public.buildings where id = :'building_id';
commit;
