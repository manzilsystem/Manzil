# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 16/12 08:10 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1537 PR مدموجة على main كلها، منها 58 في آخر ٢٤ ساعة (محسوبة من آخر 92 دمج مقروءين من GitHub).
- آخر دمج: #1771 fix(push): أرقام الإشعار عربي-هندي وقت الإرسال (16/12 08:09).
- الموقع بيقدم النسخة 1.4.2 (manzil-2e128fc59f) من الكوميت 12f08c40 وآخر main هو d8111cc9، يعني النشر لسه وراه.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- #1772 fix(portal): أرقام الشهر عربي-هندي في كارت البلاغ ونودال البلاغ: فحوصات شغالة: 13/19 خلصت.
- نشر شغال: Deploy Pages على d8111cc9 (بيتنفذ من 16/12 08:09).
- نشر شغال: Deploy Pages على 24735411 (بيتنفذ من 16/12 08:02).
- فحوصات main نفسه: 4/17 خلصت.

**إيه اللي واقف وليه**
- #1672 شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال»: فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests.
- #1673 إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر: فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests.
- #1690 WIP: تجربة تصميم لقطات الحالة (مش للدمج): العنوان أو الـlabel بيقول مش للدمج.

**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)
- #1679 chore(deps): bump actions/upload-artifact from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1680 chore(deps): bump actions/setup-node from 4 to 7: الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1681 build(deps): bump actions/checkout from 4 to 7: الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1682 chore(deps): bump actions/deploy-pages from 4 to 5: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1683 chore(deps): bump actions/configure-pages from 5 to 6: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1687 chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates: الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- نشر main (d8111cc9) لحد ما يبقى هو اللي على الموقع.

## الدليل من المصدر

### PRs مفتوحة
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=open ثم /pulls/{n} و /commits/{sha}/check-runs

| PR | العنوان | الكوميت | الفحوصات (خلصت/الكل، فاشل، شغال) | حالة الدمج | الحالة |
|---|---|---|---|---|---|
| [#1672](https://github.com/manzilsystem/Manzil/pull/1672) | شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال» | b0342128 | 14/18، فاشل 4، شغال 0 | unknown | فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests |
| [#1673](https://github.com/manzilsystem/Manzil/pull/1673) | إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر | 99e04998 | 15/19، فاشل 4، شغال 0 | unknown | فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests |
| [#1679](https://github.com/manzilsystem/Manzil/pull/1679) | chore(deps): bump actions/upload-artifact from 4 to 7 | eaac5b39 | 14/14، فاشل 0، شغال 0 | unknown | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1680](https://github.com/manzilsystem/Manzil/pull/1680) | chore(deps): bump actions/setup-node from 4 to 7 | 8bb955f1 | 17/17، فاشل 0، شغال 0 | blocked | الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1681](https://github.com/manzilsystem/Manzil/pull/1681) | build(deps): bump actions/checkout from 4 to 7 | 38060fa9 | 15/15، فاشل 0، شغال 0 | clean | الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1682](https://github.com/manzilsystem/Manzil/pull/1682) | chore(deps): bump actions/deploy-pages from 4 to 5 | c442a79d | 13/13، فاشل 0، شغال 0 | clean | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1683](https://github.com/manzilsystem/Manzil/pull/1683) | chore(deps): bump actions/configure-pages from 5 to 6 | 6f67e5d9 | 13/13، فاشل 0، شغال 0 | clean | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1687](https://github.com/manzilsystem/Manzil/pull/1687) | chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates | 6ef242f3 | 16/16، فاشل 0، شغال 0 | clean | الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1690](https://github.com/manzilsystem/Manzil/pull/1690) | WIP: تجربة تصميم لقطات الحالة (مش للدمج) | c2da5879 | 14/17، فاشل 3، شغال 0 | dirty | العنوان أو الـlabel بيقول مش للدمج |
| [#1772](https://github.com/manzilsystem/Manzil/pull/1772) | fix(portal): أرقام الشهر عربي-هندي في كارت البلاغ ونودال البلاغ | 0daa7afd | 13/19، فاشل 0، شغال 6 | blocked | فحوصات شغالة: 13/19 خلصت |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
| [#1771](https://github.com/manzilsystem/Manzil/pull/1771) | fix(push): أرقام الإشعار عربي-هندي وقت الإرسال | 16/12 08:09 |
| [#1770](https://github.com/manzilsystem/Manzil/pull/1770) | fix(ds): شاشة التقارير على توكنز الديزاين سيستم | 16/12 08:01 |
| [#1769](https://github.com/manzilsystem/Manzil/pull/1769) | fix(ui): شهور الشاشة وردود عم عبده عربي-هندي زي باقي التطبيق | 16/12 06:46 |
| [#1768](https://github.com/manzilsystem/Manzil/pull/1768) | fix(notices): شهر إعلان الاشتراك عربي-هندي زي باقي التطبيق | 16/12 06:04 |
| [#1767](https://github.com/manzilsystem/Manzil/pull/1767) | fix(reminders): شهور التذكير باسم عربي وأرقام عربية-هندية | 16/12 05:26 |
| [#1766](https://github.com/manzilsystem/Manzil/pull/1766) | fix(owner): إلغاء بلاغ الدفع بيسأل بس لما فيه حاجة مكتوبة هتتضيع | 16/12 05:11 |
| [#1765](https://github.com/manzilsystem/Manzil/pull/1765) | fix(residents): كارت الشقة بيعرض سطر الرجوع «مفتوح» زي القايمة | 16/12 05:00 |
| [#1764](https://github.com/manzilsystem/Manzil/pull/1764) | fix(owner): زرار إغلاق إعدادات المالك على اليمين زي باقي المودالات | 16/12 04:53 |
| [#1763](https://github.com/manzilsystem/Manzil/pull/1763) | fix(receipt): تثبيت مقاس ورق الإيصال على A4 في الطباعة | 16/12 04:23 |
| [#1762](https://github.com/manzilsystem/Manzil/pull/1762) | fix(owner): رقم الموبايل في إعدادات المالك يرجع لرقم الشقة لو البروفايل من غير رقم | 16/12 04:02 |
| [#1761](https://github.com/manzilsystem/Manzil/pull/1761) | fix(forms): رسالة خطأ ثابتة تحت الحقل في المصروف والتحصيل بنمط الـDS | 16/12 03:15 |
| [#1759](https://github.com/manzilsystem/Manzil/pull/1759) | fix(reports): centre KPI values on phones and tablets when they fit | 16/12 02:55 |
| [#1758](https://github.com/manzilsystem/Manzil/pull/1758) | fix(reports): close the KPI grid so the last row has no empty slot | 16/12 02:23 |
| [#1757](https://github.com/manzilsystem/Manzil/pull/1757) | fix(residents): إرجاع شقة معلّقة في نفس شهر التعليق + رسالة الحفظ بتقول السبب | 16/12 02:14 |
| [#1756](https://github.com/manzilsystem/Manzil/pull/1756) | feat(residents): تعليق شقة مفتوح من غير تاريخ رجوع + قايمة الشقق المعلّقة | 16/12 01:38 |
| [#1755](https://github.com/manzilsystem/Manzil/pull/1755) | fix(expenses): keep the receipt icon in the expense modal title | 16/12 01:33 |
| [#1754](https://github.com/manzilsystem/Manzil/pull/1754) | الرئيسية: عرض شهري في كارت «الفلوس الفعلية» — الشهر الحالي افتراضي | 16/12 01:33 |
| [#1753](https://github.com/manzilsystem/Manzil/pull/1753) | fix(toast): stop squeezing toasts to half the viewport on mobile | 16/12 00:51 |
| [#1750](https://github.com/manzilsystem/Manzil/pull/1750) | الرئيسية: كارت «الفلوس الفعلية» — دخل/مصروف/باقي لكل صندوق + المجمع | 16/12 00:34 |
| [#1752](https://github.com/manzilsystem/Manzil/pull/1752) | إصلاح: رسالة «حسابك بانتظار التفعيل» على مسار إعادة التحميل | 16/12 00:17 |
| [#1751](https://github.com/manzilsystem/Manzil/pull/1751) | fix(residents): center apartment tiles on desktop (no size change) | 16/12 00:12 |
| [#1749](https://github.com/manzilsystem/Manzil/pull/1749) | fix(auth): رسالة «بانتظار التفعيل» على مسار الإقلاع كمان | 15/12 23:44 |
| [#1748](https://github.com/manzilsystem/Manzil/pull/1748) | a11y(reports): 45px tap target for «فحص الدقة» (no visual change) | 15/12 23:33 |
| [#1746](https://github.com/manzilsystem/Manzil/pull/1746) | fix(print): paper is Latin like the PDF export, always on a white sheet | 15/12 22:47 |
| [#1745](https://github.com/manzilsystem/Manzil/pull/1745) | fix(auth): رسالة الحساب المجمّد، جلسة رابط التأكيد، ورسالة دخول مضللة | 15/12 22:45 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: d8111cc9 (16/12 08:09)، فحوصات 4/17 خضر
- آخر نشر ناجح على Pages: كوميت 12f08c40 (16/12 06:59)
- Deploy Pages d8111cc9: pending (16/12 08:09)
- Deploy Pages 24735411: in_progress (16/12 08:02)
- Deploy Pages 12f08c40: completed/success (16/12 06:46)
- Deploy Pages bb05d878: completed/success (16/12 06:04)
- Deploy Pages 6129a646: completed/success (16/12 05:26)
- version.json على الموقع: version=1.4.2، release=manzil-2e128fc59f

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
