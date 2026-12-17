# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 17/12 13:41 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1565 PR مدموجة على main كلها، منها 14 في آخر ٢٤ ساعة (محسوبة من آخر 330 دمج مقروءين من GitHub).
- آخر دمج: #1807 fix(inventory): اقرأ كذا صفحة من الـPRs المقفولة قبل ما تختار الدمجات (17/12 11:27).
- الموقع بيقدم النسخة 1.4.2 (manzil-705eec502a) وهي نفس آخر main.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- #1810 fix(suspend): تحذير التعليق يعدّ كل السجلات المالية مش الدفعات بس: فحوصات شغالة: 16/19 خلصت.
- #1811 fix(assistant): الرفض ما يثبتش الشهر المتذكّر للمالك: فحوصات شغالة: 10/19 خلصت.
- #1812 fix(assistant): شهر مفيش عليه مستحق مايتقالش عليه «مسدد»: فحوصات شغالة: 5/19 خلصت.
- مفيش نشر شغال دلوقتي.
- فحوصات main نفسه: 37/38 خلصت.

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
- #1809 perf(auth): preload شعار الدخول بدل ما الـparser يوصله متأخر: الفحوصات 18/18 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).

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
| [#1682](https://github.com/manzilsystem/Manzil/pull/1682) | chore(deps): bump actions/deploy-pages from 4 to 5 | c442a79d | 13/13، فاشل 0، شغال 0 | clean | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1683](https://github.com/manzilsystem/Manzil/pull/1683) | chore(deps): bump actions/configure-pages from 5 to 6 | 6f67e5d9 | 13/13، فاشل 0، شغال 0 | clean | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1687](https://github.com/manzilsystem/Manzil/pull/1687) | chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates | 6ef242f3 | 16/16، فاشل 0، شغال 0 | clean | الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1690](https://github.com/manzilsystem/Manzil/pull/1690) | WIP: تجربة تصميم لقطات الحالة (مش للدمج) | c2da5879 | 14/17، فاشل 3، شغال 0 | dirty | العنوان أو الـlabel بيقول مش للدمج |
| [#1809](https://github.com/manzilsystem/Manzil/pull/1809) | perf(auth): preload شعار الدخول بدل ما الـparser يوصله متأخر | 80895fd7 | 18/18، فاشل 0، شغال 0 | clean | الفحوصات 18/18 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1810](https://github.com/manzilsystem/Manzil/pull/1810) | fix(suspend): تحذير التعليق يعدّ كل السجلات المالية مش الدفعات بس | 7dc83716 | 16/19، فاشل 0، شغال 3 | blocked | فحوصات شغالة: 16/19 خلصت |
| [#1811](https://github.com/manzilsystem/Manzil/pull/1811) | fix(assistant): الرفض ما يثبتش الشهر المتذكّر للمالك | 809c2450 | 10/19، فاشل 0، شغال 9 | blocked | فحوصات شغالة: 10/19 خلصت |
| [#1812](https://github.com/manzilsystem/Manzil/pull/1812) | fix(assistant): شهر مفيش عليه مستحق مايتقالش عليه «مسدد» | ab709e7a | 5/19، فاشل 0، شغال 14 | blocked | فحوصات شغالة: 5/19 خلصت |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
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
| [#1783](https://github.com/manzilsystem/Manzil/pull/1783) | fix(ds): مصروفات + كابشن الكارت الإحصائي على سلّم الديزاين سيستم | 16/12 11:02 |
| [#1782](https://github.com/manzilsystem/Manzil/pull/1782) | review_needed: أقدم بلاغ بالتفصيل + عدّاد قرارات الملاك المستنية على تاب التقارير | 16/12 11:00 |
| [#1781](https://github.com/manzilsystem/Manzil/pull/1781) | fix(ds): تحصيلات — أنصاف الأقطار والخط على سلّم الديزاين سيستم | 16/12 10:39 |
| [#1780](https://github.com/manzilsystem/Manzil/pull/1780) | fix(ds): نصف قطر لوحة الإشعارات على الديزاين سيستم | 16/12 10:22 |
| [#1779](https://github.com/manzilsystem/Manzil/pull/1779) | fix(ds): مسافات وأنصاف أقطار الرئيسية على سلّم الديزاين سيستم | 16/12 09:38 |
| [#1778](https://github.com/manzilsystem/Manzil/pull/1778) | fix(ds): مودال عم عبده ياخد ثيم البوابة الليلي | 16/12 09:04 |
| [#1777](https://github.com/manzilsystem/Manzil/pull/1777) | fix(ds): زر Excel وخانات الخزنة على مكونات الديزاين سيستم | 16/12 09:03 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: d56484b7 (17/12 11:27)، فحوصات 37/38 خضر
- آخر نشر ناجح على Pages: كوميت d56484b7 (17/12 11:43)
- Deploy Pages d56484b7: completed/success (17/12 11:27)
- Deploy Pages 834df54a: completed/success (17/12 09:39)
- Deploy Pages 9d0e4ac6: completed/success (17/12 08:56)
- Deploy Pages 6867b5c8: completed/success (17/12 04:06)
- Deploy Pages 8edccb7b: completed/success (17/12 03:48)
- version.json على الموقع: version=1.4.2، release=manzil-705eec502a

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
