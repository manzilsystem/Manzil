const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

// اللوحة بتاخد ألوانها من توكنز البوابة بس. أي لون مكتوب بإيده في ملفات المنصة
// (هيكس، rgb()/rgba()، hsl()، أو اسم لون في خاصية لون) بيفشل البيلد —
// عشان الوضعين يفضلوا متسقين ومفيش بالِت تانية ترجع من الباب الخلفي.
const FILES = [
    'css/platform.css',
    'src/partials/platform.html',
    'js/platform/platform-core.js',
    'js/platform/platform-data.js',
    'js/platform/platform-pages.js'
];

const stripComments = source => source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
const NAMED = /(?:^|[;{\s])(?:color|background|background-color|border|border-color|border-[a-z]+|fill|stroke|outline|box-shadow)\s*:[^;{}]*\b(white|black|red|blue|green|gray|grey|silver|navy|maroon|olive|teal|aqua|fuchsia|lime|purple|yellow|orange)\b/i;

test('مفيش لون مكتوب بإيده بره ملف التوكنز', () => {
    const bad = [];
    FILES.forEach(file => {
        const source = stripComments(read(file));
        source.split('\n').forEach((line, index) => {
            if (LITERAL.test(line) || NAMED.test(line)) bad.push(`${file}:${index + 1}: ${line.trim().slice(0, 120)}`);
        });
    });
    assert.deepEqual(bad, [], `ألوان مكتوبة بإيدها بره التوكنز:\n${bad.join('\n')}`);
});

test('كل توكنات المنصة بتشاور على توكن بوابة، مش على قيمة', () => {
    const css = stripComments(read('css/platform.css'));
    const block = css.slice(css.indexOf('#platformApp {'), css.indexOf('}', css.indexOf('#platformApp {')));
    const tokens = block.split(';').map(part => part.trim()).filter(part => part.startsWith('--pf-'));
    assert.ok(tokens.length >= 10, 'بلوك توكنات المنصة موجود');
    tokens.forEach(token => {
        const [, value] = token.split(':');
        assert.match(value.trim(), /^(?:var\(--[a-z0-9-]+\)|color-mix\(in srgb,[^;]*var\(--[a-z0-9-]+\)[^;]*\))$/, `${token} لازم يكون إشارة لتوكن بوابة`);
    });
});

test('الوضع الداكن بييجي من [data-theme] مش من كلاس خاص باللوحة', () => {
    const sources = FILES.map(read).join('\n');
    assert.ok(!/pf-dark/.test(sources), 'مفيش كلاس pf-dark');
    assert.match(read('css/platform.css'), /\[data-theme="dark"\] #platformApp/);
});

test('الحارس نفسه بيمسك لون مكتوب بإيده (فحص ذاتي)', () => {
    const samples = [
        '  color: #1D4ED8;',
        '  border: 1px solid rgba(0,0,0,.1);',
        '  background: hsl(210 40% 96%);',
        '  color: white;'
    ];
    samples.forEach(line => {
        assert.ok(LITERAL.test(line) || NAMED.test(line), `الحارس لازم يمسك: ${line}`);
    });
    ['  color: var(--pf-ink);', '  background: color-mix(in srgb, var(--pf-pos) 16%, transparent);'].forEach(line => {
        assert.ok(!(LITERAL.test(line) || NAMED.test(line)), `الحارس ميفصحش على: ${line}`);
    });
});
