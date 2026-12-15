# جرد منزل (بيتولد أوتوماتيك)

الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.

آخر توليد: 15/12 15:55 (توقيت القاهرة) | الريبو: manzilsystem/Manzil

## الملخص

**إيه اللي خلص**
- 1501 PR مدموجة على main كلها، منها 43 في آخر ٢٤ ساعة (محسوبة من آخر 93 دمج مقروءين من GitHub).
- آخر دمج: #1731 تغطية كل تقارير PDF + أرقام تقرير المتأخرات لاتيني (15/12 15:52).
- الموقع بيقدم النسخة 1.4.2 (manzil-203b36d81b) من الكوميت 0b70c836 وآخر main هو 798802dc، يعني النشر لسه وراه.
- الميجريشنز مش متاح: حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)

**إيه اللي شغال**
- #1733 كشوف الملاك: PDF بأرقام لاتينية زي باقي الورق: فحوصات شغالة: 12/18 خلصت.
- #1734 feat(ds): مكوّن خطأ مشترك — سطر واحد هادي + «حاول تاني» + تفاصيل مطوية: فحوصات شغالة: 12/18 خلصت.
- #1735 fix(reports): الربح التشغيلي وسجل العمليات — أرقام لاتينية في الورق + spec تغطية الـPDF: فحوصات شغالة: 6/18 خلصت.
- نشر شغال: Deploy Pages على 798802dc (في الطابور من 15/12 15:52).
- فحوصات main نفسه: 2/19 خلصت.

**إيه اللي واقف وليه**
- #1672 شاشة البلاغات: قايمة «رسائل قرار مستنية إرسال»: فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests.
- #1673 إشعار «بلاغ مستني قرارك» يقول الشقة والمبلغ والشهر: فحص فاشل: Chromium smoke and settings flows (6)، Chromium smoke and settings flows (3)، state-tests، Node regression tests.
- #1690 WIP: تجربة تصميم لقطات الحالة (مش للدمج): العنوان أو الـlabel بيقول مش للدمج.
- main نفسه فيه فحص فاشل: Write INVENTORY.md، Write INVENTORY.md.

**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)
- #1679 chore(deps): bump actions/upload-artifact from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1680 chore(deps): bump actions/setup-node from 4 to 7: الفحوصات 17/17 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1681 chore(deps): bump actions/checkout from 4 to 7: الفحوصات 14/14 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1682 chore(deps): bump actions/deploy-pages from 4 to 5: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1683 chore(deps): bump actions/configure-pages from 5 to 6: الفحوصات 13/13 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1687 chore(deps-dev): bump the minor-and-patch group across 1 directory with 4 updates: الفحوصات 16/16 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1717 تغطية snapshot: PDF تقرير المتأخرات: الفحوصات 11/11 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1725 كشوف الملاك: سطر «دفعة مقدمة (زيادة غير مخصصة)» بالأرقام: الفحوصات 18/18 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- #1726 كشوف الملاك: توزيع الدفعة الزايدة على أقدم الشهور (FIFO): الفحوصات 18/18 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح).
- نشر main (798802dc) لحد ما يبقى هو اللي على الموقع.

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
| [#1717](https://github.com/manzilsystem/Manzil/pull/1717) | تغطية snapshot: PDF تقرير المتأخرات | e48d15de | 11/11، فاشل 0، شغال 0 | unknown | الفحوصات 11/11 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1725](https://github.com/manzilsystem/Manzil/pull/1725) | كشوف الملاك: سطر «دفعة مقدمة (زيادة غير مخصصة)» بالأرقام | 1f1a29c3 | 18/18، فاشل 0، شغال 0 | unknown | الفحوصات 18/18 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1726](https://github.com/manzilsystem/Manzil/pull/1726) | كشوف الملاك: توزيع الدفعة الزايدة على أقدم الشهور (FIFO) | c6f69775 | 18/18، فاشل 0، شغال 0 | unknown | الفحوصات 18/18 خضر (مؤكد من GitHub؛ مش معناه إن الدمج مسموح) |
| [#1733](https://github.com/manzilsystem/Manzil/pull/1733) | كشوف الملاك: PDF بأرقام لاتينية زي باقي الورق | 72747d45 | 12/18، فاشل 0، شغال 6 | blocked | فحوصات شغالة: 12/18 خلصت |
| [#1734](https://github.com/manzilsystem/Manzil/pull/1734) | feat(ds): مكوّن خطأ مشترك — سطر واحد هادي + «حاول تاني» + تفاصيل مطوية | bd382c18 | 12/18، فاشل 0، شغال 6 | unknown | فحوصات شغالة: 12/18 خلصت |
| [#1735](https://github.com/manzilsystem/Manzil/pull/1735) | fix(reports): الربح التشغيلي وسجل العمليات — أرقام لاتينية في الورق + spec تغطية الـPDF | 0b6a8d97 | 6/18، فاشل 0، شغال 12 | unknown | فحوصات شغالة: 6/18 خلصت |

### آخر الدمجات
المصدر: GET /repos/manzilsystem/Manzil/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged

| PR | العنوان | وقت الدمج |
|---|---|---|
| [#1731](https://github.com/manzilsystem/Manzil/pull/1731) | تغطية كل تقارير PDF + أرقام تقرير المتأخرات لاتيني | 15/12 15:52 |
| [#1732](https://github.com/manzilsystem/Manzil/pull/1732) | fix(reports): توازن خانات الخلاصة مع بقاء القيمة على نفس السطر | 15/12 15:47 |
| [#1724](https://github.com/manzilsystem/Manzil/pull/1724) | انحراف المصروفات: الحالة كلمة واحدة والنسبة في عمودها | 15/12 15:35 |
| [#1730](https://github.com/manzilsystem/Manzil/pull/1730) | الدفعة ١٤: أرقام لاتينية في كل الـPDF والشاشة عربي-هندي | 15/12 15:19 |
| [#1728](https://github.com/manzilsystem/Manzil/pull/1728) | fix(backup): شيل ساعات الجدولة الثابتة من نص النسخ الاحتياطي | 15/12 15:08 |
| [#1729](https://github.com/manzilsystem/Manzil/pull/1729) | fix(reports): قيمة الخلاصة على نفس السطر في الخانات التلاتة | 15/12 15:01 |
| [#1727](https://github.com/manzilsystem/Manzil/pull/1727) | الدفعة ١٢: أساس الحساب في تقرير الوحدة + نص «كشف حساب واحد» | 15/12 14:52 |
| [#1723](https://github.com/manzilsystem/Manzil/pull/1723) | حارس حسابي: علاقات انحراف المصروفات ومجاميع كشوف الملاك | 15/12 14:29 |
| [#1722](https://github.com/manzilsystem/Manzil/pull/1722) | الدفعة ١١: أساس الحساب في كشف حساب مالك (شاشة وPDF) | 15/12 14:26 |
| [#1721](https://github.com/manzilsystem/Manzil/pull/1721) | الدفعة ١٠: أساس الحساب في كشوف حسابات الملاك | 15/12 14:08 |
| [#1720](https://github.com/manzilsystem/Manzil/pull/1720) | fix(settings): قيمة خانات النسخ الاحتياطي ما تخرجش بره الخانة على ٣٩٠ | 15/12 14:05 |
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

### main والنشر
المصدر: GET /repos/manzilsystem/Manzil/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و https://manzilsystem.github.io/Manzil/version.json

- main: 798802dc (15/12 15:52)، فحوصات 2/19 خضر
- آخر نشر ناجح على Pages: كوميت 0b70c836 (15/12 15:52)
- Deploy Pages 798802dc: queued (15/12 15:52)
- Deploy Pages 5a99ebc1: completed/cancelled (15/12 15:47)
- Deploy Pages 0b70c836: completed/success (15/12 15:35)
- Deploy Pages 3461d9f5: completed/success (15/12 15:19)
- Deploy Pages 2c5f334a: completed/success (15/12 15:08)
- version.json على الموقع: version=1.4.2، release=manzil-203b36d81b

### ميجريشنز الإنتاج
قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.

- الميجريشنز: مش متاح (حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام))
