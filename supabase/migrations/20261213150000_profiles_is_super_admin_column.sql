-- عمود profiles.is_super_admin: تعريفه في الهجرات (13 ديسمبر 2026)
--
-- المشكلة: العمود موجود على الإنتاج وعلى staging، لكن مفيش أي migration في الريبو
-- بيعمله — اتضاف بره الهجرات. أي قاعدة جديدة بتتبني من ملفات الهجرات مابيكونش
-- فيها العمود، وأول كود بيستخدمه بيفشل:
--   ERROR: column p.is_super_admin does not exist (SQLSTATE 42703)
--
-- ده ظهر فعليًا في CI: هجرة التحقق بخطوتين (MFA) — اللي لسه على فرع مش على main —
-- بتقرا العمود في دالة SQL، فـ«Local Supabase seed validation» و«Multi-unit
-- owner end-to-end» كانوا بيفشلوا عند تشغيل الستاك، قبل أي اختبار.
--
-- السطر ده:
--   • على الإنتاج وstaging: no-op، لأن العمود موجود بنفس التعريف بالظبط
--     (boolean NOT NULL DEFAULT false — متأكد من information_schema في الاتنين).
--   • على أي قاعدة جديدة: بينشئ نفس العمود، فأي شغل جاي بيستخدمه يشتغل.
--
-- مفيش أي تغيير في بيانات أو صلاحيات: العمود موجود بالفعل في كل قاعدة فيها بيانات.
-- ROLLBACK: لا شيء — الحذف هيكسر أي كود بيقرا العمود، والقيمة الافتراضية false
-- على الصفوف القديمة هي نفس السلوك الحالي.

alter table public.profiles
    add column if not exists is_super_admin boolean not null default false;
