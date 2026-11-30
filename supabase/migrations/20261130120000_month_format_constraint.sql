-- Item 71 — قيد صيغة الشهر في قاعدة البيانات.
-- الصيغة الوحيدة التي يكتبها التطبيق: اسم الشهر العربي + مسافة + السنة الميلادية،
-- مثال: 'نوفمبر 2026' (js/state.js monthsNames + getCurrentMonth / monthKeyToLabel).
-- كل الصفوف الحالية في الإنتاج والتجربة بهذه الصيغة، فلا حاجة إلى تعبئة (backfill).

alter table public.income
    add constraint income_month_format_check
    check (month ~ '^(يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر) (19|20)[0-9]{2}$');

alter table public.expenses
    add constraint expenses_month_format_check
    check (month ~ '^(يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر) (19|20)[0-9]{2}$');
