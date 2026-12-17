# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 17/12 15:36 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1572 PR مدموجة على main كلها، منها 21 في آخر ٢٤ ساعة (محسوبة من آخر 326 دمج مقروءين من GitHub).
- آخر دمج: #1819 perf: حقن حزمة الإقلاع بعد أول رسم (LCP −١٨٦ مللي في القياس المرفق) (17/12 15:01).
- الموقع بيقدم النسخة 1.4.2 (manzil-f6bae7f3ca) من الكوميت fb0ed672 وآخر main هو a18051f2، يعني النشر لسه وراه.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- مفيش PR فحوصاتها شغالة دلوقتي.
- نشر شغال: Deploy Pages على a18051f2 (بيتنفذ من 17/12 15:01).
- فحوصات main نفسه: 19/39 خلصت.

**إيه اللي واقف وليه**
- #1672 شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال»: تعارض مع main.
- #1673 إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر: تعارض مع main.
- #1690 WIP: تجربة تصميم لقطات الحالة (مش للدمج): العنوان أو الـlabel بيقول مش للدمج.
- #1814 feat(platform): دالة إنشاء عقار آمنة لصاحب المنصة: فحص فاشل: multi-unit، Chromium smoke and settings flows (4)، Chromium smoke and settings flows (2)، Chromium smoke and settings flows (3).
- #1817 فوتر الدخول: بصمة الإصدار الحقيقي جنب رقم النسخة: فحص فاشل: Migration drift.
- #1818 docs(ops): التطبيق على الإنتاج بالإيد — التكامل مش بيطبّق الهجرات لحظة الدمج: مسودة (draft).
- #1822 بوابة المالك: زر البلاغ يختفي لو مفيش مستحق · توست المالك تحت الشيت · PIN بدون فقاعة المتصفح: فحص فاشل: Migration drift، Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3).
- #1823 feat(settings): قسم «الأجهزة» — الجلسات المفتوحة وإخراج جهاز واحد: فحص فاشل: Migration drift.
- main نفسه فيه فحص فاشل: Write INVENTORY.md، Write INVENTORY.md، Write INVENTORY.md، Write INVENTORY.md، Write INVENTORY.md، Write INVENTORY.md، Write INVENTORY.md، Write INVENTORY.md، Write INVENTORY.md، Write INVENTORY.md، Write INVENTORY.md.

**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)
- #1679 chore(deps): bump actions/upload-artifact from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1680 chore(deps): bump actions/setup-node from 4 to 7: الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1681 build(deps): bump actions/checkout from 4 to 7: الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1682 chore(deps): bump actions/deploy-pages from 4 to 5: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1683 chore(deps): bump actions/configure-pages from 5 to 6: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1687 chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates: الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1816 شريط التحديث: يقول إن النسخة لسه بتوصل ويسمح بمحاولة يدوية تانية: الفحوصات 19/19 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1821 test: تغطية المسارات المالية اللي مفيش اختبار كان بيمسكها (نسبة التحصيل · الرصيد السابق · نطاق المبنى): الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- نشر main (a18051f2) لحد ما يبقى هو اللي على الموقع.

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
| [#1814](https://github.com/manzilsystem/Manzil/pull/1814) | feat(platform): دالة إنشاء عقار آمنة لصاحب المنصة | fa4e5a5b | 13/20، فاشل 4، شغال 3 | blocked | فحص فاشل: multi-unit، Chromium smoke and settings flows (4)، Chromium smoke and settings flows (2)، Chromium smoke and settings flows (3) |
| [#1816](https://github.com/manzilsystem/Manzil/pull/1816) | شريط التحديث: يقول إن النسخة لسه بتوصل ويسمح بمحاولة يدوية تانية | ee73903b | 19/19، فاشل 0، شغال 0 | clean | الفحوصات 19/19 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1817](https://github.com/manzilsystem/Manzil/pull/1817) | فوتر الدخول: بصمة الإصدار الحقيقي جنب رقم النسخة | 2645db47 | 18/19، فاشل 1، شغال 0 | blocked | فحص فاشل: Migration drift |
| [#1818](https://github.com/manzilsystem/Manzil/pull/1818) | docs(ops): التطبيق على الإنتاج بالإيد — التكامل مش بيطبّق الهجرات لحظة الدمج | a1890e4e | 11/11، فاشل 0، شغال 0 | clean | مسودة (draft) |
| [#1821](https://github.com/manzilsystem/Manzil/pull/1821) | test: تغطية المسارات المالية اللي مفيش اختبار كان بيمسكها (نسبة التحصيل · الرصيد السابق · نطاق المبنى) | adbd1fa0 | 15/15، فاشل 0، شغال 0 | clean | الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1822](https://github.com/manzilsystem/Manzil/pull/1822) | بوابة المالك: زر البلاغ يختفي لو مفيش مستحق · توست المالك تحت الشيت · PIN بدون فقاعة المتصفح | 18d7bf90 | 15/19، فاشل 3، شغال 1 | blocked | فحص فاشل: Migration drift، Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3) |
| [#1823](https://github.com/manzilsystem/Manzil/pull/1823) | feat(settings): قسم «الأجهزة» — الجلسات المفتوحة وإخراج جهاز واحد | be4061da | 15/20، فاشل 1، شغال 4 | blocked | فحص فاشل: Migration drift |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
| [#1819](https://github.com/manzilsystem/Manzil/pull/1819) | perf: حقن حزمة الإقلاع بعد أول رسم (LCP −١٨٦ مللي في القياس المرفق) | 17/12 15:01 |
| [#1815](https://github.com/manzilsystem/Manzil/pull/1815) | service worker: الأصول اللي عليها ?v= بقت network-first بدل cache-first | 17/12 14:50 |
| [#1813](https://github.com/manzilsystem/Manzil/pull/1813) | تحذير التعليق: نافذة التطبيق المنسقة بدل صندوق المتصفح | 17/12 14:37 |
| [#1811](https://github.com/manzilsystem/Manzil/pull/1811) | fix(assistant): الرفض ما يثبتش الشهر المتذكّر للمالك | 17/12 14:11 |
| [#1812](https://github.com/manzilsystem/Manzil/pull/1812) | fix(assistant): شهر مفيش عليه مستحق مايتقالش عليه «مسدد» | 17/12 13:52 |
| [#1810](https://github.com/manzilsystem/Manzil/pull/1810) | fix(suspend): تحذير التعليق يعدّ كل السجلات المالية مش الدفعات بس | 17/12 13:45 |
| [#1809](https://github.com/manzilsystem/Manzil/pull/1809) | perf(auth): preload شعار الدخول بدل ما الـparser يوصله متأخر | 17/12 13:41 |
| [#1807](https://github.com/manzilsystem/Manzil/pull/1807) | fix(inventory): اقرأ كذا صفحة من الـPRs المقفولة قبل ما تختار الدمجات | 17/12 11:27 |
| [#1806](https://github.com/manzilsystem/Manzil/pull/1806) | test(owner-login): مزامنة الضغطة التانية مع انتهاء المحاولة الأولى (إصلاح flake بيوقف النشر) | 17/12 09:39 |
| [#1804](https://github.com/manzilsystem/Manzil/pull/1804) | chore(security): وقف طبع أعداد الإنتاج + بيانات صناعية في الـfixture + تنضيف ملاحظة الإيصال | 17/12 08:56 |
| [#1802](https://github.com/manzilsystem/Manzil/pull/1802) | perf(receipts,pin): إيصال أخف ورمز مالك أسرع | 17/12 04:06 |
| [#1801](https://github.com/manzilsystem/Manzil/pull/1801) | perf(pdf): تسخين حزمة تصدير PDF وخطوطه في وقت خامل | 17/12 03:48 |
| [#1799](https://github.com/manzilsystem/Manzil/pull/1799) | feat(auth): تنبيه صاحب الحساب لما حد يدخل من جهاز جديد | 17/12 02:24 |
| [#1798](https://github.com/manzilsystem/Manzil/pull/1798) | perf(auth): تحميل مكتبة Supabase بالتوازي لما فيه جلسة محفوظة | 17/12 00:34 |
| [#1797](https://github.com/manzilsystem/Manzil/pull/1797) | perf(auth) مرحلة ٤: قواعد شاشة الدخول الحرجة في الملف الحرج | 16/12 23:03 |
| [#1795](https://github.com/manzilsystem/Manzil/pull/1795) | perf(auth) مرحلة ٣: مكتبة Supabase بره سلسلة الإقلاع | 16/12 20:59 |
| [#1794](https://github.com/manzilsystem/Manzil/pull/1794) | perf(auth) مرحلة ٢: state.js وsettings.js بره سلسلة الإقلاع | 16/12 20:08 |
| [#1793](https://github.com/manzilsystem/Manzil/pull/1793) | fix(auth): انتظار حزمة التطبيق بعد نجاح الدخول مش قبل التحقق | 16/12 18:57 |
| [#1791](https://github.com/manzilsystem/Manzil/pull/1791) | perf(auth): شاشة الدخول تبقى تفاعلية قبل تحميل حزمة التطبيق | 16/12 18:31 |
| [#1790](https://github.com/manzilsystem/Manzil/pull/1790) | style(auth): سطرين لرسائل الدخول مع عزل اتجاهي للمثال | 16/12 18:00 |
| [#1789](https://github.com/manzilsystem/Manzil/pull/1789) | دخول المالك: قبول الرقم بالكود الدولي من غير + | 16/12 17:08 |
| [#1787](https://github.com/manzilsystem/Manzil/pull/1787) | بوابة المالك: تباين زر واتساب في الوضع الغامق (١.١:١ → ٧:١+) | 16/12 12:47 |
| [#1786](https://github.com/manzilsystem/Manzil/pull/1786) | طلب الرقم السري: التأكيد يفضل ظاهر بعد الضغط (بوابة المالك) | 16/12 12:20 |
| [#1785](https://github.com/manzilsystem/Manzil/pull/1785) | عدّاد تاب التقارير: الـlabel بعرض الكلمة عشان الشارة تلزق عليها | 16/12 11:45 |
| [#1784](https://github.com/manzilsystem/Manzil/pull/1784) | عدّاد تاب التقارير: الشارة تتعلّق بكلمة «التقارير» | 16/12 11:27 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: a18051f2 (17/12 15:01)، فحوصات 19/39 خضر
- آخر نشر ناجح على Pages: كوميت fb0ed672 (17/12 15:21)
- Deploy Pages a18051f2: in_progress (17/12 15:01)
- Deploy Pages 3e497382: completed/cancelled (17/12 14:50)
- Deploy Pages fb0ed672: completed/success (17/12 14:37)
- Deploy Pages 0b7c7eb3: completed/success (17/12 14:11)
- Deploy Pages 5afb64ee: completed/success (17/12 13:53)
- version.json على الموقع: version=1.4.2، release=manzil-f6bae7f3ca

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
