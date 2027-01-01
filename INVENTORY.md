# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 01/01 11:41 (توقيت القاهرة) | الريبو: manzilsystem/Manzil | النسخة العامة

## الملخص

**إيه اللي خلص**
- 1605 PR مدموجة على main كلها، منها 1 في آخر ٢٤ ساعة (عدّاد دمج: محسوب من آخر 326 دمج مقروء من GitHub).
- آخر دمج: #1948 fix(inventory): عدّاد الفحوصات يقول أساسه ويقرا كل الصفحات (01/01 11:40).
- الموقع بيقدم النسخة 1.4.2 (manzil-c22447c75d) من الكوميت af808aeb وآخر main هو e3055728، يعني النشر لسه وراه.
- الميجريشنز: 148 ملف على main، وحالة قاعدة الإنتاج مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)).

**إيه اللي شغال**
- مفيش PR فحوصاتها شغالة دلوقتي.
- نشر شغال: Deploy Pages على e3055728 (بيتنفذ من 01/01 11:40).
- فحوصات main نفسه: 13 من 18 فحص مميز لسه ما خلصش (runs: 19).

**إيه اللي واقف وليه**
- #1672 شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال»: تعارض مع main.
- #1673 إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر: تعارض مع main.
- #1690 WIP: تجربة تصميم لقطات الحالة (مش للدمج): العنوان أو الـlabel بيقول مش للدمج.

**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)
- #1679 chore(deps): bump actions/upload-artifact from 4 to 7: فحوصات مميزة: 14 ناجح + 0 مخطّي من 14 (runs: 14) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1680 chore(deps): bump actions/setup-node from 4 to 7: فحوصات مميزة: 17 ناجح + 0 مخطّي من 17 (runs: 17) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1681 build(deps): bump actions/checkout from 4 to 7: فحوصات مميزة: 15 ناجح + 0 مخطّي من 15 (runs: 15) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1682 chore(deps): bump actions/deploy-pages from 4 to 5: فحوصات مميزة: 13 ناجح + 0 مخطّي من 13 (runs: 13) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1683 chore(deps): bump actions/configure-pages from 5 to 6: فحوصات مميزة: 13 ناجح + 0 مخطّي من 13 (runs: 13) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1687 chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates: فحوصات مميزة: 17 ناجح + 0 مخطّي من 17 (runs: 17) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- نشر main (e3055728) لحد ما يبقى هو اللي على الموقع.

## الدليل من المصدر

### PRs مفتوحة
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=open ثم /pulls/{n} و /commits/{sha}/check-runs

| PR | العنوان | الكوميت | الفحوصات (مميزة: ناجح + مخطّي من الكل، فاشل، شغال؛ runs) | حالة الدمج | الحالة |
|---|---|---|---|---|---|
| [#1672](https://github.com/manzilsystem/Manzil/pull/1672) | شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال» | b0342128 | 13 ناجح + 1 مخطّي من 18، فاشل 4، شغال 0 (runs: 18) | dirty | تعارض مع main |
| [#1673](https://github.com/manzilsystem/Manzil/pull/1673) | إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر | 99e04998 | 14 ناجح + 1 مخطّي من 19، فاشل 4، شغال 0 (runs: 19) | dirty | تعارض مع main |
| [#1679](https://github.com/manzilsystem/Manzil/pull/1679) | chore(deps): bump actions/upload-artifact from 4 to 7 | eaac5b39 | 14 ناجح + 0 مخطّي من 14، فاشل 0، شغال 0 (runs: 14) | clean | فحوصات مميزة: 14 ناجح + 0 مخطّي من 14 (runs: 14) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1680](https://github.com/manzilsystem/Manzil/pull/1680) | chore(deps): bump actions/setup-node from 4 to 7 | 8bb955f1 | 17 ناجح + 0 مخطّي من 17، فاشل 0، شغال 0 (runs: 17) | blocked | فحوصات مميزة: 17 ناجح + 0 مخطّي من 17 (runs: 17) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1681](https://github.com/manzilsystem/Manzil/pull/1681) | build(deps): bump actions/checkout from 4 to 7 | 38060fa9 | 15 ناجح + 0 مخطّي من 15، فاشل 0، شغال 0 (runs: 15) | blocked | فحوصات مميزة: 15 ناجح + 0 مخطّي من 15 (runs: 15) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1682](https://github.com/manzilsystem/Manzil/pull/1682) | chore(deps): bump actions/deploy-pages from 4 to 5 | c442a79d | 13 ناجح + 0 مخطّي من 13، فاشل 0، شغال 0 (runs: 13) | blocked | فحوصات مميزة: 13 ناجح + 0 مخطّي من 13 (runs: 13) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1683](https://github.com/manzilsystem/Manzil/pull/1683) | chore(deps): bump actions/configure-pages from 5 to 6 | 6f67e5d9 | 13 ناجح + 0 مخطّي من 13، فاشل 0، شغال 0 (runs: 13) | blocked | فحوصات مميزة: 13 ناجح + 0 مخطّي من 13 (runs: 13) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1687](https://github.com/manzilsystem/Manzil/pull/1687) | chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates | fe6beff4 | 17 ناجح + 0 مخطّي من 17، فاشل 0، شغال 0 (runs: 17) | clean | فحوصات مميزة: 17 ناجح + 0 مخطّي من 17 (runs: 17) (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1690](https://github.com/manzilsystem/Manzil/pull/1690) | WIP: تجربة تصميم لقطات الحالة (مش للدمج) | c2da5879 | 13 ناجح + 1 مخطّي من 17، فاشل 3، شغال 0 (runs: 17) | dirty | العنوان أو الـlabel بيقول مش للدمج |

حالة الدمج هي قيمة GitHub الحيّة (clean/dirty/blocked/unknown)؛ blocked معناها فحص مطلوب لسه ما اتأكدش، مش فحص فاشل.

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
| [#1948](https://github.com/manzilsystem/Manzil/pull/1948) | fix(inventory): عدّاد الفحوصات يقول أساسه ويقرا كل الصفحات | 01/01 11:40 |
| [#1933](https://github.com/manzilsystem/Manzil/pull/1933) | feat(reports): عمود التاريخ في تصدير تحليل المصروفات | 30/12 08:56 |
| [#1929](https://github.com/manzilsystem/Manzil/pull/1929) | feat(reports): فلاتر وبحث في تحليل المصروفات + تفاصيل أوضح | 29/12 23:50 |
| [#1928](https://github.com/manzilsystem/Manzil/pull/1928) | feat(reports): تقرير التحصيل بفلاتر وطباعة وتصدير | 29/12 23:24 |
| [#1897](https://github.com/manzilsystem/Manzil/pull/1897) | fix(inventory): refresh a stale header and count migration files on main | 25/12 11:44 |
| [#1882](https://github.com/manzilsystem/Manzil/pull/1882) | fix(guard): retry the GitHub API calls in the backup freshness guard | 23/12 11:18 |
| [#1872](https://github.com/manzilsystem/Manzil/pull/1872) | fix(inventory): retry version.json and keep the last known release | 22/12 00:59 |
| [#1856](https://github.com/manzilsystem/Manzil/pull/1856) | test(e2e): قياس باليت شاشة الدخول من الورقة المحمّلة | 19/12 18:52 |
| [#1853](https://github.com/manzilsystem/Manzil/pull/1853) | test(e2e): قياس الإيصال وقشرة PDF والتقرير والإقفال الشهري + ثيم المتصفح | 19/12 14:42 |
| [#1852](https://github.com/manzilsystem/Manzil/pull/1852) | test(e2e): قياس آخر حلقتين دلاليتين + رسم صورة الإيصال على canvas | 19/12 10:25 |
| [#1847](https://github.com/manzilsystem/Manzil/pull/1847) | test(e2e): قياس الألوان الخام من الورقة المحمّلة + ٤ حراس جداد (style + login + settings) | 18/12 22:20 |
| [#1845](https://github.com/manzilsystem/Manzil/pull/1845) | test(e2e): قياس ١٠ حراس دلالية كمان في المتصفح (٣٣ اختبار في الملف) | 18/12 19:01 |
| [#1844](https://github.com/manzilsystem/Manzil/pull/1844) | revert: شيل سطر تعليق اختبار شريط التحديث بعد التجربة | 18/12 17:37 |
| [#1843](https://github.com/manzilsystem/Manzil/pull/1843) | chore: سطر تعليق مؤقت لاختبار شريط التحديث على الإنتاج | 18/12 17:08 |
| [#1841](https://github.com/manzilsystem/Manzil/pull/1841) | fix(update): التحديث الذاتي لشاشة الدخول بس، ومش لتاب ضاعت جلسته | 18/12 15:13 |
| [#1840](https://github.com/manzilsystem/Manzil/pull/1840) | fix(auth): قفل الخمول محلي للتاب ده، والتاب المخفي مايتحسبش خمول | 18/12 15:13 |
| [#1839](https://github.com/manzilsystem/Manzil/pull/1839) | fix(auth): شيل النسخ المكرر من لوحة الهوية في شاشة الدخول | 18/12 15:13 |
| [#1837](https://github.com/manzilsystem/Manzil/pull/1837) | test(e2e): قياس ٢٣ حارس للتوكنز الدلالية في المتصفح بدل النصوص | 18/12 14:13 |
| [#1836](https://github.com/manzilsystem/Manzil/pull/1836) | test(e2e): قياس مقياس التوكنز في المتصفح بدل ٢٣ حارس نصي | 18/12 11:26 |
| [#1835](https://github.com/manzilsystem/Manzil/pull/1835) | feat(inventory): الجرد يجيب النسخ الاحتياطية وحالة الإنتاج من مصدرهم، والملف المنشور يفضل نضيف | 18/12 10:56 |
| [#1831](https://github.com/manzilsystem/Manzil/pull/1831) | test(e2e): منيو الصف وتوست تصدير التقارير وعلامات الحقول المطلوبة | 17/12 21:46 |
| [#1829](https://github.com/manzilsystem/Manzil/pull/1829) | test(e2e): قياس القواعد البصرية في المتصفح + إصلاح الفاصل «·» على الشاشات الضيقة | 17/12 21:10 |
| [#1827](https://github.com/manzilsystem/Manzil/pull/1827) | شاشة البداية: الشعار بيترسم مرة واحدة من غير وميض | 17/12 19:05 |
| [#1826](https://github.com/manzilsystem/Manzil/pull/1826) | fix(migrations): إصلاح إشعارات الدخول بيوقف تريجر حماية الإشعارات في الترانزاكشن | 17/12 17:50 |
| [#1825](https://github.com/manzilsystem/Manzil/pull/1825) | fix(notifications): إشعار «دخول من جهاز جديد» بيودّي على قسم «الأجهزة» | 17/12 17:36 |

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: e3055728 (01/01 11:40)، فحوصات مميزة: 4 ناجح + 1 مخطّي من 18 (runs: 19)
- آخر نشر ناجح على Pages: كوميت af808aeb (30/12 09:13)
- Deploy Pages e3055728: in_progress (01/01 11:40)
- Deploy Pages af808aeb: completed/success (30/12 08:56)
- Deploy Pages 0c439d92: completed/success (29/12 23:50)
- Deploy Pages 1e34c063: completed/success (29/12 23:24)
- Deploy Pages aa7a9b55: completed/success (25/12 11:44)
- version.json على الموقع: version=1.4.2، release=manzil-c22447c75d

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- ملفات الهجرة على main: 148
- المطبّق على الإنتاج: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))

### النسخ الاحتياطية
المصدر: GET /repos/manzilsystem/manzil_backups/releases (ريبو خاص، بيتقرا بتوكن النسخة الخاصة)

- النسخ الاحتياطية: مش متاح (الريبو manzilsystem/manzil_backups خاص ومفيش توكن مقروء عليه في النسخة العامة)
