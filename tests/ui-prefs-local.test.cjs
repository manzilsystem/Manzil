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

function loadPrefs(stored, legacyTheme, extra) {
    const store = stored === undefined ? {} : { manzilUiPrefs: JSON.stringify(stored) };
    if (legacyTheme !== undefined) store['manzil:platform:theme'] = legacyTheme;
    const htmlAttrs = {};
    const metaAttrs = {};
    const sandbox = {
        localStorage: {
            getItem: key => store[key] ?? null,
            setItem: (key, value) => { store[key] = String(value); },
            removeItem: key => { delete store[key]; }
        },
        document: {
            documentElement: { setAttribute: (k, v) => { htmlAttrs[k] = v; } },
            querySelector: selector => (selector === 'meta[name="theme-color"]' ? { setAttribute: (k, v) => { metaAttrs[k] = v; } } : null)
        },
        window: { addEventListener: () => {} },
        navigator: { onLine: true },
        Object
    };
    Object.assign(sandbox, extra || {});
    vm.runInNewContext(prefsSource, sandbox, { filename: 'js/ui-prefs.js' });
    return { api: sandbox.window.ManzilUiPrefs, sandbox, store, htmlAttrs, metaAttrs };
}

test('the newest change wins on load, and nothing is uploaded when the device already matches', () => {
    // device and server agree: nothing to push, so booting must not write to Supabase
    const same = loadPrefs({ theme: 'light', syncedFrom: 'light', updatedAt: 10 }).api;
    assert.deepEqual({ ...same.resolveTheme('light') }, { theme: 'light', source: 'local', needsSync: false });

    // the server moved on from what this device last synced: the server wins
    const moved = loadPrefs({ theme: 'light', syncedFrom: 'light', updatedAt: 10 }).api;
    assert.deepEqual({ ...moved.resolveTheme('dark') }, { theme: 'dark', source: 'server', needsSync: true });

    // a device preference that never reached the cloud keeps winning and is marked for sync
    const pending = loadPrefs({ theme: 'light', updatedAt: 10 }).api;
    assert.deepEqual({ ...pending.resolveTheme('dark') }, { theme: 'light', source: 'local', needsSync: true });

    // a fresh device just adopts the server value
    const fresh = loadPrefs().api;
    assert.deepEqual({ ...fresh.resolveTheme('dark') }, { theme: 'dark', source: 'server', needsSync: false });
});

test('the sync runs once, only when the device holds something the cloud does not', async () => {
    const calls = [];
    const env = {
        supabaseStateLoaded: true,
        currentUserRole: 'manager',
        state: { currentTheme: 'dark' },
        saveState: async () => { calls.push('save'); return true; }
    };
    const agreed = loadPrefs({ theme: 'light', syncedFrom: 'light', needsSync: true, updatedAt: 10 }, undefined, env);
    assert.equal(await agreed.api.sync(), false);
    assert.deepEqual(calls, [], 'a device that matches the server must not write');

    const pending = loadPrefs({ theme: 'light', needsSync: true, updatedAt: 10 }, undefined, env);
    assert.equal(await pending.api.sync(), true);
    assert.deepEqual(calls, ['save']);
    assert.equal(pending.sandbox.state.currentTheme, 'light', 'the saved state carries the device theme');
    assert.equal(JSON.parse(pending.store.manzilUiPrefs).needsSync, false, 'after a successful sync it is settled');

    const offline = loadPrefs({ theme: 'light', needsSync: true, updatedAt: 10 }, undefined, { ...env, navigator: { onLine: false } });
    assert.equal(await offline.api.sync(), false);
    assert.deepEqual(calls, ['save'], 'offline is not a failure, just no attempt');
});

test('a legacy platform theme is migrated before the first paint when no newer preference exists', () => {
    const { store, htmlAttrs, metaAttrs } = loadPrefs(undefined, 'light');
    assert.equal(htmlAttrs['data-theme'], 'light', 'the legacy preference must be applied synchronously');
    assert.equal(metaAttrs.content, '#f3f6fc', 'the browser chrome must follow the migrated theme');
    assert.equal(JSON.parse(store.manzilUiPrefs).theme, 'light', 'the legacy value must migrate to current preferences');
    assert.equal(store['manzil:platform:theme'], 'light', 'the old theme source must be retained');
});

test('a current device theme takes precedence over the legacy platform theme', () => {
    const { htmlAttrs } = loadPrefs({ theme: 'dark', updatedAt: 10 }, 'light');
    assert.equal(htmlAttrs['data-theme'], 'dark', 'legacy state must not override a newer explicit preference');
});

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
    assert.equal(store['manzil:platform:theme'], 'light', 'legacy readers follow the newest theme');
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
