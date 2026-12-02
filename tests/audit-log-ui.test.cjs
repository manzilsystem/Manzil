const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const state = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

const auditSection = html.slice(html.indexOf('id="auditLogPanel"'), html.indexOf('id="auditLogContainer"') + 150);

test('audit history is clearly described and has no misleading clear action', () => {
    assert.match(auditSection, /سجل العمليات/);
    assert.match(auditSection, /يُحفظ تلقائيًا للمراجعة، ولا يمكن مسحه من التطبيق/);
    assert.doesNotMatch(auditSection, /clearAuditLog|مسح السجل/);
});

test('audit history keeps the existing bounded retention behavior', () => {
    assert.match(state, /if \(state\.auditLogs\.length > 200\) state\.auditLogs = state\.auditLogs\.slice\(0, 200\)/);
    assert.doesNotMatch(state, /clearAuditLog/);
});

test('service worker cache is refreshed for the updated audit section', () => {
    assert.match(sw, /CACHE_NAME = 'manzil-[0-9a-f]{10}'/);
});

test('native scrollbars follow the theme via color-scheme', () => {
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    assert.match(css, /html:has\(> body\[data-theme="dark"\]\)\s*\{\s*color-scheme:\s*dark;/);
    assert.match(css, /html:has\(> body\[data-theme="light"\]\)\s*\{\s*color-scheme:\s*light;/);
});

test('owner portal contrast and wrapping rules stay in place', () => {
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    const access = fs.readFileSync(path.join(root, 'js', 'access.js'), 'utf8');
    assert.match(css, /\[data-theme="light"\] #ownerPortal \[class\*="bg-emerald-600\/20"\]\s*\{\s*color:\s*#065f46/);
    assert.match(css, /#pinLockModal \.auth-owner-help summary\s*\{\s*color:\s*var\(--auth-ink-help\)/);
    assert.match(access, /td:first-child, td:last-child \{\s*white-space:\s*nowrap/);
    assert.doesNotMatch(css, /#headerBuildingTitle[^}]*text-overflow:\s*ellipsis[^}]*\}\s*\n?\s*\/\* owner-wrap/);
});

test('month and date fields are one Arabic control with no native date input', () => {
    const src = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    const partials = fs.readFileSync(path.join(root, 'src', 'partials', 'modals.html'), 'utf8');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    for (const markup of [partials, html]) {
        assert.doesNotMatch(markup, /type="(?:date|month|datetime-local|week|time)"/);
        assert.equal((markup.match(/class="ar-date" data-kind="(?:month|date)"/g) || []).length, 9);
    }
    assert.match(src, /Intl\.DateTimeFormat\('ar-EG-u-ca-gregory'/);
    assert.match(src, /querySelectorAll\('\.ar-date'\)/);
    assert.doesNotMatch(src, /type = 'date'|type = 'month'/);
    assert.doesNotMatch(css, /ar-date-(?:native|label)|color:\s*transparent;[^}]*datetime-edit/);
});

test('batch B: tap targets, wrapped report descriptions and start-aligned amounts', () => {
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    const crud = fs.readFileSync(path.join(root, 'js', 'crud.js'), 'utf8');
    assert.doesNotMatch(css, /\.report-index-copy small \{[^}]*line-clamp/);
    assert.match(css, /\.assistant-fab::before \{[^}]*inset-inline-start:\s*-2rem;\s*inset-inline-end:\s*0/);
    assert.match(css, /#settingsModal \.settings-inline-action \{\s*min-height:\s*2\.75rem !important/);
    assert.match(crud, /<div class="text-start shrink-0">\s*<p class="text-xs font-bold">\$\{fmtNum\(change\.newMonthlyAmount\)\}/);
});

test('login errors use a fixed light rose and apartment counts go through arabicCount', () => {
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    const read = f => fs.readFileSync(path.join(root, 'js', f), 'utf8');
    assert.match(css, /#pinLockModal #pinErrorMsg\.text-rose-400 \{ color: var\(--auth-error-ink\); \}/);
    assert.match(css, /--auth-error-ink: #ffd5da;/,
        'the auth token layer must declare the fixed light rose');
    assert.doesNotMatch(css, /#pinErrorMsg[^{]*\{[^}]*#ffd5da/,
        'the sign-in error line must not keep a raw rose literal');
    assert.match(read('render.js'), /arabicCount\(residents\.length, APARTMENT_FORMS\)\} · الاشتراك الشهري/);
    assert.match(read('notices.js'), /arabicCount\(n, OVERDUE_APARTMENT_FORMS\)/);
    assert.doesNotMatch(read('crud.js'), /\$\{changes\.length\} شقة/);
});

test('assistant apartment counts use grammatical forms', () => {
    const src = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');
    const block = src.slice(src.indexOf('const ASSISTANT_APARTMENT_FORMS'), src.indexOf('function getAssistantNowLabel'));
    const ctx = require('node:vm').createContext({ arabicCount: (n, f) => n === 0 ? f.zero : n === 1 ? f.one : n === 2 ? f.two : n + ' ' + (n <= 10 ? f.few : f.many) });
    const api = require('node:vm').runInContext(block + '\n({ assistantApartmentCount, ASSISTANT_OTHER_APARTMENT_FORMS })', ctx);
    assert.equal(api.assistantApartmentCount(1), 'شقة واحدة');
    assert.equal(api.assistantApartmentCount(2), 'شقتين');
    assert.equal(api.assistantApartmentCount(5), '5 شقق');
    assert.equal(api.assistantApartmentCount(12), '12 شقة');
    assert.equal(api.assistantApartmentCount(12, api.ASSISTANT_OTHER_APARTMENT_FORMS), '12 شقة تانية');
    assert.doesNotMatch(src, /assistantNumber\([^)]*\)\}? شق/);
});
