const assert = require('node:assert/strict');
function __readReportsBundle() {
    const fsMod = require('fs');
    const pathMod = require('path');
    return ['js/reports/core/shared.js', 'js/reports.js']
        .map(file => fsMod.readFileSync(pathMod.join(__dirname, '..', file), 'utf8'))
        .join('\n');
}
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

// النصوص الثابتة على الشاشة بأرقام عربية-هندية. الأرقام اللاتينية مسموحة في الملفات المصدَّرة
// (CSV/Excel/PDF) وفي الأكواد والمعرّفات، فالتست بيقفل على الجُمل دي بس: بعد شيل التعليقات،
// أي رقم لاتيني جوّه جملة عربية زي «آخر 6 أشهر» أو «أقدم 12 شهرًا» يفشل.
const ROOT = path.resolve(__dirname, '..');

function stripComments(source) {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        // مفاتيح البيانات زي buckets['4 أشهر فأكثر'] مش نص على الشاشة، فبتتشال قبل الفحص.
        .replace(/\[\s*['"][^'"]*['"]\s*\]/g, '[]')
        .split('\n')
        .map(line => line.replace(/(^|[^:])\/\/.*$/, '$1'))
        .join('\n');
}

function collectFiles(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) collectFiles(full, out);
        else if (entry.name.endsWith('.js')) out.push(full);
    }
    return out;
}

// الجُمل اللي المستخدم بيقراها: كل نمط لازم يطلع بأرقام عربية-هندية.
// ورقة الـPDF والطباعة لاتينية بقرار صاحب المشروع (ملف تصدير = أرقام لاتينية)، فالسطر اللي
// بيبني ليبل الـPDF في reports.js مسموح له بالرقم اللاتيني. الشاشة (render.js) عربية-هندية.
const PDF_LATIN_LABEL = /شقق متأخرة 4 أشهر أو أكتر/;

const FORBIDDEN = [
    // شرائح التأخير ('2–3 أشهر'، '4 أشهر فأكثر') مفاتيح بيانات بتتصدّر في Excel، مش نص ثابت،
    // فمش داخلة الفحص: تصدير الملفات بأرقام لاتينية بقرار صاحب المشروع.
    { name: 'آخر <رقم> أشهر', pattern: /آخر\s+[0-9]+\s*(?:أشهر|شهور)/ },
    { name: 'أقدم <رقم> شهرًا', pattern: /أقدم\s+[0-9]+\s*شهر/ },
    { name: '<رقم>+ أشهر', pattern: /[0-9]+\+\s*أشهر/ },
    { name: 'متأخرة <رقم> أشهر', pattern: /متأخرة\s+[0-9]+\s*أشهر/ },
    { name: 'الشهور الـ<رقم> التالية', pattern: /الشهور\s+الـ[0-9]+/ },
    { name: 'أكثر من <رقم> شهرًا مقدمًا', pattern: /أكثر\s+من\s+[0-9]+\s*شهرًا/ }
];

test('fixed on-screen texts carry Arabic-Indic digits, never Latin ones', () => {
    const files = [...collectFiles(path.join(ROOT, 'js')), ...collectFiles(path.join(ROOT, 'src'))];
    const offences = [];
    for (const file of files) {
        const source = stripComments(fs.readFileSync(file, 'utf8'));
        source.split('\n').forEach((line, index) => {
            if (PDF_LATIN_LABEL.test(line)) return;
            for (const rule of FORBIDDEN) {
                if (rule.pattern.test(line)) offences.push(`${path.relative(ROOT, file)}:${index + 1} — ${rule.name}: ${line.trim().slice(0, 120)}`);
            }
        });
    }
    assert.deepEqual(offences, [], 'نصوص ثابتة بأرقام لاتينية:\n' + offences.join('\n'));
});

test('the dashboard period label and the arrears buckets read in Arabic digits', () => {
    const source = stripComments(fs.readFileSync(path.join(ROOT, 'js', 'render.js'), 'utf8'));
    assert.ok(source.includes('عرض آخر ٦ أشهر'), 'لوحة التحكم بتقول «آخر ٦ أشهر»');
    assert.ok(source.includes('شقق متأخرة ٤ أشهر أو أكتر'), 'شرائح التأخير بأرقام عربية');
    const reports = stripComments(__readReportsBundle());
    assert.ok(reports.includes("two_three: '٢–٣ أشهر'"), 'فلتر حالة التأخير بأرقام عربية');
    // القاعدة من ٢٠٢٦-١٢-١٥: الـPDF كله لاتيني زي Excel، والشاشة عربي-هندي. ليبل ورقة المتأخرات
    // بيتبني بـfmtNum فبياخد نظام الأرقام من السياق: ٤ على الشاشة و4 على الورق.
    assert.ok(reports.includes("'شقق متأخرة ' + fmtNum(4) + ' أشهر أو أكتر'"), 'ليبل ورقة المتأخرات بيتبع نظام أرقام السياق');
    assert.ok(reports.includes('arrearsBucketLabelDisplay(item.bucket)'), 'خانة تصنيف التأخر في الورق بتتحول لعربي');
});
