# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 15/12 13:45 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1490 PR مدموجة على main كلها، منها 37 في آخر ٢٤ ساعة (محسوبة من آخر 90 دمج مقروءين من GitHub).
- آخر دمج: #1718 الدفعة ٩: أساس الحساب في انحراف المصروفات (15/12 13:45).
- الموقع بيقدم النسخة 1.4.2 (manzil-5b91d18df5) من الكوميت a62fd0b3 وآخر main هو 10729bf3، يعني النشر لسه وراه.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- #1720 fix(settings): قيمة خانات النسخ الاحتياطي ما تخرجش بره الخانة على ٣٩٠: فحوصات شغالة: 3/17 خلصت.
- #1721 الدفعة ١٠: أساس الحساب في كشوف حسابات الملاك: فحوصات شغالة: 1/18 خلصت.
- نشر شغال: Deploy Pages على 10729bf3 (بيتنفذ من 15/12 13:45).
- نشر شغال: Deploy Pages على 1d27e010 (بيتنفذ من 15/12 13:29).
- فحوصات main نفسه: 2/17 خلصت.

**إيه اللي واقف وليه**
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
- #1717 تغطية snapshot: PDF تقرير المتأخرات: الفحوصات 11/11 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- نشر main (10729bf3) لحد ما يبقى هو اللي على الموقع.

## الدليل من المصدر

### PRs مفتوحة
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=open ثم /pulls/{n} و /commits/{sha}/check-runs

| PR | العنوان | الكوميت | الفحوصات (خلصت/الكل، فاشل، شغال) | حالة الدمج | الحالة |
|---|---|---|---|---|---|
| [#1672](https://github.com/manzilsystem/Manzil/pull/1672) | شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال» | b0342128 | 14/18، فاشل 4، شغال 0 | unknown | فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests |
| [#1673](https://github.com/manzilsystem/Manzil/pull/1673) | إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر | 99e04998 | 15/19، فاشل 4، شغال 0 | unknown | فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests |
| [#1679](https://github.com/manzilsystem/Manzil/pull/1679) | chore(deps): bump actions/upload-artifact from 4 to 7 | eaac5b39 | 14/14، فاشل 0، شغال 0 | unknown | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1680](https://github.com/manzilsystem/Manzil/pull/1680) | chore(deps): bump actions/setup-node from 4 to 7 | 8bb955f1 | 17/17، فاشل 0، شغال 0 | unknown | الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1681](https://github.com/manzilsystem/Manzil/pull/1681) | chore(deps): bump actions/checkout from 4 to 7 | bb969dbf | 14/14، فاشل 0، شغال 0 | unknown | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1682](https://github.com/manzilsystem/Manzil/pull/1682) | chore(deps): bump actions/deploy-pages from 4 to 5 | c442a79d | 13/13، فاشل 0، شغال 0 | unknown | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1683](https://github.com/manzilsystem/Manzil/pull/1683) | chore(deps): bump actions/configure-pages from 5 to 6 | 6f67e5d9 | 13/13، فاشل 0، شغال 0 | unknown | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1687](https://github.com/manzilsystem/Manzil/pull/1687) | chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates | 6ef242f3 | 16/16، فاشل 0، شغال 0 | unknown | الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1690](https://github.com/manzilsystem/Manzil/pull/1690) | WIP: تجربة تصميم لقطات الحالة (مش للدمج) | c2da5879 | 14/17، فاشل 3، شغال 0 | unknown | العنوان أو الـlabel بيقول مش للدمج |
| [#1717](https://github.com/manzilsystem/Manzil/pull/1717) | تغطية snapshot: PDF تقرير المتأخرات | a9c2df73 | 11/11، فاشل 0، شغال 0 | unknown | الفحوصات 11/11 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1720](https://github.com/manzilsystem/Manzil/pull/1720) | fix(settings): قيمة خانات النسخ الاحتياطي ما تخرجش بره الخانة على ٣٩٠ | b839f1ab | 3/17، فاشل 0، شغال 14 | unknown | فحوصات شغالة: 3/17 خلصت |
| [#1721](https://github.com/manzilsystem/Manzil/pull/1721) | الدفعة ١٠: أساس الحساب في كشوف حسابات الملاك | b9e13180 | 1/18، فاشل 0، شغال 17 | blocked | فحوصات شغالة: 1/18 خلصت |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
| [#1718](https://github.com/manzilsystem/Manzil/pull/1718) | الدفعة ٩: أساس الحساب في انحراف المصروفات | 15/12 13:45 |
| [#1715](https://github.com/manzilsystem/Manzil/pull/1715) | الدفعة ٨: أساس الحساب في الملخص السنوي | 15/12 13:29 |
| [#1714](https://github.com/manzilsystem/Manzil/pull/1714) | fix(dashboard): إصلاح فواصل — «·» ما يقفش آخر سطر | 15/12 13:20 |
| [#1713](https://github.com/manzilsystem/Manzil/pull/1713) | أساس الحساب — الدفعة ٧: تقرير أداء الشقق | 15/12 13:13 |
| [#1712](https://github.com/manzilsystem/Manzil/pull/1712) | fix(dashboard): مسافة غير فاصلة في سطور كروت الرئيسية | 15/12 13:01 |
| [#1711](https://github.com/manzilsystem/Manzil/pull/1711) | fix(dashboard): الرقم ما ينفصلش عن الوحدة والمعدود في سطور «أسئلة المدير» | 15/12 12:42 |
| [#1709](https://github.com/manzilsystem/Manzil/pull/1709) | feat(ds): تأكيد الحركات المالية بالأرقام، والافتراضي إلغاء | 15/12 12:06 |
| [#1710](https://github.com/manzilsystem/Manzil/pull/1710) | feat(owner-reports): قرارات البلاغات المستنية رقم تظهر للمدير | 15/12 11:55 |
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

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: 10729bf3 (15/12 13:45)، فحوصات 2/17 خضر
- آخر نشر ناجح على Pages: كوميت a62fd0b3 (15/12 13:37)
- Deploy Pages 10729bf3: pending (15/12 13:45)
- Deploy Pages 1d27e010: in_progress (15/12 13:29)
- Deploy Pages a62fd0b3: completed/success (15/12 13:20)
- Deploy Pages f57315e6: completed/success (15/12 13:13)
- Deploy Pages 4a490e8d: completed/success (15/12 13:01)
- version.json على الموقع: version=1.4.2، release=manzil-5b91d18df5

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
