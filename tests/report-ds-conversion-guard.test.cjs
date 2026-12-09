const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// الانحدار اللي حصل في #1402: لما أزرار التقارير اتحولت لـds-btn، حاجتين اتكسروا
// بصمت — قائمة «تصدير» بقت متتبنيش لأنها بتدوّر على .report-action، والمعاينة
// الحية بقت تفضل على البلاسهولدر لأنها بتدوّر على .report-preview-empty.
// التست ده بيقفل الباب على النوعين قبل أي PR جاي من التقارير.

const root = path.join(__dirname, '..');
const partials = fs.readFileSync(path.join(root, 'src/partials/main-tabs.html'), 'utf8');
const reportsJs = fs.readFileSync(path.join(root, 'js/reports.js'), 'utf8');

test('كل صف أزرار تقرير فيه زر أساسي واحد على الأقل (الشكلين)', () => {
    const rows = partials.split('<div class="report-actions').slice(1);
    assert.ok(rows.length > 0, 'مفيش صفوف أزرار تقارير في main-tabs.html');
    rows.forEach((chunk, index) => {
        const row = chunk.slice(0, chunk.indexOf('</div>'));
        const buttons = row.match(/<button/g) || [];
        if (buttons.length < 3) return;
        assert.match(row, /ds-btn--primary|report-action-primary/, `صف الأزرار رقم ${index + 1} مالوش زر أساسي`);
    });
});

test('باني قائمة «تصدير» بيعرف أزرار الديزاين سيستم', () => {
    assert.match(
        reportsJs,
        /querySelectorAll\('button\.report-action, button\.ds-btn'\)/,
        'initReportExportMenus لازم يدوّر على ds-btn كمان، وإلا القائمة مش هتتبني',
    );
    assert.match(reportsJs, /ds-btn--primary/, 'الزر الأساسي لازم يتعرف في الشكلين');
});

test('نص البلاسهولدر «جارٍ …» لازم يكون جوه .report-preview-empty', () => {
    // التقرير الحي بيسأل على .report-preview-empty عشان يعرف إن المعاينة لسه فاضية
    // ويعمل رندر. أي بلاسهولدر جديد من غير الكلاس معناه تقرير مش هيفتح.
    const placeholders = [...partials.matchAll(/<p([^>]*)>\s*(جارٍ[^<]*)<\/p>/g)];
    assert.ok(placeholders.length > 0, 'مفيش بلاسهولدرات في main-tabs.html');
    placeholders.forEach((match) => {
        assert.match(match[1], /report-preview-empty/, `بلاسهولدر «${match[2].trim()}» ناقص كلاس .report-preview-empty`);
    });
});
