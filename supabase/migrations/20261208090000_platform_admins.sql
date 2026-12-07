-- داشبورد صاحب المنصة: صلاحية قراءة عبر كل العقارات.
--
-- صاحب المنصة بيشوف كل البراج والحسابات والمتابعة في مكان واحد، وده محتاج يقرأ براج
-- هو مش عضو فيها. الإضافة **قراءة فقط**: مفيش أي صلاحية كتابة جديدة، وكل السياسات
-- القديمة زي ما هي (السياسات بتتجمع بـOR، فمحدش بيفقد أي وصول كان معاه).
--
-- ROLLBACK:
--   drop policy if exists platform_read_buildings on public.buildings;
--   drop policy if exists platform_read_members on public.building_members;
--   drop policy if exists platform_read_profiles on public.profiles;
--   drop policy if exists platform_read_residents on public.residents;
--   drop policy if exists platform_read_billing_status on public.resident_billing_status;
--   drop policy if exists platform_read_adjustments on public.resident_adjustments;
--   drop policy if exists platform_read_rates on public.resident_subscription_rates;
--   drop policy if exists platform_read_income on public.income;
--   drop policy if exists platform_read_expenses on public.expenses;
--   drop policy if exists platform_admins_select on public.platform_admins;
--   drop function if exists public.is_platform_admin();
--   drop table if exists public.platform_admins;

create table if not exists public.platform_admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;

-- SECURITY DEFINER عشان تقرأ الجدول من غير ما تدخل في recursion مع السياسة اللي بتستخدمها.
create or replace function public.is_platform_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

drop policy if exists platform_admins_select on public.platform_admins;
create policy platform_admins_select on public.platform_admins
for select to authenticated using (public.is_platform_admin());

drop policy if exists platform_read_buildings on public.buildings;
create policy platform_read_buildings on public.buildings
for select to authenticated using (public.is_platform_admin());

drop policy if exists platform_read_members on public.building_members;
create policy platform_read_members on public.building_members
for select to authenticated using (public.is_platform_admin());

drop policy if exists platform_read_profiles on public.profiles;
create policy platform_read_profiles on public.profiles
for select to authenticated using (public.is_platform_admin());

drop policy if exists platform_read_residents on public.residents;
create policy platform_read_residents on public.residents
for select to authenticated using (public.is_platform_admin());

drop policy if exists platform_read_billing_status on public.resident_billing_status;
create policy platform_read_billing_status on public.resident_billing_status
for select to authenticated using (public.is_platform_admin());

drop policy if exists platform_read_adjustments on public.resident_adjustments;
create policy platform_read_adjustments on public.resident_adjustments
for select to authenticated using (public.is_platform_admin());

drop policy if exists platform_read_rates on public.resident_subscription_rates;
create policy platform_read_rates on public.resident_subscription_rates
for select to authenticated using (public.is_platform_admin());

drop policy if exists platform_read_income on public.income;
create policy platform_read_income on public.income
for select to authenticated using (public.is_platform_admin());

drop policy if exists platform_read_expenses on public.expenses;
create policy platform_read_expenses on public.expenses
for select to authenticated using (public.is_platform_admin());

-- صاحب المنصة: حساب manzil.system@gmail.com (نفس حساب الإدارة الموجود في الإنتاج).
-- بنجيبه بالإيميل مش بالـid عشان الميجريشن تشتغل على الستيجنغ كمان (مفيش حساب هناك = مفيش صف).
insert into public.platform_admins (user_id, note)
select p.id, 'صاحب المنصة'
from public.profiles p
join auth.users u on u.id = p.id
where u.email = 'manzil.system@gmail.com'
on conflict (user_id) do nothing;
