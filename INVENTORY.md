# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 16/12 02:16 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1524 PR مدموجة على main كلها، منها 50 في آخر ٢٤ ساعة (محسوبة من آخر 91 دمج مقروءين من GitHub).
- آخر دمج: #1757 fix(residents): إرجاع شقة معلّقة في نفس شهر التعليق + رسالة الحفظ بتقول السبب (16/12 02:14).
- الموقع بيقدم النسخة 1.4.2 (manzil-0622e27704) من الكوميت cb907442 وآخر main هو 8c3b1988، يعني النشر لسه وراه.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- #1758 fix(reports): close the KPI grid so the last row has no empty slot: فحوصات شغالة: 13/19 خلصت.
- #1759 fix(reports): centre KPI values on phones and tablets when they fit: فحوصات شغالة: 11/19 خلصت.
- نشر شغال: Deploy Pages على 8c3b1988 (في الطابور من 16/12 02:14).
- فحوصات main نفسه: 5/21 خلصت.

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
- نشر main (8c3b1988) لحد ما يبقى هو اللي على الموقع.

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
| [#1758](https://github.com/manzilsystem/Manzil/pull/1758) | fix(reports): close the KPI grid so the last row has no empty slot | ba679c5e | 13/19، فاشل 0، شغال 6 | unknown | فحوصات شغالة: 13/19 خلصت |
| [#1759](https://github.com/manzilsystem/Manzil/pull/1759) | fix(reports): centre KPI values on phones and tablets when they fit | fd02c1e7 | 11/19، فاشل 0، شغال 8 | unknown | فحوصات شغالة: 11/19 خلصت |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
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
| [#1744](https://github.com/manzilsystem/Manzil/pull/1744) | fix(reports): 44px hit area for the owner-reports refresh icon | 15/12 22:01 |
| [#1743](https://github.com/manzilsystem/Manzil/pull/1743) | fix(settings): readable backup status in light, 44px include toggle | 15/12 21:22 |
| [#1741](https://github.com/manzilsystem/Manzil/pull/1741) | fix(settings): receipt preview renders the real message; dark-ink logo caption | 15/12 20:43 |
| [#1740](https://github.com/manzilsystem/Manzil/pull/1740) | fix(ui): سبعة إصلاحات من فحص الخمس شاشات | 15/12 19:32 |
| [#1739](https://github.com/manzilsystem/Manzil/pull/1739) | fix(notifications): حالة تحميل وخطأ + مساحة لمس «قراءة الكل» + تباينين | 15/12 18:27 |
| [#1738](https://github.com/manzilsystem/Manzil/pull/1738) | fix(login): تباين زرار الدخول ٤٫٥:١ + رفع النص لـ١٢px + مساحة لمس لرقم الفوتر | 15/12 17:34 |
| [#1737](https://github.com/manzilsystem/Manzil/pull/1737) | fix(reports): حد لمس ٤٤px لأزرار شريط التقرير على التابلت واللابتوب | 15/12 17:34 |
| [#1736](https://github.com/manzilsystem/Manzil/pull/1736) | security(ci): فحص أسرار حقيقي — gitleaks بقواعد المشروع + المفتاح العلني literal واحد | 15/12 17:00 |
| [#1735](https://github.com/manzilsystem/Manzil/pull/1735) | fix(reports): الربح التشغيلي وسجل العمليات — أرقام لاتينية في الورق + spec تغطية الـPDF | 15/12 16:09 |
| [#1733](https://github.com/manzilsystem/Manzil/pull/1733) | كشوف الملاك: PDF بأرقام لاتينية زي باقي الورق | 15/12 16:07 |
| [#1734](https://github.com/manzilsystem/Manzil/pull/1734) | feat(ds): مكوّن خطأ مشترك — سطر واحد هادي + «حاول تاني» + تفاصيل مطوية | 15/12 16:01 |
| [#1731](https://github.com/manzilsystem/Manzil/pull/1731) | تغطية كل تقارير PDF + أرقام تقرير المتأخرات لاتيني | 15/12 15:52 |
| [#1732](https://github.com/manzilsystem/Manzil/pull/1732) | fix(reports): توازن خانات الخلاصة مع بقاء القيمة على نفس السطر | 15/12 15:47 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: 8c3b1988 (16/12 02:14)، فحوصات 5/21 خضر
- آخر نشر ناجح على Pages: كوميت cb907442 (16/12 01:54)
- Deploy Pages 8c3b1988: queued (16/12 02:14)
- Deploy Pages cb907442: completed/success (16/12 01:38)
- Deploy Pages cd5c1185: completed/cancelled (16/12 01:33)
- Deploy Pages c99b31d0: completed/success (16/12 01:33)
- Deploy Pages 5d68ea58: completed/success (16/12 00:51)
- version.json على الموقع: version=1.4.2، release=manzil-0622e27704

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
