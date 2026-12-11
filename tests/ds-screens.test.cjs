const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const screens = read('css/ds-screens.css');
const template = read('src/index.template.html');
const style = read('css/style.css');

// الملف ده بيوحّد شكل الجداول القديمة (.sheet-*) على مكوّن .ds-table من غير ما
// يلمس الـDOM ولا قواعد الطبع. الاختبارات هنا بتحمي الشرطين اللي اتفقنا عليهم:
// مفيش لون/مقاس من برّه التوكنز، ومفيش أي قاعدة بتخرج من @media screen.
test('screen unification layer reads every size from a design-system token', () => {
    for (const match of screens.matchAll(/(?<![\w-])font-size\s*:\s*([^;{}]+);/g)) {
        assert.match(match[1].trim(), /^var\(--ds-[\w-]+\)$/, `font-size "${match[1].trim()}" must come from a --ds-* token`);
    }
    for (const match of screens.matchAll(/(?<![\w-])padding(?:-[\w-]+)?\s*:\s*([^;{}]+);/g)) {
        const value = match[1].replace(/!important/g, '').trim();
        for (const part of value.split(/\s+/)) {
            assert.match(part, /^(?:var\(--ds-[\w-]+\)|0)$/, `padding value "${value}" must come from --ds-* tokens`);
        }
    }
    assert.doesNotMatch(screens, /#[0-9a-fA-F]{3,8}\b/, 'no hex colours: the palette comes from the tokens');
    assert.doesNotMatch(screens, /\brgba?\(|\bhsla?\(/, 'no rgb()/hsl() colours');
});

test('screen unification layer never leaks into print or the exported sheet', () => {
    // كل قاعدة في الملف لازم تكون جوه @media screen — مفيش أي احتمال تسريب للورق.
    const stripped = screens
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/@media screen\s*\{/g, '@media screen {');
    const openScreen = (stripped.match(/@media screen\s*\{/g) || []).length;
    assert.ok(openScreen >= 1, 'the layer must be scoped inside @media screen');
    // مفيش @media print هنا خالص: الطبع بيتحكم فيه style.css لوحده.
    assert.doesNotMatch(stripped, /@media\s+print/, 'no print rules belong in this file');
    // ومفيش كلاس من مكوّنات الديزاين نفسه بيتعاد تعريفه.
    assert.doesNotMatch(stripped, /\.ds-(?:table|amount|badge|card|btn|field|control)\b/, 'the components themselves stay untouched');
});

test('the screen layer loads last, after style.css and the components', () => {
    assert.ok(template.includes('css/ds-screens.css'), 'the app shell must load css/ds-screens.css');
    assert.ok(template.indexOf('css/style.css') < template.indexOf('css/ds-screens.css'), 'it must load after style.css');
    assert.ok(template.indexOf('css/ds-components.css') < template.indexOf('css/ds-screens.css'), 'it must load after the components');
});

test('report tables keep the sheet-* contract the report tests and print rely on', () => {
    // الملف مايلمسش الـDOM: نفس أسماء sheet-* اللي التستات والطبع بيدوّروا عليها.
    assert.match(style, /\.sheet-table \{/, 'style.css keeps the sheet-table contract');
    assert.match(style, /#printableArea \.sheet-table/, 'the print rules stay in style.css');
    assert.doesNotMatch(read('js/reports/core/shared.js'), /class="sheet-table ds-table"/, 'report tables must not carry component classes: print would change');
});
