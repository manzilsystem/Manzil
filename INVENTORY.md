# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 16/12 18:57 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1555 PR مدموجة على main كلها، منها 47 في آخر ٢٤ ساعة (محسوبة من آخر 94 دمج مقروءين من GitHub).
- آخر دمج: #1793 fix(auth): انتظار حزمة التطبيق بعد نجاح الدخول مش قبل التحقق (16/12 18:57).
- الموقع بيقدم النسخة 1.4.2 (manzil-fbe2799e24) من الكوميت 0cfb0cb3 وآخر main هو cc03a54d، يعني النشر لسه وراه.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- مفيش PR فحوصاتها شغالة دلوقتي.
- نشر شغال: Deploy Pages على cc03a54d (بيتنفذ من 16/12 18:57).
- فحوصات main نفسه: 1/19 خلصت.

**إيه اللي واقف وليه**
- #1672 شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال»: فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests.
- #1673 إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر: فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests.
- #1690 WIP: تجربة تصميم لقطات الحالة (مش للدمج): العنوان أو الـlabel بيقول مش للدمج.
- نشر فشل: Deploy Pages على c11bdd6a (16/12 18:31).

**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)
- #1679 chore(deps): bump actions/upload-artifact from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1680 chore(deps): bump actions/setup-node from 4 to 7: الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1681 build(deps): bump actions/checkout from 4 to 7: الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1682 chore(deps): bump actions/deploy-pages from 4 to 5: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1683 chore(deps): bump actions/configure-pages from 5 to 6: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1687 chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates: الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- نشر main (cc03a54d) لحد ما يبقى هو اللي على الموقع.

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

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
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
| [#1770](https://github.com/manzilsystem/Manzil/pull/1770) | fix(ds): شاشة التقارير على توكنز الديزاين سيستم | 16/12 08:01 |
| [#1769](https://github.com/manzilsystem/Manzil/pull/1769) | fix(ui): شهور الشاشة وردود عم عبده عربي-هندي زي باقي التطبيق | 16/12 06:46 |
| [#1768](https://github.com/manzilsystem/Manzil/pull/1768) | fix(notices): شهر إعلان الاشتراك عربي-هندي زي باقي التطبيق | 16/12 06:04 |
| [#1767](https://github.com/manzilsystem/Manzil/pull/1767) | fix(reminders): شهور التذكير باسم عربي وأرقام عربية-هندية | 16/12 05:26 |
| [#1766](https://github.com/manzilsystem/Manzil/pull/1766) | fix(owner): إلغاء بلاغ الدفع بيسأل بس لما فيه حاجة مكتوبة هتتضيع | 16/12 05:11 |
| [#1765](https://github.com/manzilsystem/Manzil/pull/1765) | fix(residents): كارت الشقة بيعرض سطر الرجوع «مفتوح» زي القايمة | 16/12 05:00 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: cc03a54d (16/12 18:57)، فحوصات 1/19 خضر
- آخر نشر ناجح على Pages: كوميت 0cfb0cb3 (16/12 18:14)
- Deploy Pages cc03a54d: in_progress (16/12 18:57)
- Deploy Pages c11bdd6a: completed/failure (16/12 18:31)
- Deploy Pages 0cfb0cb3: completed/success (16/12 18:01)
- Deploy Pages 0aa4d66f: completed/success (16/12 17:08)
- Deploy Pages 9f1ca7ca: completed/success (16/12 12:47)
- version.json على الموقع: version=1.4.2، release=manzil-fbe2799e24

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
