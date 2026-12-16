# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 16/12 04:52 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1529 PR مدموجة على main كلها، منها 51 في آخر ٢٤ ساعة (محسوبة من آخر 92 دمج مقروءين من GitHub).
- آخر دمج: #1763 fix(receipt): تثبيت مقاس ورق الإيصال على A4 في الطباعة (16/12 04:23).
- الموقع بيقدم النسخة 1.4.2 (manzil-9a5c298759) وهي نفس آخر main.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- #1765 fix(residents): كارت الشقة بيعرض سطر الرجوع «مفتوح» زي القايمة: فحوصات شغالة: 15/19 خلصت.
- مفيش نشر شغال دلوقتي.
- فحوصات main نفسه: 24/26 خلصت.

**إيه اللي واقف وليه**
- #1672 شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال»: تعارض مع main.
- #1673 إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر: تعارض مع main.
- #1690 WIP: تجربة تصميم لقطات الحالة (مش للدمج): العنوان أو الـlabel بيقول مش للدمج.
- #1766 fix(owner): إلغاء بلاغ الدفع بيسأل بس لما فيه حاجة مكتوبة هتتضيع: فحص فاشل: Node regression tests، state-tests.
- main نفسه فيه فحص فاشل: Write INVENTORY.md.

**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)
- #1679 chore(deps): bump actions/upload-artifact from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1680 chore(deps): bump actions/setup-node from 4 to 7: الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1681 build(deps): bump actions/checkout from 4 to 7: الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1682 chore(deps): bump actions/deploy-pages from 4 to 5: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1683 chore(deps): bump actions/configure-pages from 5 to 6: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1687 chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates: الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1764 fix(owner): زرار إغلاق إعدادات المالك على اليمين زي باقي المودالات: الفحوصات 18/18 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).

## الدليل من المصدر

### PRs مفتوحة
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=open ثم /pulls/{n} و /commits/{sha}/check-runs

| PR | العنوان | الكوميت | الفحوصات (خلصت/الكل، فاشل، شغال) | حالة الدمج | الحالة |
|---|---|---|---|---|---|
| [#1672](https://github.com/manzilsystem/Manzil/pull/1672) | شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال» | b0342128 | 14/18، فاشل 4، شغال 0 | dirty | تعارض مع main |
| [#1673](https://github.com/manzilsystem/Manzil/pull/1673) | إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر | 99e04998 | 15/19، فاشل 4، شغال 0 | dirty | تعارض مع main |
| [#1679](https://github.com/manzilsystem/Manzil/pull/1679) | chore(deps): bump actions/upload-artifact from 4 to 7 | eaac5b39 | 14/14، فاشل 0، شغال 0 | clean | الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1680](https://github.com/manzilsystem/Manzil/pull/1680) | chore(deps): bump actions/setup-node from 4 to 7 | 8bb955f1 | 17/17، فاشل 0، شغال 0 | blocked | الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1681](https://github.com/manzilsystem/Manzil/pull/1681) | build(deps): bump actions/checkout from 4 to 7 | 38060fa9 | 15/15، فاشل 0، شغال 0 | clean | الفحوصات 15/15 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1682](https://github.com/manzilsystem/Manzil/pull/1682) | chore(deps): bump actions/deploy-pages from 4 to 5 | c442a79d | 13/13، فاشل 0، شغال 0 | clean | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1683](https://github.com/manzilsystem/Manzil/pull/1683) | chore(deps): bump actions/configure-pages from 5 to 6 | 6f67e5d9 | 13/13، فاشل 0، شغال 0 | clean | الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1687](https://github.com/manzilsystem/Manzil/pull/1687) | chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates | 6ef242f3 | 16/16، فاشل 0، شغال 0 | clean | الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1690](https://github.com/manzilsystem/Manzil/pull/1690) | WIP: تجربة تصميم لقطات الحالة (مش للدمج) | c2da5879 | 14/17، فاشل 3، شغال 0 | dirty | العنوان أو الـlabel بيقول مش للدمج |
| [#1764](https://github.com/manzilsystem/Manzil/pull/1764) | fix(owner): زرار إغلاق إعدادات المالك على اليمين زي باقي المودالات | 4d3d04a5 | 18/18، فاشل 0، شغال 0 | clean | الفحوصات 18/18 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1765](https://github.com/manzilsystem/Manzil/pull/1765) | fix(residents): كارت الشقة بيعرض سطر الرجوع «مفتوح» زي القايمة | 9ab00ce2 | 15/19، فاشل 0، شغال 4 | blocked | فحوصات شغالة: 15/19 خلصت |
| [#1766](https://github.com/manzilsystem/Manzil/pull/1766) | fix(owner): إلغاء بلاغ الدفع بيسأل بس لما فيه حاجة مكتوبة هتتضيع | ec15a25b | 11/19، فاشل 2، شغال 6 | blocked | فحص فاشل: Node regression tests، state-tests |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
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
| [#1744](https://github.com/manzilsystem/Manzil/pull/1744) | fix(reports): 44px hit area for the owner-reports refresh icon | 15/12 22:01 |
| [#1743](https://github.com/manzilsystem/Manzil/pull/1743) | fix(settings): readable backup status in light, 44px include toggle | 15/12 21:22 |
| [#1741](https://github.com/manzilsystem/Manzil/pull/1741) | fix(settings): receipt preview renders the real message; dark-ink logo caption | 15/12 20:43 |
| [#1740](https://github.com/manzilsystem/Manzil/pull/1740) | fix(ui): سبعة إصلاحات من فحص الخمس شاشات | 15/12 19:32 |
| [#1739](https://github.com/manzilsystem/Manzil/pull/1739) | fix(notifications): حالة تحميل وخطأ + مساحة لمس «قراءة الكل» + تباينين | 15/12 18:27 |
| [#1738](https://github.com/manzilsystem/Manzil/pull/1738) | fix(login): تباين زرار الدخول ٤٫٥:١ + رفع النص لـ١٢px + مساحة لمس لرقم الفوتر | 15/12 17:34 |
| [#1737](https://github.com/manzilsystem/Manzil/pull/1737) | fix(reports): حد لمس ٤٤px لأزرار شريط التقرير على التابلت واللابتوب | 15/12 17:34 |
| [#1736](https://github.com/manzilsystem/Manzil/pull/1736) | security(ci): فحص أسرار حقيقي — gitleaks بقواعد المشروع + المفتاح العلني literal واحد | 15/12 17:00 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: c77b719a (16/12 04:23)، فحوصات 24/26 خضر
- آخر نشر ناجح على Pages: كوميت c77b719a (16/12 04:36)
- Deploy Pages c77b719a: completed/success (16/12 04:23)
- Deploy Pages 57845b8e: completed/success (16/12 04:02)
- Deploy Pages 9f34aa7f: completed/success (16/12 03:15)
- Deploy Pages aabde302: completed/success (16/12 02:55)
- Deploy Pages 7af2cb57: completed/success (16/12 02:23)
- version.json على الموقع: version=1.4.2، release=manzil-9a5c298759

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
