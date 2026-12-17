# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 17/12 03:48 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1561 PR مدموجة على main كلها، منها 34 في آخر ٢٤ ساعة (محسوبة من آخر 94 دمج مقروءين من GitHub).
- آخر دمج: #1801 perf(pdf): تسخين حزمة تصدير PDF وخطوطه في وقت خامل (17/12 03:48).
- الموقع بيقدم النسخة 1.4.2 (manzil-62ee875522) من الكوميت 425c1151 وآخر main هو 8edccb7b، يعني النشر لسه وراه.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- #1802 perf(receipts,pin): إيصال أخف ورمز مالك أسرع: فحوصات شغالة: 11/20 خلصت.
- نشر شغال: Deploy Pages على 8edccb7b (في الطابور من 17/12 03:48).
- فحوصات main نفسه: 2/19 خلصت.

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
- نشر main (8edccb7b) لحد ما يبقى هو اللي على الموقع.

## الدليل من المصدر

### PRs مفتوحة
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=open ثم /pulls/{n} و /commits/{sha}/check-runs

| PR | العنوان | الكوميت | الفحوصات (خلصت/الكل، فاشل، شغال) | حالة الدمج | الحالة |
|---|---|---|---|---|---|
| [#1672](https://github.com/manzilsystem/Manzil/pull/1672) | شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال» | b0342128 | 14/18، فاشل 4، شغال 0 | unknown | فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests |
| [#1673](https://github.com/manzilsystem/Manzil/pull/1673) | إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر | 99e04998 | 15/19، فاشل 4، شغال 0 | unknown | فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests |
| [#1679](https://github.com/manzilsystem/Manzil/pull/1679) | chore(deps): bump actions/upload-artifact from 4 to 7 | eaac5b39 | 14/14، فاشل 0، شغال 0 | unknown | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1680](https://github.com/manzilsystem/Manzil/pull/1680) | chore(deps): bump actions/setup-node from 4 to 7 | 8bb955f1 | 17/17، فاشل 0، شغال 0 | unknown | الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1681](https://github.com/manzilsystem/Manzil/pull/1681) | build(deps): bump actions/checkout from 4 to 7 | 38060fa9 | 15/15، فاشل 0، شغال 0 | unknown | الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1682](https://github.com/manzilsystem/Manzil/pull/1682) | chore(deps): bump actions/deploy-pages from 4 to 5 | c442a79d | 13/13، فاشل 0، شغال 0 | unknown | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1683](https://github.com/manzilsystem/Manzil/pull/1683) | chore(deps): bump actions/configure-pages from 5 to 6 | 6f67e5d9 | 13/13، فاشل 0، شغال 0 | unknown | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1687](https://github.com/manzilsystem/Manzil/pull/1687) | chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates | 6ef242f3 | 16/16، فاشل 0، شغال 0 | unknown | الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1690](https://github.com/manzilsystem/Manzil/pull/1690) | WIP: تجربة تصميم لقطات الحالة (مش للدمج) | c2da5879 | 14/17، فاشل 3، شغال 0 | unknown | العنوان أو الـlabel بيقول مش للدمج |
| [#1802](https://github.com/manzilsystem/Manzil/pull/1802) | perf(receipts,pin): إيصال أخف ورمز مالك أسرع | 76847987 | 11/20، فاشل 0، شغال 9 | unknown | فحوصات شغالة: 11/20 خلصت |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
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
| [#1783](https://github.com/manzilsystem/Manzil/pull/1783) | fix(ds): مصروفات + كابشن الكارت الإحصائي على سلّم الديزاين سيستم | 16/12 11:02 |
| [#1782](https://github.com/manzilsystem/Manzil/pull/1782) | review_needed: أقدم بلاغ بالتفصيل + عدّاد قرارات الملاك المستنية على تاب التقارير | 16/12 11:00 |
| [#1781](https://github.com/manzilsystem/Manzil/pull/1781) | fix(ds): تحصيلات — أنصاف الأقطار والخط على سلّم الديزاين سيستم | 16/12 10:39 |
| [#1780](https://github.com/manzilsystem/Manzil/pull/1780) | fix(ds): نصف قطر لوحة الإشعارات على الديزاين سيستم | 16/12 10:22 |
| [#1779](https://github.com/manzilsystem/Manzil/pull/1779) | fix(ds): مسافات وأنصاف أقطار الرئيسية على سلّم الديزاين سيستم | 16/12 09:38 |
| [#1778](https://github.com/manzilsystem/Manzil/pull/1778) | fix(ds): مودال عم عبده ياخد ثيم البوابة الليلي | 16/12 09:04 |
| [#1777](https://github.com/manzilsystem/Manzil/pull/1777) | fix(ds): زر Excel وخانات الخزنة على مكونات الديزاين سيستم | 16/12 09:03 |
| [#1775](https://github.com/manzilsystem/Manzil/pull/1775) | fix(ds): مسافات وأحجام خط الشقق على سلّم الديزاين سيستم | 16/12 08:57 |
| [#1776](https://github.com/manzilsystem/Manzil/pull/1776) | fix(digits): شهور الشاشة في التقارير ورسايل بلاغات الدفع عربي-هندي | 16/12 08:53 |
| [#1772](https://github.com/manzilsystem/Manzil/pull/1772) | fix(portal): أرقام الشهر عربي-هندي في كارت البلاغ ونودال البلاغ | 16/12 08:19 |
| [#1771](https://github.com/manzilsystem/Manzil/pull/1771) | fix(push): أرقام الإشعار عربي-هندي وقت الإرسال | 16/12 08:09 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: 8edccb7b (17/12 03:48)، فحوصات 2/19 خضر
- آخر نشر ناجح على Pages: كوميت 425c1151 (17/12 02:40)
- Deploy Pages 8edccb7b: queued (17/12 03:48)
- Deploy Pages 425c1151: completed/success (17/12 02:24)
- Deploy Pages b3d8c505: completed/success (17/12 00:34)
- Deploy Pages 1e9f05c2: completed/success (16/12 23:03)
- Deploy Pages 40116f7e: completed/success (16/12 20:59)
- version.json على الموقع: version=1.4.2، release=manzil-62ee875522

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
