-- عمارة الفحص: صف البناية وعضوية المدير لازم يتكتبوا في ترانزاكشن واحد،
-- لأن قيد buildings_primary_manager_fk مؤجّل وبيتفحص آخر الترانزاكشن.
begin;
create temp table fixture_building (id uuid) on commit preserve rows;
insert into fixture_building select gen_random_uuid();
insert into public.buildings (id, name, manager_name, manager_phone, default_subscription, primary_manager_id)
select id, :'building_name', :'manager_name', :'manager_phone', 500, :'manager_id' from fixture_building;
insert into public.building_members (building_id, user_id, role)
select id, :'manager_id', 'manager' from fixture_building;
commit;
select id from fixture_building;
