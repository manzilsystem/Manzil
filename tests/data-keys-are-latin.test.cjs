const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

// مفتاح بيانات (شهر، كود، رقم حساب) بيتخزن في Supabase أو بيتقارن بيه، فلازم يفضل
// لاتيني. التنسيق العربي للعرض بس. الحارس ده بيمنع أي دالة مفتاح إنها تستخدم
// مُنسّق عرض جواها — زي الغلطة اللي خلّت تحصيل ديسمبر يطلع ٠٪.
const root = path.join(__dirname, '..');
const FORMATTERS = /\b(toArabicDigits|toArabicDigitsMessage|displayMonth|fmtNum|fmtMoney|arGrouped)\s*\(|\bar\s*\(/;

function source(file) { return fs.readFileSync(path.join(root, file), 'utf8'); }

function functionBody(file, name) {
    const text = source(file);
    const start = text.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `الدالة ${name} مش موجودة في ${file}`);
    let depth = 0;
    let seen = false;
    for (let i = text.indexOf('{', start); i < text.length; i += 1) {
        if (text[i] === '{') { depth += 1; seen = true; }
        else if (text[i] === '}') { depth -= 1; if (seen && depth === 0) return text.slice(start, i + 1); }
    }
    throw new Error(`مش قادر أحدد نهاية ${name}`);
}

const KEYS = [
    ['js/platform/platform-data.js', 'monthLabelOf'],
    ['js/platform/platform-data.js', 'monthKeyOf'],
    ['js/cashbox.js', 'cashMonthLabelFromIso'],
    ['js/render.js', 'dashboardCashMonthOf']
];

for (const [file, name] of KEYS) {
    test(`مفتاح بيانات ${name} في ${file} من غير تنسيق عربي`, () => {
        const body = functionBody(file, name);
        assert.ok(!FORMATTERS.test(body), `${name} بتحوّل لصيغة عرض — المفتاح لازم يفضل لاتيني`);
    });
}

test('مفيش قيمة خيار أو data-attribute مبنية بمُنسّق عرض', () => {
    const files = [];
    const walk = dir => {
        for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
            const rel = path.join(dir, entry.name);
            if (entry.isDirectory()) { if (entry.name !== 'vendor') walk(rel); }
            else if (entry.name.endsWith('.js') || entry.name.endsWith('.html')) files.push(rel);
        }
    };
    walk('js');
    walk('src');
    const offenders = [];
    for (const file of files) {
        const text = source(file);
        const pattern = /(?:value="\$\{(?:displayMonth|toArabicDigits|fmtNum)\(|data-[a-z-]+="\$\{(?:displayMonth|toArabicDigits|fmtNum)\()/g;
        if (pattern.test(text)) offenders.push(file);
    }
    assert.deepEqual(offenders, [], `قيم/خصائص بيانات مبنية بأرقام عربية: ${offenders.join(', ')}`);
});
