const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const tokens = read('css/ds-tokens.css');
const components = read('css/ds-components.css');
const docs = read('design-system.html');
const preview = read('design-system-preview.html');
const runtime = read('js/ds.js');
const { readShell } = require('./helpers/shell.cjs');
const template = readShell();
const index = read('index.html');

// التوكنز اللي كل مكوّن بيعتمد عليها. لو واحدة اتشالت، المكوّن بيرجع لقيمة عشوائية.
const REQUIRED_TOKENS = [
    'ds-bg', 'ds-surface', 'ds-surface-2', 'ds-line', 'ds-line-strong',
    'ds-text', 'ds-text-2', 'ds-text-3', 'ds-primary', 'ds-primary-ink', 'ds-on-primary',
    'ds-success', 'ds-danger', 'ds-warning', 'ds-info', 'ds-gold',
    'ds-income', 'ds-expense', 'ds-cash', 'ds-focus-ring',
    'ds-hover-tint', 'ds-active-tint', 'ds-disabled-opacity',
    'ds-font', 'ds-text-caption', 'ds-text-body', 'ds-text-title', 'ds-text-figure',
    'ds-weight-bold', 'ds-weight-black', 'ds-leading-body',
    'ds-space-1', 'ds-space-2', 'ds-space-3', 'ds-space-4', 'ds-space-6',
    'ds-radius-control', 'ds-radius-field', 'ds-radius-card', 'ds-radius-chip',
    'ds-border-1', 'ds-border-2', 'ds-shadow-1', 'ds-shadow-2', 'ds-shadow-3',
    'ds-control-h-sm', 'ds-control-h-md', 'ds-control-h-lg', 'ds-touch-min',
    'ds-motion-fast', 'ds-motion-base', 'ds-ease', 'ds-z-raised', 'ds-z-overlay'
];

test('the design-system token layer defines every token exactly once', () => {
    // التوكنز اللي بتحتاج تباين مختلف في الوضع الفاتح بتتعاد مرة واحدة في بلوك اللايت.
    const THEMED = ['ds-shadow-1', 'ds-shadow-2', 'ds-overlay'];
    for (const token of REQUIRED_TOKENS) {
        const matches = [...tokens.matchAll(new RegExp(`--${token}\\s*:`, 'g'))];
        const expected = THEMED.includes(token) ? 2 : 1;
        assert.equal(matches.length, expected, `--${token} must be defined ${expected === 1 ? 'exactly once' : 'once per theme'} in css/ds-tokens.css`);
    }
});

test('the design system adds no colour of its own', () => {
    for (const [file, css] of [['css/ds-tokens.css', tokens], ['css/ds-components.css', components]]) {
        assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, `${file} must not contain a hex colour`);
        assert.doesNotMatch(css, /\brgba?\(/, `${file} must not contain an rgb() colour`);
        assert.doesNotMatch(css, /\bhsla?\(/, `${file} must not contain an hsl() colour`);
    }
});

test('design-system components read their sizes from the token scale', () => {
    for (const [file, css] of [['css/ds-tokens.css', tokens], ['css/ds-components.css', components]]) {
        // المقاسات بـ px/rem الخام بتكسر المقياس: إما توكن، أو نسبة (em) للعنصر الأب.
        for (const match of css.matchAll(/(?<![\w-])font-size\s*:\s*([^;{}]+);/g)) {
            const value = match[1].trim();
            assert.match(value, /^(?:var\(--[\w-]+\)|[\d.]+em)(?:\s*!important)?$/, `${file}: font-size "${value}" must come from a token`);
        }
        for (const match of css.matchAll(/(?<![\w-])font-weight\s*:\s*([^;{}]+);/g)) {
            const value = match[1].trim();
            assert.match(value, /^(?:var\(--[\w-]+\)|inherit|normal)(?:\s*!important)?$/, `${file}: font-weight "${value}" must come from a token`);
        }
        for (const match of css.matchAll(/(?<![\w-])line-height\s*:\s*([^;{}]+);/g)) {
            const value = match[1].trim();
            assert.match(value, /^(?:var\(--[\w-]+\)|inherit|normal)(?:\s*!important)?$/, `${file}: line-height "${value}" must come from a token`);
        }
        for (const match of css.matchAll(/(?<![\w-])z-index\s*:\s*([^;{}]+);/g)) {
            const value = match[1].trim();
            assert.match(value, /^var\(--[\w-]+\)(?:\s*!important)?$/, `${file}: z-index "${value}" must come from a token`);
        }
        for (const match of css.matchAll(/(?<![\w-])transition\s*:\s*([^;{}]+);/g)) {
            const value = match[1].trim();
            if (value === 'none') continue;
            for (const segment of value.split(',').map(part => part.trim())) {
                assert.match(segment, /^[a-z-]+(?:\s+[a-z-]+)*\s+var\(--[\w-]+\)(?:\s+var\(--[\w-]+\))?$/, `${file}: transition "${segment}" must use motion tokens`);
            }
        }
    }
});

test('every core component is rendered in the documentation page', () => {
    for (const selector of [
        '.ds-btn', '.ds-btn--primary', '.ds-btn--secondary', '.ds-btn--ghost', '.ds-btn--danger',
        '.ds-icon-btn', '.ds-field', '.ds-control', '.ds-field__error', '.ds-table', '.ds-table-wrap',
        '.ds-amount', '.ds-amount--income', '.ds-amount--expense', '.ds-badge', '.ds-badge--success',
        '.ds-spinner', '.ds-skeleton', '.ds-state', '.ds-state--error', '.ds-alert', '.ds-alert--danger',
        '.ds-modal', '.ds-modal__panel', '.ds-modal__close', '.ds-confirm__message',
        '.ds-search', '.ds-search-trigger', '.ds-search__item',
        '.ds-toast', '.ds-toast--danger', '.ds-toast--info',
        '.ds-viewswitch', '.ds-viewswitch__btn',
        '.ds-card-row', '.ds-card-actions'
    ]) {
        const className = selector.slice(1);
        assert.ok(
            docs.includes(className) || preview.includes(className),
            `${selector} must be demonstrated in design-system.html or design-system-preview.html`
        );
    }
});

test('every toast variant the app applies is demonstrated in the documentation', () => {
    // التوست هو المكوّن اللي بيتنفذ مع كل حفظ وكل خطأ، وكان مش موثّق ولا محمي
    // باختبار. الاختبار ده بيمسك أي variant جديد في التطبيق من غير معاينة.
    const app = read('js/state.js');
    const map = app.match(/const variants = \{([^}]+)\}/);
    assert.ok(map, 'js/state.js must map toast types to component classes');
    const applied = [...map[1].matchAll(/ds-toast[a-z-]*/g)].map(m => m[0]);
    assert.ok(applied.length >= 3, 'the app must apply the three toast variants');
    for (const className of applied) {
        assert.ok(
            docs.includes(className) || preview.includes(className),
            `.${className} is applied by the app and must be demonstrated in the documentation`
        );
    }
});

test('the documentation page is a real page: RTL, CSP, and the same stylesheets as the app', () => {
    assert.match(docs, /<html lang="ar" dir="rtl"/);
    assert.match(docs, /http-equiv="Content-Security-Policy"/);
    assert.doesNotMatch(docs, /<script(?![^>]*\bsrc=)[^>]*>/, 'the docs page must not run inline scripts (CSP)');
    for (const asset of ['css/style.css', 'css/ds-tokens.css', 'css/ds-components.css', 'js/ds.js']) {
        assert.ok(docs.includes(asset), `design-system.html must load ${asset}`);
    }
    assert.match(docs, /noindex/, 'the internal design-system page must not be indexed');
    // كل المقاسات المرجعية معروضة كإطارات
    for (const width of [320, 390, 768, 1280, 1440]) {
        assert.ok(docs.includes(`design-system-preview.html?w=${width}`), `the ${width}px preview frame is missing`);
    }
});

test('the runtime layer exposes the shared behaviours every screen needs', () => {
    for (const name of ['amount', 'number', 'date', 'errorMessage', 'confirm', 'busy', 'fieldError', 'toast', 'search']) {
        assert.match(runtime, new RegExp(`DS\\.${name}\\s*=`), `DS.${name} must exist`);
    }
    for (const message of ['offline', 'network', 'auth', 'permission', 'duplicate', 'validation', 'server', 'unknown']) {
        assert.match(runtime, new RegExp(`${message}:\\s*'`), `the Arabic error catalogue needs "${message}"`);
    }
    assert.match(runtime, /Ctrl|ctrlKey/, 'the global search must have a keyboard shortcut');
});

test('the app shell loads the design system without changing any existing screen', () => {
    for (const asset of ['css/ds-tokens.css', 'css/ds-components.css', 'js/ds.js']) {
        assert.ok(template.includes(asset), `src/index.template.html must load ${asset}`);
        assert.ok(index.includes(asset), `index.html (generated) must load ${asset}`);
    }
    // الترتيب: التوكنز قبل المكوّنات، والاتنين قبل شاشة الدخول اللي مش بتتلمس
    assert.ok(template.indexOf('css/ds-tokens.css') < template.indexOf('css/ds-components.css'));
    assert.ok(template.indexOf('css/ds-components.css') < template.indexOf('css/login.css'));
    // الدفعة دي مابنلمسش الشاشات: ملفات الـ DS مافيهاش أي معرّف ولا كلاس قديم
    for (const file of ['css/ds-tokens.css', 'css/ds-components.css']) {
        const css = read(file);
        assert.doesNotMatch(css, /#[A-Za-z][\w-]*\s*(?:,|\{)/, `${file} must not target an element id`);
        assert.doesNotMatch(css, /\.(?:app-|toast|sheet-|statement-|master-table|btn-)[\w-]*/, `${file} must not restyle an existing component class`);
    }
});

test('the search dialog ships as a component partial, ready to be wired in the next batch', () => {
    const partial = read('src/partials/ds-search.html');
    assert.match(partial, /id="dsSearchModal"/);
    assert.match(partial, /id="dsSearchInput"/);
    assert.match(partial, /id="dsSearchResults"/);
});
