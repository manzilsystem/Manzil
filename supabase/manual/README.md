# supabase/manual

سكربتات اتشغلت يدويًا على قاعدة الإنتاج في وقت ما. **مش** مصدر الحقيقة للسكيمة.

القاعدة: أي object في الإنتاج (عمود، جدول، دالة، جدولة) لازم يكون في `supabase/migrations/`،
والاستثناء الوحيد هو **بيانات** لصفوف موجودة. أي حاجة بره القاعدة دي عيب، لأن البيئة الجديدة
لازم تطلع من الهجرات لوحدها. البيئة الجديدة اللي بتكشف العيب هي `local-seed` في CI: بيبني
السكيمة من الهجرات وبيشغّل التطبيق عليها، فأي عمود ناقص بيظهر كـ4xx.

| الملف | بيعمل إيه | متغطّي بهجرة؟ | ليه لسه هنا |
|---|---|---|---|
| `20261126_arrears_reminder_nudge.sql` | بيعمل `private.queue_arrears_reminder_nudges()` ويجدول `manzil-arrears-reminder-nudge` (`0 7 * * *`) | الدالة ✅ (`20261202000100_arrears_nudge_skip_suspended.sql`) · الجدولة ✅ (`20261210140000_schedule_crons_outside_migrations.sql`) | أرشيف: نسخة أولى اتحل محلها |
| `20261127_arrears_reminder_settings.sql` | بيضيف `buildings.arrears_reminders_enabled` و`arrears_reminder_day` + القيد + الكومنت، ويعيد كتابة دالة الـnudge | الأعمدة ✅ (`20261210130000_arrears_reminder_settings_columns.sql`) · الدالة ✅ (`20261202000100`) · الجدولة ✅ (`20261210140000`) | أرشيف: العمودين قعدوا هنا غلط لحد ١٠ ديسمبر |
| `20261130_remove_building_member_proof.sql` | سكربت إثبات بس (`pg_temp.proof()`)، بيختبر `remove_building_member` وبيموت مع الجلسة | مفيش object دائم — مفيش حاجة تتهاجر | أرشيف: الدالة نفسها في `20261130130000_primary_manager_and_remove_member.sql` |
| `20261202_backfill_billing_start_month.sql` | تعبئة `residents.billing_start_month` لصفوف موجودة | **مش هجرة، ومش هيتحوّل** — بيانات لا سكيمة، وعلى بيئة جديدة مفيش صفوف أصلًا | مقصود: تعبئة لمرة واحدة |

الملفات هنا للتاريخ فقط. متشغّلش واحد منهم على قاعدة جديدة، ولا تضيف واحد جديد من غير ما
تسجّل في الجدول فوق إيه اللي بيعمله ومتغطّي ولا لأ.
