# قسم «الأجهزة»: الجلسات المفتوحة وإخراج جهاز واحد

**الملف:** `js/devices.js` · **الهجرة:** `supabase/migrations/20261217150000_login_device_sessions.sql`

## المصدر

`auth.sessions` هو المصدر الوحيد: كل تسجيل دخول بيعمل صف جلسة، و`refreshed_at`
بيتحدث مع كل تجديد للرمز، فآخر نشاط حقيقي من غير أي تتبع إضافي. مفيش جدول جديد
ومفيش IP ومفيش موقع.

## الجهاز

بصمة من الـuser-agent (`private.login_device_key`): حروف صغيرة، أرقام الإصدارات
محذوفة، مسافات مضغوطة، وبعدها SHA-256. تحديث المتصفح ما يخليش نفس الجهاز جديد.
الاسم اللي بيتعرض («أندرويد · كروم» / «ويندوز · كروم») بيتحسب في الواجهة من نفس
الـuser-agent، ونوعه بكلمة عربية («موبايل» / «تابلت» / «كمبيوتر» / «جهاز») لأن خط
أيقونات التطبيق مجموعة مختارة ومفيهوش أيقونات لابتوب/تابلت.

## الـuser-agent الحقيقي

الدخول بيمر على `manager-login` / `owner-login`، فـGoTrue كان بيسجل
`Deno/…` لكل الجلسات. `fetchBackend` بيبعت الـuser-agent بتاع الجهاز في نداء
`/auth/v1/token`، فالجلسة بتتسجل بالجهاز الحقيقي. الجلسات القديمة اللي اتسجلت قبل
كده بتظهر «جهاز غير معروف» — مفيش بيانات تقول إنها من أنهي جهاز.

## الإخراج

`public.revoke_login_device(p_device_key)` بيمسح صفوف جلسات الجهاز، و
`auth.refresh_tokens` بيمسح معاها بـ`ON DELETE CASCADE`. النتيجة:

- الجهاز ما يقدرش يجدّد الرمز بعد كده (اتأكد في staging: `refresh` بيرجع 400/401).
- رمز الوصول اللي معاه بيفضل صالح لحد ما ينتهي (ساعة على الأكثر) — نفس سلوك
  `signOut` في GoTrue، وده مكتوب في الشاشة.
- جلسة الجهاز الحالي ما بتتمسحش أبدًا من هنا (`session_id` من الـJWT)، عشان
  المستخدم ما يخرجش نفسه بالغلط؛ لقفل الجهاز الحالي فيه «قفل الجلسة».

## الاختبارات

- `tests/settings-devices.test.cjs`: أسماء الأجهزة، آخر نشاط بالعربي، الترتيب
  (الحالي الأول)، التأكيد قبل الطرد، ومنع الطرد من غير مفتاح صحيح.
- `e2e/settings-devices.spec.js`: القسم على الموبايل والديسكتوب بنداءات REST
  معترضة، مع نافذة التأكيد المنسقة وحالة الخطأ.
- `e2e/devices-staging.spec.js`: staging حقيقي — دخول من جهازين، طرد واحد،
  والتأكد إن `refresh token` بتاعه بقى مرفوض. بيتشغل بـ`STAGING_E2E=1` بس.

## الرجوع

```sql
drop function if exists public.revoke_login_device(text);
drop function if exists public.my_login_devices();
drop function if exists private.current_session_id();
drop function if exists private.login_device_key(text);
```
والواجهة: شيل تاب «الأجهزة» من `src/partials/modals.html` و`SETTINGS_TABS` في
`js/settings.js`، وامسح `js/devices.js` من `src/partials/lazy-scripts.html`.
