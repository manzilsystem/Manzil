const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('header mode button is one icon: moon in dark, sun in light, and flips through the right save path', async () => {
    const stateSource = read('js/state.js');
    const attrs = {};
    const htmlAttrs = {};
    const btnAttrs = {};
    const icon = { className: '' };
    const button = { setAttribute(k, v) { btnAttrs[k] = v; } };
    const sandbox = {
        document: {
            body: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: k => attrs[k] },
            documentElement: { getAttribute: k => htmlAttrs[k] || null, setAttribute: (k, v) => { htmlAttrs[k] = v; } },
            querySelector: () => null,
            getElementById: id => (id === 'quickThemeIcon' ? icon : id === 'quickThemeBtn' ? button : null)
        }
    };
    const api = vm.runInNewContext(stateSource + '\n({ applyThemeToDocument, toggleQuickTheme })', sandbox, { filename: 'js/state.js' });
    const calls = [];
    sandbox.setTheme = async theme => { calls.push(theme); api.applyThemeToDocument(theme); };
    sandbox.setOwnerTheme = async theme => { calls.push('owner:' + theme); api.applyThemeToDocument(theme); };
    api.applyThemeToDocument('dark');
    assert.equal(htmlAttrs['data-theme'], 'dark');
    assert.match(icon.className, /is-moon/);
    assert.equal(btnAttrs['aria-label'], 'التبديل إلى الوضع النهاري');
    assert.equal(btnAttrs.title, 'التبديل إلى الوضع النهاري');
    await vm.runInNewContext('toggleQuickTheme()', Object.assign(sandbox, { toggleQuickTheme: api.toggleQuickTheme }));
    assert.deepEqual(calls, ['light']);
    assert.match(icon.className, /is-sun/);
    assert.equal(btnAttrs['data-mode'], 'light');
    assert.equal(btnAttrs['aria-label'], 'التبديل إلى الوضع الليلي');
    assert.equal(btnAttrs.title, 'التبديل إلى الوضع الليلي');
    await sandbox.toggleQuickTheme();
    assert.deepEqual(calls, ['light', 'dark']);
    assert.match(icon.className, /is-moon/);
    vm.runInNewContext("currentUserRole = 'owner'", sandbox);
    await sandbox.toggleQuickTheme();
    assert.deepEqual(calls, ['light', 'dark', 'owner:light']);
});

test('the toggle reads <html>, never the leftover attribute on <body>', async () => {
    const stateSource = read('js/state.js');
    const htmlAttrs = { 'data-theme': 'dark' };
    const bodyAttrs = { 'data-theme': 'light' };
    const calls = [];
    const sandbox = {
        document: {
            documentElement: { getAttribute: k => htmlAttrs[k] || null, setAttribute: (k, v) => { htmlAttrs[k] = v; } },
            body: { getAttribute: k => bodyAttrs[k] || null, setAttribute: (k, v) => { bodyAttrs[k] = v; } },
            querySelector: () => null,
            getElementById: () => null
        }
    };
    vm.runInNewContext(stateSource + '\n({ applyThemeToDocument, toggleQuickTheme })', sandbox, { filename: 'js/state.js' });
    const api = vm.runInNewContext('({ applyThemeToDocument, toggleQuickTheme })', sandbox);
    sandbox.setTheme = async theme => { calls.push(theme); api.applyThemeToDocument(theme); };
    sandbox.currentUserRole = 'manager';
    // <body> still says light, <html> is the truth: one tap must go to light, not be swallowed
    await api.toggleQuickTheme();
    assert.deepEqual(calls, ['light'], 'a light device must not swallow the first tap');
    assert.equal(htmlAttrs['data-theme'], 'light');
});

test('button is in the header, owners see it too, and light mode fixes the dashboard balance card', () => {
    assert.match(read('src/partials/header.html'), /id="quickThemeBtn"[^>]*data-action="toggleQuickTheme"/);
    assert.match(read('css/style.css'), /body\.owner-mode header \.container > div:last-child > button:not\(#accessSwitchBtn\)[^{]*:not\(#quickThemeBtn\)/);
    assert.match(read('css/style.css'), /\[data-theme="light"\] \.dashboard-balance \{ background-image:none !important; background-color:var\(--indigo-soft\)/);
});


test('all source modals start hidden from accessibility and keyboard navigation', () => {
    for (const file of ['src/partials/modals.html', 'src/partials/auth-modals.html']) {
        const html = read(file);
        const dialogs = [...html.matchAll(/<(?:div|section)\b[^>]*role="(?:alert)?dialog"[^>]*>/g)].map(match => match[0]);
        assert.ok(dialogs.length > 0, `${file} includes dialogs`);
        for (const dialog of dialogs) {
            assert.match(dialog, /aria-hidden="true"/);
            assert.match(dialog, /\binert(?:\s|=|>)/);
        }
    }
});

test('opening and closing dialogs toggles inert, aria-hidden, and restores focus', () => {
    const app = read('js/app.js');
    assert.match(app, /modal\.removeAttribute\('inert'\)/);
    assert.match(app, /modal\.setAttribute\('aria-hidden', 'false'\)/);
    assert.match(app, /modal\.setAttribute\('aria-hidden', 'true'\)/);
    assert.match(app, /modal\.setAttribute\('inert', ''\)/);
    assert.match(app, /function handleModalKeyboard\(event\)/);
    assert.match(app, /returnFocus\.focus\(\)/);
});
