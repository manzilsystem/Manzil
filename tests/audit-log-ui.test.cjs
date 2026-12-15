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
    const login = fs.readFileSync(path.join(root, 'css', 'login.css'), 'utf8');
    const access = fs.readFileSync(path.join(root, 'js', 'access.js'), 'utf8');
    assert.match(css, /\[data-theme="light"\] #ownerPortal \[class\*="bg-emerald-600\/20"\]\s*\{\s*color:\s*var\(--c-money-ink\)/);
    assert.match(login, /#pinLockModal \.auth-owner-help summary \{ color: var\(--auth-ink-title\); \}/);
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
    assert.match(css, /#settingsModal \.settings-inline-action \{\s*min-height:\s*2\.75rem !important/);
    assert.match(crud, /<div class="text-start shrink-0">\s*<p class="text-xs font-bold">\${fmtMoney\(change\.newMonthlyAmount\)}/);
});

test('login errors use a fixed light rose and apartment counts go through arabicCount', () => {
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    const login = fs.readFileSync(path.join(root, 'css', 'login.css'), 'utf8');
    const read = f => fs.readFileSync(path.join(root, 'js', f), 'utf8');
    // The error line reads its ink from the sign-in palette, which keeps a rose that
    // clears 4.5:1 on each of the card's two surfaces.
    assert.match(css, /#pinLockModal #pinErrorMsg\.text-rose-400 \{ color: var\(--auth-error-ink\); \}/);
    assert.match(login, /--auth-error-ink: #fb7185;/, 'the dark sign-in palette must declare the rose');
    assert.match(login, /--auth-error-ink: #be123c;/, 'the light sign-in palette must declare its own rose');
    assert.equal((login.match(/--auth-error-ink:/g) || []).length, 2, 'the rose is declared once per palette');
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

test('a day the new month does not have is clamped, and an unusable value is never silently cleared', () => {
    const vm = require('node:vm');
    const src = state.slice(state.indexOf('/* حقل الشهر/التاريخ'), state.indexOf('function buildArDates'));
    class Node {
        constructor(tag) { this.tagName = tag; this.children = []; this.options = []; this.dataset = {}; this.attrs = {}; this.listeners = {}; }
        set className(value) { this._className = value; }
        get className() { return this._className; }
        set textContent(value) { this._text = value; if (value === '') { this.children = []; this.options = []; } }
        get textContent() { return this._text; }
        appendChild(child) { this.children.push(child); this.options.push(child); return child; }
        setAttribute(name, value) { this.attrs[name] = String(value); }
        getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; }
        removeAttribute(name) { delete this.attrs[name]; }
        hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name); }
        toggleAttribute(name, force) {
            const on = force === undefined ? !this.hasAttribute(name) : Boolean(force);
            if (on) this.setAttribute(name, ''); else this.removeAttribute(name);
            return on;
        }
        addEventListener(type, handler) { (this.listeners[type] = this.listeners[type] || []).push(handler); }
        fire(type) { (this.listeners[type] || []).forEach(handler => handler({ target: this })); }
        focus() { this.isFocused = true; }
        blur() { this.isFocused = false; }
        get value() {
            if (this.tagName === 'option') return this._value === undefined ? '' : this._value;
            return this.options.some(option => String(option.value) === this._value) ? this._value : '';
        }
        set value(next) { this._value = String(next); }
    }
    class MutationObserverStub { constructor(callback) { this.callback = callback; } observe() {} }
    const { buildArDate } = vm.runInNewContext(`${src}\n({ buildArDate })`, {
        document: { createElement: tag => new Node(tag) },
        MutationObserver: MutationObserverStub
    });
    const make = kind => {
        const el = new Node('span');
        el.dataset.kind = kind;
        el.setAttribute('aria-label', 'التاريخ');
        buildArDate(el);
        return el;
    };

    const date = make('date');
    const [daySelect, monthSelect] = date.children;
    date.value = '2026-01-31';
    assert.equal(date.value, '2026-01-31', 'a full date is read back as ISO');
    monthSelect.value = '2';
    monthSelect.fire('change');
    assert.equal(date.value, '2026-02-28', '31 January becomes 28 February instead of emptying the field');

    date.value = '2028-01-31';
    monthSelect.value = '2';
    monthSelect.fire('change');
    assert.equal(date.value, '2028-02-29', 'a leap February keeps 29');

    date.value = '2026-03-31';
    monthSelect.value = '4';
    monthSelect.fire('change');
    assert.equal(date.value, '2026-04-30', 'a 30-day month clamps to 30');

    date.value = '2026-05-20';
    date.value = '2026-02-30';
    assert.equal(date.value, '', 'a valid date followed by an impossible one leaves no stale date behind');
    assert.equal(date.getAttribute('aria-invalid'), 'true', 'the field says it is invalid');
    assert.equal(date.dataset.arInvalid, '2026-02-30', 'the rejected value is kept for whoever wrote it');

    monthSelect.value = '7';
    monthSelect.fire('change');
    assert.equal(date.getAttribute('aria-invalid'), null, 'picking from the lists clears the invalid mark');

    date.value = '2026-05-20';
    assert.equal(date.value, '2026-05-20', 'a valid value after a rejection works again');

    date.value = '2026-11-30T00:00:00.000Z';
    assert.equal(date.value, '2026-11-30', 'a database timestamp keeps its day');
    assert.equal(date.getAttribute('aria-invalid'), null, 'a valid value clears the invalid mark');

    date.value = '';
    assert.equal(date.value, '', 'an explicit empty value still clears the field');

    date.focus();
    assert.equal(daySelect.isFocused, true, 'focus() lands on the first list, not on the dead span');
    const month = make('month');
    month.focus();
    assert.equal(month.children[0].isFocused, true, 'a month field focuses its month list');
});

test('audit log reads newest first and shows the time of day', () => {
    // الجرد (١٣ ديسمبر ٢٠٢٦): السجل كان بيرجع بترتيب الإدخال، فأحدث العمليات كانت آخر
    // الصفحة ورا «عرض المزيد»، والعمود كان تاريخ بس من غير ساعة.
    const supabaseSrc = fs.readFileSync(path.join(root, 'js', 'supabase.js'), 'utf8');
    const renderSrc = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');
    assert.match(supabaseSrc, /from\('audit_logs'\)\.select\(auditColumns\)\s*\n\s*\.order\('created_at', \{ ascending: false \}\)/);
    assert.doesNotMatch(supabaseSrc, /supabaseQuery\('audit_logs'/);
    assert.match(renderSrc, /const headers = \['التاريخ والوقت', 'المستخدم', 'الإجراء', 'التفاصيل'\]/);
    assert.match(renderSrc, /typeof formatDateTime === 'function' \? formatDateTime\(entry\.date\)/);
    assert.match(state, /function formatDateTime\(iso\)/);
    // الشاشة عربي-هندي زي ما هي: نفس تنسيق الوقت، واللغة بقت من السويتش (عربي افتراضيًا، لاتيني في مستند).
    assert.match(state, /toLocaleTimeString\(loc,\{timeZone: tz, hour:'numeric', minute:'2-digit'\}\)/);
    assert.match(state, /const loc = \(typeof rawDigitsDepth !== 'undefined' && rawDigitsDepth > 0\) \? 'ar-EG-u-nu-latn' : 'ar-EG';/);
});
