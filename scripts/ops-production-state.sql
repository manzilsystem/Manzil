-- صورة حالة الإنتاج للمقارنة قبل/بعد هجرة — نفس الاستعلام في البوابة (قبل الدمج)
-- وفي فحص ما بعد الدمج، عشان المقارنة تبقى على نفس المفاتيح بالحرف.
--
-- كل سطر: key|value|...
--   object|<schema.name>            دالة موجودة
--   trigger|<table.name>           تريجر موجود
--   ledger|<version>               صف في supabase_migrations
--   count|<table>|<n>              عدد صفوف
--   digest|<table>|<md5>           بصمة محتوى
--   invariant|<name>|<n>           لازم يبقى صفر
--
-- قراءة فقط: مفيش أي كتابة هنا.
\pset format unaligned
\pset tuples_only on
\pset fieldsep '|'

select 'object', n.nspname || '.' || p.proname
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('public', 'private')
 order by 2;

select 'trigger', c.relname || '.' || t.tgname
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
 where not t.tgisinternal and n.nspname = 'public'
 order by 2;

select 'ledger', version from supabase_migrations.schema_migrations order by 1;

select 'count', 'residents', count(*) from public.residents;
select 'count', 'income', count(*) from public.income;
select 'count', 'expenses', count(*) from public.expenses;
select 'count', 'buildings', count(*) from public.buildings;
select 'count', 'notifications', count(*) from public.notifications;

select 'digest', 'residents', md5(coalesce(string_agg(id::text || ':' || coalesce(apartment_number, '') || ':' || coalesce(monthly_amount::text, ''), ',' order by id), '')) from public.residents;
select 'digest', 'income', md5(coalesce(string_agg(id::text || ':' || amount::text, ',' order by id), '')) from public.income;
select 'digest', 'expenses', md5(coalesce(string_agg(id::text || ':' || amount::text, ',' order by id), '')) from public.expenses;
select 'digest', 'buildings', md5(coalesce(string_agg(id::text || ':' || coalesce(name, ''), ',' order by id), '')) from public.buildings;

-- أي إشعار شغل بلا مسار = إشعار «للعلم بس»، وهو الممنوع.
select 'invariant', 'work_notifications_without_path', count(*)
  from public.notifications
 where kind <> 'announcement' and (action_path is null or btrim(action_path) = '');
