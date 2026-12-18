# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 18/12 15:11 (توقيت القاهرة) | الريبو: manzilsystem/Manzil | النسخة العامة

## الملخص

**إيه اللي خلص**
- 1588 PR مدموجة على main كلها، منها 16 في آخر ٢٤ ساعة (محسوبة من آخر 326 دمج مقروءين من GitHub).
- آخر دمج: #1837 test(e2e): قياس ٢٣ حارس للتوكنز الدلالية في المتصفح بدل النصوص (18/12 14:13).
- الموقع بيقدم النسخة 1.4.2 (manzil-81f6cb2a0e) وهي نفس آخر main.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- #1841 fix(update): التحديث الذاتي لشاشة الدخول بس، ومش لتاب ضاعت جلسته: فحوصات شغالة: 17/19 خلصت.
- مفيش نشر شغال دلوقتي.
- فحوصات main نفسه: 27/28 خلصت.

**إيه اللي واقف وليه**
- #1672 شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال»: تعارض مع main.
- #1673 إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر: تعارض مع main.
- #1690 WIP: تجربة تصميم لقطات الحالة (مش للدمج): العنوان أو الـlabel بيقول مش للدمج.

**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)
- #1679 chore(deps): bump actions/upload-artifact from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1680 chore(deps): bump actions/setup-node from 4 to 7: الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1681 build(deps): bump actions/checkout from 4 to 7: الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1682 chore(deps): bump actions/deploy-pages from 4 to 5: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1683 chore(deps): bump actions/configure-pages from 5 to 6: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1687 chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates: الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1839 fix(auth): شيل النسخ المكرر من لوحة الهوية في شاشة الدخول: الفحوصات 19/19 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1840 fix(auth): قفل الخمول محلي للتاب ده، والتاب المخفي مايتحسبش خمول: الفحوصات 19/19 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).

## الدليل من المصدر

### PRs مفتوحة
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=open ثم /pulls/{n} و /commits/{sha}/check-runs

| PR | العنوان | الكوميت | الفحوصات (خلصت/الكل، فاشل، شغال) | حالة الدمج | الحالة |
|---|---|---|---|---|---|
| [#1672](https://github.com/manzilsystem/Manzil/pull/1672) | شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال» | b0342128 | 14/18، فاشل 4، شغال 0 | dirty | تعارض مع main |
| [#1673](https://github.com/manzilsystem/Manzil/pull/1673) | إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر | 99e04998 | 15/19، فاشل 4، شغال 0 | dirty | تعارض مع main |
| [#1679](https://github.com/manzilsystem/Manzil/pull/1679) | chore(deps): bump actions/upload-artifact from 4 to 7 | eaac5b39 | 14/14، فاشل 0، شغال 0 | clean | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1680](https://github.com/manzilsystem/Manzil/pull/1680) | chore(deps): bump actions/setup-node from 4 to 7 | 8bb955f1 | 17/17، فاشل 0، شغال 0 | blocked | الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1681](https://github.com/manzilsystem/Manzil/pull/1681) | build(deps): bump actions/checkout from 4 to 7 | 38060fa9 | 15/15، فاشل 0، شغال 0 | blocked | الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1682](https://github.com/manzilsystem/Manzil/pull/1682) | chore(deps): bump actions/deploy-pages from 4 to 5 | c442a79d | 13/13، فاشل 0، شغال 0 | blocked | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1683](https://github.com/manzilsystem/Manzil/pull/1683) | chore(deps): bump actions/configure-pages from 5 to 6 | 6f67e5d9 | 13/13، فاشل 0، شغال 0 | blocked | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1687](https://github.com/manzilsystem/Manzil/pull/1687) | chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates | 6ef242f3 | 16/16، فاشل 0، شغال 0 | clean | الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1690](https://github.com/manzilsystem/Manzil/pull/1690) | WIP: تجربة تصميم لقطات الحالة (مش للدمج) | c2da5879 | 14/17، فاشل 3، شغال 0 | dirty | العنوان أو الـlabel بيقول مش للدمج |
| [#1839](https://github.com/manzilsystem/Manzil/pull/1839) | fix(auth): شيل النسخ المكرر من لوحة الهوية في شاشة الدخول | b1b533a1 | 19/19، فاشل 0، شغال 0 | clean | الفحوصات 19/19 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1840](https://github.com/manzilsystem/Manzil/pull/1840) | fix(auth): قفل الخمول محلي للتاب ده، والتاب المخفي مايتحسبش خمول | 0495315d | 19/19، فاشل 0، شغال 0 | clean | الفحوصات 19/19 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1841](https://github.com/manzilsystem/Manzil/pull/1841) | fix(update): التحديث الذاتي لشاشة الدخول بس، ومش لتاب ضاعت جلسته | c35b2ffc | 17/19، فاشل 0، شغال 2 | blocked | فحوصات شغالة: 17/19 خلصت |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
| [#1837](https://github.com/manzilsystem/Manzil/pull/1837) | test(e2e): قياس ٢٣ حارس للتوكنز الدلالية في المتصفح بدل النصوص | 18/12 14:13 |
| [#1836](https://github.com/manzilsystem/Manzil/pull/1836) | test(e2e): قياس مقياس التوكنز في المتصفح بدل ٢٣ حارس نصي | 18/12 11:26 |
| [#1835](https://github.com/manzilsystem/Manzil/pull/1835) | feat(inventory): الجرد يجيب النسخ الاحتياطية وحالة الإنتاج من مصدرهم، والملف المنشور يفضل نضيف | 18/12 10:56 |
| [#1831](https://github.com/manzilsystem/Manzil/pull/1831) | test(e2e): منيو الصف وتوست تصدير التقارير وعلامات الحقول المطلوبة | 17/12 21:46 |
| [#1829](https://github.com/manzilsystem/Manzil/pull/1829) | test(e2e): قياس القواعد البصرية في المتصفح + إصلاح الفاصل «·» على الشاشات الضيقة | 17/12 21:10 |
| [#1827](https://github.com/manzilsystem/Manzil/pull/1827) | شاشة البداية: الشعار بيترسم مرة واحدة من غير وميض | 17/12 19:05 |
| [#1826](https://github.com/manzilsystem/Manzil/pull/1826) | fix(migrations): إصلاح إشعارات الدخول بيوقف تريجر حماية الإشعارات في الترانزاكشن | 17/12 17:50 |
| [#1825](https://github.com/manzilsystem/Manzil/pull/1825) | fix(notifications): إشعار «دخول من جهاز جديد» بيودّي على قسم «الأجهزة» | 17/12 17:36 |
| [#1824](https://github.com/manzilsystem/Manzil/pull/1824) | تحذير التعليق: الأسطر تفضل محفوظة في النبرة المحايدة | 17/12 17:15 |
| [#1822](https://github.com/manzilsystem/Manzil/pull/1822) | بوابة المالك: زر البلاغ يختفي لو مفيش مستحق · توست المالك تحت الشيت · PIN بدون فقاعة المتصفح | 17/12 17:15 |
| [#1823](https://github.com/manzilsystem/Manzil/pull/1823) | feat(settings): قسم «الأجهزة» — الجلسات المفتوحة وإخراج جهاز واحد | 17/12 17:08 |
| [#1817](https://github.com/manzilsystem/Manzil/pull/1817) | فوتر الدخول: بصمة الإصدار الحقيقي جنب رقم النسخة | 17/12 17:07 |
| [#1818](https://github.com/manzilsystem/Manzil/pull/1818) | docs(ops): التطبيق على الإنتاج بالإيد — التكامل مش بيطبّق الهجرات لحظة الدمج | 17/12 17:06 |
| [#1814](https://github.com/manzilsystem/Manzil/pull/1814) | feat(platform): دالة إنشاء عقار آمنة لصاحب المنصة | 17/12 16:48 |
| [#1821](https://github.com/manzilsystem/Manzil/pull/1821) | test: تغطية المسارات المالية اللي مفيش اختبار كان بيمسكها (نسبة التحصيل · الرصيد السابق · نطاق المبنى) | 17/12 15:40 |
| [#1816](https://github.com/manzilsystem/Manzil/pull/1816) | شريط التحديث: يقول إن النسخة لسه بتوصل ويسمح بمحاولة يدوية تانية | 17/12 15:40 |
| [#1819](https://github.com/manzilsystem/Manzil/pull/1819) | perf: حقن حزمة الإقلاع بعد أول رسم (LCP −١٨٦ مللي في القياس المرفق) | 17/12 15:01 |
| [#1815](https://github.com/manzilsystem/Manzil/pull/1815) | service worker: الأصول اللي عليها ?v= بقت network-first بدل cache-first | 17/12 14:50 |
| [#1813](https://github.com/manzilsystem/Manzil/pull/1813) | تحذير التعليق: نافذة التطبيق المنسقة بدل صندوق المتصفح | 17/12 14:37 |
| [#1811](https://github.com/manzilsystem/Manzil/pull/1811) | fix(assistant): الرفض ما يثبتش الشهر المتذكّر للمالك | 17/12 14:11 |
| [#1812](https://github.com/manzilsystem/Manzil/pull/1812) | fix(assistant): شهر مفيش عليه مستحق مايتقالش عليه «مسدد» | 17/12 13:52 |
| [#1810](https://github.com/manzilsystem/Manzil/pull/1810) | fix(suspend): تحذير التعليق يعدّ كل السجلات المالية مش الدفعات بس | 17/12 13:45 |
| [#1809](https://github.com/manzilsystem/Manzil/pull/1809) | perf(auth): preload شعار الدخول بدل ما الـparser يوصله متأخر | 17/12 13:41 |
| [#1807](https://github.com/manzilsystem/Manzil/pull/1807) | fix(inventory): اقرأ كذا صفحة من الـPRs المقفولة قبل ما تختار الدمجات | 17/12 11:27 |
| [#1806](https://github.com/manzilsystem/Manzil/pull/1806) | test(owner-login): مزامنة الضغطة التانية مع انتهاء المحاولة الأولى (إصلاح flake بيوقف النشر) | 17/12 09:39 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: bdfec078 (18/12 14:13)، فحوصات 27/28 خضر
- آخر نشر ناجح على Pages: كوميت bdfec078 (18/12 14:36)
- Deploy Pages bdfec078: completed/success (18/12 14:13)
- Deploy Pages f1a21101: completed/success (18/12 11:26)
- Deploy Pages 6ba6ec06: completed/success (18/12 10:56)
- Deploy Pages 817ce045: completed/success (17/12 21:46)
- Deploy Pages b6bfde80: completed/success (17/12 21:10)
- version.json على الموقع: version=1.4.2، release=manzil-81f6cb2a0e

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))

### النسخ الاحتياطية
المصدر: GET /repos/manzilsystem/manzil_backups/releases (ريبو خاص، بيتقرا بتوكن النسخة الخاصة)

- النسخ الاحتياطية: مش متاح (الريبو manzilsystem/manzil_backups خاص ومفيش توكن مقروء عليه في النسخة العامة)
