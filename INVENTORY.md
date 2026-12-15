# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 15/12 11:44 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1482 PR مدموجة على main كلها، منها 29 في آخر ٢٤ ساعة (محسوبة من آخر 90 دمج مقروءين من GitHub).
- آخر دمج: #1708 feat(ds): نافذة التأكيد على مكوّنات الديزاين سيستم (15/12 11:34).
- الموقع بيقدم النسخة 1.4.2 (manzil-b98fc8f962) من الكوميت 8c249525 وآخر main هو fc696ef6، يعني النشر لسه وراه.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- #1710 feat(owner-reports): قرارات البلاغات المستنية رقم تظهر للمدير: فحوصات شغالة: 10/18 خلصت.
- نشر شغال: Deploy Pages على fc696ef6 (بيتنفذ من 15/12 11:34).
- فحوصات main نفسه: 19/21 خلصت.

**إيه اللي واقف وليه**
- #1672 شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال»: تعارض مع main.
- #1673 إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر: تعارض مع main.
- #1690 WIP: تجربة تصميم لقطات الحالة (مش للدمج): العنوان أو الـlabel بيقول مش للدمج.
- #1709 feat(ds): تأكيد الحركات المالية بالأرقام، والافتراضي إلغاء: فحص فاشل: Chromium smoke and settings flows (1)، Chromium smoke and settings flows (4).

**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)
- #1679 chore(deps): bump actions/upload-artifact from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1680 chore(deps): bump actions/setup-node from 4 to 7: الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1681 chore(deps): bump actions/checkout from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1682 chore(deps): bump actions/deploy-pages from 4 to 5: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1683 chore(deps): bump actions/configure-pages from 5 to 6: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1687 chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates: الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- نشر main (fc696ef6) لحد ما يبقى هو اللي على الموقع.

## الدليل من المصدر

### PRs مفتوحة
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=open ثم /pulls/{n} و /commits/{sha}/check-runs

| PR | العنوان | الكوميت | الفحوصات (خلصت/الكل، فاشل، شغال) | حالة الدمج | الحالة |
|---|---|---|---|---|---|
| [#1672](https://github.com/manzilsystem/Manzil/pull/1672) | شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال» | b0342128 | 14/18، فاشل 4، شغال 0 | dirty | تعارض مع main |
| [#1673](https://github.com/manzilsystem/Manzil/pull/1673) | إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر | 99e04998 | 15/19، فاشل 4، شغال 0 | dirty | تعارض مع main |
| [#1679](https://github.com/manzilsystem/Manzil/pull/1679) | chore(deps): bump actions/upload-artifact from 4 to 7 | eaac5b39 | 14/14، فاشل 0، شغال 0 | clean | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1680](https://github.com/manzilsystem/Manzil/pull/1680) | chore(deps): bump actions/setup-node from 4 to 7 | 8bb955f1 | 17/17، فاشل 0، شغال 0 | clean | الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1681](https://github.com/manzilsystem/Manzil/pull/1681) | chore(deps): bump actions/checkout from 4 to 7 | bb969dbf | 14/14، فاشل 0، شغال 0 | blocked | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1682](https://github.com/manzilsystem/Manzil/pull/1682) | chore(deps): bump actions/deploy-pages from 4 to 5 | c442a79d | 13/13، فاشل 0، شغال 0 | clean | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1683](https://github.com/manzilsystem/Manzil/pull/1683) | chore(deps): bump actions/configure-pages from 5 to 6 | 6f67e5d9 | 13/13، فاشل 0، شغال 0 | clean | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1687](https://github.com/manzilsystem/Manzil/pull/1687) | chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates | 6ef242f3 | 16/16، فاشل 0، شغال 0 | clean | الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1690](https://github.com/manzilsystem/Manzil/pull/1690) | WIP: تجربة تصميم لقطات الحالة (مش للدمج) | c2da5879 | 14/17، فاشل 3، شغال 0 | dirty | العنوان أو الـlabel بيقول مش للدمج |
| [#1709](https://github.com/manzilsystem/Manzil/pull/1709) | feat(ds): تأكيد الحركات المالية بالأرقام، والافتراضي إلغاء | 32c8cc81 | 16/18، فاشل 2، شغال 0 | blocked | فحص فاشل: Chromium smoke and settings flows (1)، Chromium smoke and settings flows (4) |
| [#1710](https://github.com/manzilsystem/Manzil/pull/1710) | feat(owner-reports): قرارات البلاغات المستنية رقم تظهر للمدير | 8013c260 | 10/18، فاشل 0، شغال 8 | blocked | فحوصات شغالة: 10/18 خلصت |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
| [#1708](https://github.com/manzilsystem/Manzil/pull/1708) | feat(ds): نافذة التأكيد على مكوّنات الديزاين سيستم | 15/12 11:34 |
| [#1707](https://github.com/manzilsystem/Manzil/pull/1707) | feat(ds): الهيكل العظمي حوالين إعادة تحميل بيانات العمارة | 15/12 11:22 |
| [#1706](https://github.com/manzilsystem/Manzil/pull/1706) | feat(ds): حالات تحميل بمكوّنات الديزاين سيستم على الرئيسية والخزنة والشقق والتقارير | 15/12 10:59 |
| [#1703](https://github.com/manzilsystem/Manzil/pull/1703) | أساس الحساب — الدفعة ٦: تقرير الإعفاءات والتخفيضات | 15/12 05:05 |
| [#1702](https://github.com/manzilsystem/Manzil/pull/1702) | أساس الحساب — الدفعة ٥: تقرير المصروفات | 15/12 04:49 |
| [#1701](https://github.com/manzilsystem/Manzil/pull/1701) | أساس الحساب — الدفعة ٤: تقرير الملاك | 15/12 03:37 |
| [#1700](https://github.com/manzilsystem/Manzil/pull/1700) | أساس الحساب — الدفعة ٣: تقرير المتأخرات | 15/12 03:23 |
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

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: fc696ef6 (15/12 11:34)، فحوصات 19/21 خضر
- آخر نشر ناجح على Pages: كوميت 8c249525 (15/12 11:37)
- Deploy Pages fc696ef6: in_progress (15/12 11:34)
- Deploy Pages 8c249525: completed/success (15/12 11:23)
- Deploy Pages c49c4acf: completed/success (15/12 10:59)
- Deploy Pages 168d357e: completed/success (15/12 05:05)
- Deploy Pages 3cb06fee: completed/success (15/12 04:50)
- version.json على الموقع: version=1.4.2، release=manzil-b98fc8f962

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
