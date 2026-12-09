# خطة الرجوع — سجل الأوديت الأمني وقفل ترقية الدور

الميجريشن: `supabase/migrations/20261209090000_security_audit_and_member_guard.sql`

كل الأوامر هنا بتتنفذ على قاعدة البيانات بصلاحية `postgres` (Management API أو psql مباشر).
**مفيش أمر هنا بيمسح بيانات.** الجدول `public.security_audit` بيفضل موجود في كل خطوات الرجوع،
والرجوع بيعطّل التسجيل بس. مسح الجدول نفسه = حذف بيانات، ومحتاج كلمة محمد الصريحة.

## ١. رجوع فوري بدون فقدان أي بيانات (٩٠ ثانية)

ده اللي بيتنفذ لو الدخان على البرودكشن فشل. بيفصل الـtrigger عن الجداول، وبيرجّع سياسة
العضوية القديمة، وبيسيب الجدول وصفوفه في مكانهم.

```sql
begin;

-- 1) فصل التسجيل عن الجداول (الجداول وبياناتها ما بتتلمسش)
drop trigger if exists security_audit_building_mutations on public.building_mutations;
drop trigger if exists security_audit_buildings on public.buildings;
drop trigger if exists security_audit_building_members on public.building_members;
drop trigger if exists security_audit_profiles on public.profiles;
drop trigger if exists security_audit_residents on public.residents;
drop trigger if exists security_audit_owner_payment_reports on public.owner_payment_reports;
drop trigger if exists security_audit_receipts on public.receipts;
drop trigger if exists security_audit_cash_transfers on public.cash_transfers;
drop trigger if exists security_audit_platform_admins on public.platform_admins;

-- 2) سياسة إضافة الأعضاء ترجع للي كانت عليه قبل الحماية
drop policy if exists members_manager_insert on public.building_members;
create policy members_manager_insert on public.building_members
    for insert to authenticated
    with check (
        private.is_building_manager(building_id)
        and private.is_target_account_active(user_id)
    );

-- 3) صلاحية دالة updated_at ترجع زي الأول
grant execute on function public.touch_updated_at() to anon, authenticated;

commit;
```

التحقق بعد الرجوع:

```sql
select count(*) from pg_trigger where tgname like 'security_audit%' and not tgisinternal; -- لازم 0
select polname, pg_get_expr(polwithcheck, polrelid) from pg_policy where polname='members_manager_insert';
```

الدالة `private.log_security_audit()` بتفضل موجودة (مش بتتنفذ لوحدها، ومش مربوطة بجداول)،
والجدول `public.security_audit` بيفضل موجود بكل صفوفه.

## ٢. رجوع كامل من نسخة احتياطية

بيتنفذ لو البيانات نفسها اتأثرت (وده مش متوقع من الميجريشن ده: هو بيضيف جدول وtrigger وسياسة،
ومش بيعدّل ولا بيمسح صفوف موجودة).

النسخة المطلوبة: `backup-20261209T022316Z` (860,038 بايت، sha256 يبدأ بـ `840eef93b3c2`)،
محفوظة كـrelease في الريبو الخاص `manzilsystem/manzil_backups` ومسجلة في `public.backup_catalog`.

```bash
# 1) نزّل النسخة وتأكد من البصمة
gh release download backup-20261209T022316Z --repo manzilsystem/manzil_backups
sha256sum backup-20261209T022316Z.dump   # لازم يطابق 840eef93b3c2…

# 2) استعادة في قاعدة جديدة أولًا (اختبار) — مش على البرودكشن مباشرة
pg_restore --clean --if-exists --no-owner --no-privileges \
  --dbname "$RESTORE_TARGET" backup-20261209T022316Z.dump

# 3) بعد ما تتأكد إن الصفوف سليمة، الاستعادة على البرودكشن
pg_restore --clean --if-exists --no-owner --no-privileges \
  --dbname "$PROD_DATABASE_URL" backup-20261209T022316Z.dump
```

`--clean` بيمسح الكائنات الموجودة قبل الاستعادة، فده **حذف بيانات** ومحتاج كلمة محمد الصريحة
قبل التنفيذ. لو مطلوب رجوع بدون حذف، الخطوة ١ (تعطيل التسجيل) هي الخيار الصح.

## ٣. دخان البرودكشن بعد الميجريشن (بالترتيب)

لو أي بند فشل: خطوة الرجوع ١ فورًا، وبعدها إبلاغ.

1. دخول المدير من المتصفح — الشاشة بتفتح والتوكن بيتم.
2. إضافة تحصيل لوحدة — لازم تتحفظ وتظهر في القائمة، وتتسجل في `security_audit` كـ
   `building_mutations | SNAPSHOT_SAVE` مع `actor_id` المدير و`session_id`.
3. فتح تقرير الخزنة — الأرقام بتظهر بدون أخطاء.
4. دخول مالك — بيشوف وحدته ودفعاته بس، ومش بيشوف سجل الأوديت.

فحص سريع من قاعدة البيانات بعد الدخان:

```sql
select table_name, operation, actor_id, session_id, created_at
  from public.security_audit order by created_at desc limit 10;
```

## ٤. قبل الميجريشن

نسخة احتياطية طازة مسجلة في `public.backup_catalog` في نفس الساعة، مش نسخة قديمة.
