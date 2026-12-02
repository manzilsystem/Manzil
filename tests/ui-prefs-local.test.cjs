const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const prefsSource = read('js/ui-prefs.js');
const stateSource = read('js/state.js');
const indexHtml = read('index.html');

function loadPrefs(stored) {
    const store = stored === undefined ? {} : { manzilUiPrefs: JSON.stringify(stored) };
    const htmlAttrs = {};
    const metaAttrs = {};
    const sandbox = {
        localStorage: {
            getItem: key => (key in store ? store[key] : null),
            setItem: (key, value) => { store[key] = String(value); },
            removeItem: key => { delete store[key]; }
        },
        document: {
            documentElement: { setAttribute: (k, v) => { htmlAttrs[k] = v; } },
            querySelector: selector => (selector === 'meta[name="theme-color"]' ? { setAttribute: (k, v) => { metaAttrs[k] = v; } } : null)
        },
        window: {},
        Object
    };
    vm.runInNewContext(prefsSource, sandbox, { filename: 'js/ui-prefs.js' });
    return { api: sandbox.window.ManzilUiPrefs, store, htmlAttrs, metaAttrs };
}

test('the device theme is applied in the head, before the app scripts and before first paint', () => {
    assert.ok(prefsSource.length > 0, 'js/ui-prefs.js must exist');
    const head = indexHtml.slice(0, indexHtml.indexOf('</head>'));
    assert.match(head, /<script src="js\/ui-prefs\.js(\?v=[^"]*)?"><\/script>/, 'ui-prefs.js must load from <head>');
    assert.doesNotMatch(head, /<script src="js\/ui-prefs\.js[^"]*" defer>/, 'defer would paint dark first');
    assert.ok(indexHtml.indexOf('js/ui-prefs.js') < indexHtml.indexOf('js/state.js'), 'ui-prefs.js runs before the app');
    // the theme carrier must not be hardcoded on <body>, or the head value is overridden
    assert.doesNotMatch(indexHtml, /<body[^>]*data-theme=/, 'body must not hardcode a theme');
});

test('a stored device theme paints before anything else, and no stored theme leaves the app default', () => {
    const withPref = loadPrefs({ theme: 'light', updatedAt: 10 });
    assert.equal(withPref.htmlAttrs['data-theme'], 'light');
    assert.equal(withPref.metaAttrs.content, '#f3f6fc');

    const without = loadPrefs();
    assert.equal(without.htmlAttrs['data-theme'], undefined, 'no preference means the app decides');
});

test('writing a preference keeps the previous keys and stamps updatedAt', () => {
    const { api, store } = loadPrefs({ theme: 'dark', updatedAt: 5, fontSize: 'large' });
    const next = api.write({ theme: 'light' });
    assert.equal(next.theme, 'light');
    assert.equal(next.fontSize, 'large', 'other preferences survive');
    assert.ok(next.updatedAt > 5);
    assert.deepEqual(JSON.parse(store.manzilUiPrefs), JSON.parse(JSON.stringify(next)));
    assert.equal(api.theme(), 'light');
});

function loadSetTheme() {
    const start = stateSource.indexOf('async function setTheme');
    const end = stateSource.indexOf('const ARABIC_DATE_FORMATS', start);
    assert.notEqual(start, -1, 'setTheme must exist in state.js');
    const slice = stateSource.slice(start, end);
    const toasts = [];
    const written = [];
    const attrs = { body: {}, html: {} };
    const sandbox = {
        currentUserRole: 'manager',
        state: { currentTheme: 'dark' },
        cloneStateSnapshot: () => ({ currentTheme: 'dark' }),
        saveWithRollback: async () => false,
        applyThemeToDocument: theme => {
            attrs.body['data-theme'] = theme;
            attrs.html['data-theme'] = theme;
            sandbox.state.currentTheme = theme;
            return theme;
        },
        updateThemeSelection: () => {},
        toast: (message, kind) => toasts.push({ message, kind }),
        normalizeThemeName: value => (value === 'light' ? 'light' : 'dark'),
        window: { ManzilUiPrefs: { write: patch => { written.push(patch); return patch; } } },
        document: {}
    };
    vm.runInNewContext(slice + '\n({ setTheme })', sandbox, { filename: 'js/state.js' });
    return { setTheme: sandbox.__setTheme || vm.runInNewContext('setTheme', sandbox), sandbox, toasts, written, attrs };
}

test('a theme the cloud cannot save still applies, is stored on the device, and says so', async () => {
    const { setTheme, sandbox, toasts, written, attrs } = loadSetTheme();
    await setTheme('light');
    assert.equal(sandbox.state.currentTheme, 'light', 'the choice must not roll back');
    assert.equal(attrs.body['data-theme'], 'light');
    assert.equal(attrs.html['data-theme'], 'light');
    assert.equal(written.length, 1, 'the device keeps the preference');
    assert.equal(written[0].theme, 'light');
    assert.equal(toasts.length, 1);
    assert.match(toasts[0].message, /على الجهاز ده/);
});
