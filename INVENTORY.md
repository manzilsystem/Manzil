# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 15/12 02:44 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1475 PR مدموجة على main كلها، منها 39 في آخر ٢٤ ساعة (محسوبة من آخر 91 دمج مقروءين من GitHub).
- آخر دمج: #1699 أساس الحساب — الدفعة ٢: توقعات الخزنة، منحنى التحصيل، سلوك السداد، طرق الدفع (15/12 02:44).
- الموقع بيقدم النسخة 1.4.2 (manzil-ab11fe9b84) من الكوميت 01d16cd3 وآخر main هو 3938012b، يعني النشر لسه وراه.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- مفيش PR فحوصاتها شغالة دلوقتي.
- نشر شغال: Deploy Pages على 3938012b (بيتنفذ من 15/12 02:44).
- فحوصات main نفسه: 1/18 خلصت.

**إيه اللي واقف وليه**
- #1515 feat(global-search): البحث العام كامل على فرع منفصل (مش للدمج قبل موافقة محمد): العنوان أو الـlabel بيقول مش للدمج.
- #1672 شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال»: فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests.
- #1673 إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر: فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests.
- #1690 WIP: تجربة تصميم لقطات الحالة (مش للدمج): العنوان أو الـlabel بيقول مش للدمج.

**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)
- #1679 chore(deps): bump actions/upload-artifact from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1680 chore(deps): bump actions/setup-node from 4 to 7: الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1681 chore(deps): bump actions/checkout from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1682 chore(deps): bump actions/deploy-pages from 4 to 5: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1683 chore(deps): bump actions/configure-pages from 5 to 6: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1687 chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates: الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- نشر main (3938012b) لحد ما يبقى هو اللي على الموقع.

## الدليل من المصدر

### PRs مفتوحة
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=open ثم /pulls/{n} و /commits/{sha}/check-runs

| PR | العنوان | الكوميت | الفحوصات (خلصت/الكل، فاشل، شغال) | حالة الدمج | الحالة |
|---|---|---|---|---|---|
| [#1515](https://github.com/manzilsystem/Manzil/pull/1515) | feat(global-search): البحث العام كامل على فرع منفصل (مش للدمج قبل موافقة محمد) | f09ca125 | 16/16، فاشل 0، شغال 0 | unknown | العنوان أو الـlabel بيقول مش للدمج |
| [#1672](https://github.com/manzilsystem/Manzil/pull/1672) | شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال» | b0342128 | 14/18، فاشل 4، شغال 0 | unknown | فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests |
| [#1673](https://github.com/manzilsystem/Manzil/pull/1673) | إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر | 99e04998 | 15/19، فاشل 4، شغال 0 | unknown | فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests |
| [#1679](https://github.com/manzilsystem/Manzil/pull/1679) | chore(deps): bump actions/upload-artifact from 4 to 7 | eaac5b39 | 14/14، فاشل 0، شغال 0 | unknown | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1680](https://github.com/manzilsystem/Manzil/pull/1680) | chore(deps): bump actions/setup-node from 4 to 7 | 8bb955f1 | 17/17، فاشل 0، شغال 0 | unknown | الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1681](https://github.com/manzilsystem/Manzil/pull/1681) | chore(deps): bump actions/checkout from 4 to 7 | bb969dbf | 14/14، فاشل 0، شغال 0 | unknown | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1682](https://github.com/manzilsystem/Manzil/pull/1682) | chore(deps): bump actions/deploy-pages from 4 to 5 | c442a79d | 13/13، فاشل 0، شغال 0 | unknown | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1683](https://github.com/manzilsystem/Manzil/pull/1683) | chore(deps): bump actions/configure-pages from 5 to 6 | 6f67e5d9 | 13/13، فاشل 0، شغال 0 | unknown | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1687](https://github.com/manzilsystem/Manzil/pull/1687) | chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates | 6ef242f3 | 16/16، فاشل 0، شغال 0 | unknown | الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1690](https://github.com/manzilsystem/Manzil/pull/1690) | WIP: تجربة تصميم لقطات الحالة (مش للدمج) | c2da5879 | 14/17، فاشل 3، شغال 0 | unknown | العنوان أو الـlabel بيقول مش للدمج |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
| [#1699](https://github.com/manzilsystem/Manzil/pull/1699) | أساس الحساب — الدفعة ٢: توقعات الخزنة، منحنى التحصيل، سلوك السداد، طرق الدفع | 15/12 02:44 |
| [#1698](https://github.com/manzilsystem/Manzil/pull/1698) | feat(reports): أساس تقرير الفترة باسمه وشرحه (شاشة + PDF) | 15/12 01:44 |
| [#1696](https://github.com/manzilsystem/Manzil/pull/1696) | feat(reports): أساس كل بلوك وسبب الفرق في تقرير الخزنة (شاشة + PDF) | 15/12 00:44 |
| [#1694](https://github.com/manzilsystem/Manzil/pull/1694) | docs(design-system): قسم التوست في دليل التصميم + حماية ضد أي variant جديد | 14/12 23:09 |
| [#1692](https://github.com/manzilsystem/Manzil/pull/1692) | fix(mfa): زر الرمز الاحتياطي يبدّل الوضع (تسمية + رجوع) | 14/12 22:49 |
| [#1693](https://github.com/manzilsystem/Manzil/pull/1693) | inventory: تصحيح صياغتين في الملف العام | 14/12 22:26 |
| [#1688](https://github.com/manzilsystem/Manzil/pull/1688) | feat(inventory): جرد منزل بيتكتب لوحده | 14/12 22:02 |
| [#1678](https://github.com/manzilsystem/Manzil/pull/1678) | fix(numerals): الشارات الصغيرة لاتيني وشهر البحث عربي-هندي | 14/12 21:32 |
| [#1691](https://github.com/manzilsystem/Manzil/pull/1691) | ci: لقطات حالة الإنتاج مابتتحفظش في ريبو عام، والنتيجة نجاح/جزئي/فشل | 14/12 21:04 |
| [#1689](https://github.com/manzilsystem/Manzil/pull/1689) | fix(mfa): ترتيب كارت التفعيل (العنوان/QR/السر) | 14/12 20:36 |
| [#1686](https://github.com/manzilsystem/Manzil/pull/1686) | fix(auth+mfa): مفيش نص قاعدة خام للمستخدم + شاشة تسجيل التحقق بخطوتين كاملة | 14/12 20:01 |
| [#1677](https://github.com/manzilsystem/Manzil/pull/1677) | fix(search): «إعدادات» يفتح الإعدادات نفسها مش أقسامها بس | 14/12 19:40 |
| [#1676](https://github.com/manzilsystem/Manzil/pull/1676) | fix(search): «إيصال» يلاقي حركات التحصيل — المطابقة على الكلمات المعروضة في الصف | 14/12 19:09 |
| [#1674](https://github.com/manzilsystem/Manzil/pull/1674) | fix(auth): لا تعرض نص خطأ قاعدة البيانات على شاشة الدخول | 14/12 18:44 |
| [#1671](https://github.com/manzilsystem/Manzil/pull/1671) | التحديث ما يطردش الجلسة: قرار إعادة التحميل من حالة الجلسة مش من كلاس CSS | 14/12 18:28 |
| [#1675](https://github.com/manzilsystem/Manzil/pull/1675) | fix(auth): مفيش تحميل لبيانات المبنى قبل جلسة حقيقية عند العميل | 14/12 17:44 |
| [#1670](https://github.com/manzilsystem/Manzil/pull/1670) | توثيق: الهجرة اليدوية لازم تكتب صف الـledger في نفس الترنزاكشن | 14/12 16:27 |
| [#1669](https://github.com/manzilsystem/Manzil/pull/1669) | السجل الأمني: اسم الفاعل بيتبعت base64 (الأسماء العربية كانت بتكسر مسار الخدمة) | 14/12 15:55 |
| [#1668](https://github.com/manzilsystem/Manzil/pull/1668) | السجل الأمني: دوال الخدمة تمرّر مين طلب العملية | 14/12 15:34 |
| [#1667](https://github.com/manzilsystem/Manzil/pull/1667) | السجل الأمني: الفاعل من الطبقة اللي عارفة الحقيقة + مصدر الفاعل + عرض قبل/بعد | 14/12 15:15 |
| [#1666](https://github.com/manzilsystem/Manzil/pull/1666) | fix(header): the ⋯ menu — readable in light mode and stays inside the screen | 14/12 15:00 |
| [#1665](https://github.com/manzilsystem/Manzil/pull/1665) | إصلاح سباق جلسة الدخول: التحميل يمسك جلسة واحدة والـlistener ما يلمسش الحالة وقت الدخول | 14/12 13:56 |
| [#1663](https://github.com/manzilsystem/Manzil/pull/1663) | test(fields): compare the field height in whole pixels | 14/12 07:35 |
| [#1635](https://github.com/manzilsystem/Manzil/pull/1635) | fix(residents): خانة اشتراك الشقة بتفتح فاضية بدل القيمة الافتراضية | 14/12 07:04 |
| [#1633](https://github.com/manzilsystem/Manzil/pull/1633) | fix(display): أرقام الشقق عربي في البحث والإيصالات وبلاغات الملاك | 14/12 06:46 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: 3938012b (15/12 02:44)، فحوصات 1/18 خضر
- آخر نشر ناجح على Pages: كوميت 01d16cd3 (15/12 01:57)
- Deploy Pages 3938012b: in_progress (15/12 02:44)
- Deploy Pages 01d16cd3: completed/success (15/12 01:44)
- Deploy Pages 103396a3: completed/success (15/12 00:44)
- Deploy Pages b8f987bd: completed/success (14/12 23:09)
- Deploy Pages de1b7fc1: completed/success (14/12 22:49)
- version.json على الموقع: version=1.4.2، release=manzil-ab11fe9b84

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
