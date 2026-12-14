-- بنية مماثلة لجداول ops-production-state.sql وledger الإنتاج، ببيانات وهمية بالكامل. للاختبار المحلي المؤقت بس.
create schema if not exists private;
create schema if not exists supabase_migrations;
create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
create table public.buildings (id int primary key, name text);
create table public.residents (id int primary key, apartment_number text, monthly_amount numeric);
create table public.income (id int primary key, amount numeric not null);
create table public.expenses (id int primary key, amount numeric not null);
create table public.notifications (id int primary key, kind text not null, action_path text);
insert into public.buildings values (1, 'building-fake');
insert into public.residents values (1, 'A1', 100), (2, 'A2', 150);
insert into public.income values (1, 100), (2, 150);
insert into public.expenses values (1, 40);
insert into public.notifications values (1, 'announcement', null), (2, 'work', '/fake/path');
create function private.helper_one() returns int language sql as 'select 1';
create function public.helper_two() returns int language sql as 'select 2';
create function private.touch() returns trigger language plpgsql as 'begin return new; end';
create trigger trg_touch before insert on public.notifications for each row execute function private.touch();
insert into supabase_migrations.schema_migrations (version) values ('20261210170000');
