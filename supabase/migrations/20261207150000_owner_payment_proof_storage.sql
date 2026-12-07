-- صور إثبات الدفع لبلاغات المالك: بكيت خاص في Supabase Storage + سياسات وصول.
--
-- إضافي بحت: مفيش أي تغيير على جدول موجود. الباكيت خاص (public = false)، والملفات
-- بتتخزن على مسار <building_id>/<resident_id>/<file>، والسياسات بتقرا نفس المسار:
--   * المالك بيكتب ويقرا في مجلد شقته هو بس.
--   * مدير العمارة بيقرا صور عمارته (عشان يراجع البلاغ قبل القرار).
--   * مفيش قراءة عامة، ومفيش صلاحية كتابة للمدير: الصورة بترفع من المالك بس.
-- العمود photo_path في owner_payment_reports موجود من 20261202130000، وشرطه إن
-- المسار يبدأ بـ building_id — نفس المسار اللي هنا.
--
-- ملاحظة مهمة: جوه subquery على public.residents الاسم `name` بيتحل لعمود الشقة
-- (اسم المالك) مش لـ storage.objects.name، فكل الفحص في دالة private واحدة
-- بتاخد قيمتين uuid — مفيش أي التباس في الأسماء.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'owner-payment-proofs',
  'owner-payment-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do nothing;

-- هل المستخدم الحالي مالك الشقة دي في العمارة دي؟
create or replace function private.owner_owns_resident(p_building_id uuid, p_resident_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.residents r
    where r.user_id = (select auth.uid())
      and r.building_id = p_building_id
      and r.id = p_resident_id
  );
$$;

revoke all on function private.owner_owns_resident(uuid, uuid) from public, anon;
grant execute on function private.owner_owns_resident(uuid, uuid) to authenticated;

-- كتابة: المالك في مجلد شقته بس، وبس لو الشقة بتاعته فعلاً.
drop policy if exists owner_payment_proofs_insert on storage.objects;
create policy owner_payment_proofs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'owner-payment-proofs'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
    and private.owner_owns_resident(((storage.foldername(name))[1])::uuid, ((storage.foldername(name))[2])::uuid)
  );

-- قراءة: صاحب الشقة أو مدير العمارة.
drop policy if exists owner_payment_proofs_select on storage.objects;
create policy owner_payment_proofs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'owner-payment-proofs'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
    and (
      private.owner_owns_resident(((storage.foldername(name))[1])::uuid, ((storage.foldername(name))[2])::uuid)
      or private.is_building_manager(((storage.foldername(name))[1])::uuid)
    )
  );

-- ROLLBACK:
--   drop policy if exists owner_payment_proofs_insert on storage.objects;
--   drop policy if exists owner_payment_proofs_select on storage.objects;
--   delete from storage.objects where bucket_id = 'owner-payment-proofs';
--   delete from storage.buckets where id = 'owner-payment-proofs';
--   drop function if exists private.owner_owns_resident(uuid, uuid);
