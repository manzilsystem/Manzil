const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.join(__dirname, '..');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const swRegister = fs.readFileSync(path.join(root, 'js', 'sw-register.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
// Modules loaded on demand (js/assistant.js) build their URL in state.js instead of a page tag.
const state = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');

test('service worker is valid JavaScript and bumps the app cache', () => {
    assert.doesNotThrow(() => new vm.Script(sw, { filename: 'sw.js' }));
    assert.match(sw, /const CACHE_NAME = 'manzil-[0-9a-f]{10}'/);
});

test('all runtime modules are pre-cached with the application shell', () => {
    const shell = sw.match(/const APP_SHELL = \[([\s\S]*?)\];/);
    assert.ok(shell, 'APP_SHELL must exist');

    for (const module of [
        'sw-register.js',
        'telemetry.js',
        'cashbox.js',
        'monthly-close.js',
        'backup.js',
        'assistant.js',
        'notices.js',
        'subscription-rates.js'
    ]) {
        const referencedByHtml = html.includes('<script src="js/' + module + '?v=');
        const loadedDynamically = app.includes('js/' + module + '?v=') || state.includes('js/' + module + '?v=');
        assert.ok(referencedByHtml || loadedDynamically, module + ' must be loaded by the application');
        assert.ok(shell[1].includes("'./js/" + module + "?v="), module + ' must be in APP_SHELL');
    }
});

test('every APP_SHELL asset exists on disk', () => {
    const shell = sw.match(/const APP_SHELL = \[([\s\S]*?)\];/)[1];
    const entries = [...shell.matchAll(/'\.\/([^'?]+)(?:\?[^']*)?'/g)].map(match => match[1]);
    assert.ok(entries.length > 10, 'APP_SHELL should list the shell assets');
    for (const entry of entries) {
        assert.ok(fs.existsSync(path.join(root, entry)), entry + ' is pre-cached but missing from the repo');
    }
});

test('shared-release shell entries carry the current release, never a stale stamp', () => {
    const cache = sw.match(/const CACHE_NAME = '(manzil-[0-9a-f]{10})'/);
    assert.ok(cache, 'CACHE_NAME must carry the derived release id');
    const shell = sw.match(/const APP_SHELL = \[([\s\S]*?)\];/)[1];

    // telemetry.js embeds the release id and assistant.js is fetched on demand by a
    // loader that builds its URL from that id, so both take the shared release rather
    // than a per-file hash and their shell stamps must track CACHE_NAME; a stale
    // token would mean the current release is never pre-cached.
    for (const module of ['telemetry.js', 'assistant.js']) {
        const entry = shell.match(new RegExp(`'\\./js/${module.replace('.', '\\.')}\\?v=([^']+)'`));
        assert.ok(entry, module + ' must be in APP_SHELL with a version token');
        assert.equal(
            entry[1],
            cache[1],
            module + ' must be stamped with the shared release so the current build is pre-cached'
        );
    }
});

test('the shell reloads for worker updates but not for the first install', () => {
    assert.ok(html.includes('<script src="js/sw-register.js?v='), 'index.html must load the registration script');
    assert.match(swRegister, /const hadController = Boolean\(navigator\.serviceWorker\.controller\)/);
    assert.match(swRegister, /controllerChanges \+= 1;/);
    assert.match(swRegister, /if \(reloading \|\| \(!hadController && controllerChanges === 1\)\) return;/);
});

test('pre-caching tolerates a single missing asset instead of blocking the update', () => {
    assert.ok(!sw.includes('cache.addAll'), 'cache.addAll aborts the whole install on one 404');
    assert.match(sw, /APP_SHELL\.map\(url => fetch\(url, \{ cache: 'reload' \}\)/);
    assert.match(sw, /\.catch\(\(\) => undefined\)/);
});

test('navigations revalidate the shell so a release lands without clearing the cache', () => {
    assert.match(sw, /request\.mode === 'navigate'/);
    assert.match(sw, /fetch\(new Request\(request, \{ cache: 'no-cache' \}\)\)/);
});

test('content-hashed assets are cached immutably and served without revalidating', () => {
    assert.match(sw, /if \(url\.searchParams\.has\('v'\)\)/);
    assert.match(sw, /caches\.match\(request\)\.then\(cached => cached \|\| fetch\(request\)/);
});

test('the page re-checks the worker and the deployed release every two minutes while it stays open', () => {
    assert.match(swRegister, /updateViaCache: 'none'/);
    // GitHub Pages caches index.html for ten minutes, so the in-page check has to be
    // faster than that, otherwise a reopened app can keep an old shell far longer.
    assert.match(swRegister, /setInterval\(\(\) => \{[\s\S]*?refreshWorker\(\); checkRelease\(\);[\s\S]*?\}, 2 \* 60 \* 1000\);/);
    assert.doesNotMatch(swRegister, /30 \* 60 \* 1000/);
});

test('the running release is compared with version.json on every load', () => {
    assert.match(swRegister, /fetch\(`version\.json\?t=\$\{Date\.now\(\)\}`, \{ cache: 'no-store' \}\)/);
    // js/telemetry.js declares RELEASE with const (a lexical global, never on window)
    // and it is deferred while this file is not, so the id is read lazily from its tag.
    assert.match(swRegister, /typeof RELEASE === 'string' && RELEASE/);
    assert.match(swRegister, /script\[src\*="telemetry\.js"\]/);
    assert.match(swRegister, /\[?&\]v=\(manzil-\[0-9a-f\]\+\)/);
    // The reload carries the release id, so the fresh shell is a URL the browser
    // never cached; without it the ten-minute HTML cache could serve the old one again.
    assert.match(swRegister, /url\.searchParams\.set\('r', pendingRelease\)/);
    assert.match(swRegister, /location\.replace\(url\.toString\(\)\)/);
    // A page already reloaded into that release must not reload again: the
    // sessionStorage guard and the ?r= marker both stop a reload loop.
    assert.match(swRegister, /deployed === readReloadGuard\(\) \|\| loadedWith === deployed/);
    assert.match(swRegister, /sessionStorage\.setItem\(RELOAD_GUARD_KEY, value\)/);
    // The release marker is stripped from the address bar after the reload.
    assert.match(swRegister, /clean\.searchParams\.delete\('r'\)/);
    assert.match(swRegister, /history\.replaceState\(null, '', clean\.toString\(\)\)/);
    // A failed or missing version.json is "unknown", never a reload.
    assert.match(swRegister, /if \(!deployed \|\| deployed === current\) return;/);
});

test('a new deployment reloads the app automatically instead of offering a card', () => {
    assert.match(swRegister, /let updatePending = false/);
    // Only unsaved typing holds the reload: an open dialog with empty fields is
    // not work the user would lose.
    assert.match(swRegister, /const appIsBusy = \(\) => hasUnsavedFieldValue\(\);/);
    assert.match(swRegister, /updatePending = true;\s*applyPendingUpdate\(\);/);
    // A busy app announces the update instead of silently waiting.
    assert.match(swRegister, /if \(appIsBusy\(\)\) \{\s*setUpdateBar\(/);
    assert.match(swRegister, /reloading = true;[\s\S]*?location\.replace\(url\.toString\(\)\);/);
    assert.match(swRegister, /setInterval\(\(\) => \{ if \(updatePending\) applyPendingUpdate\(\); \}, 5000\)/);
});

test('a pending update is announced immediately and applies itself', () => {
    // No silent wait and no delayed bar: the user hears about every update the
    // moment it is known, and the update lands without any tap.
    assert.ok(!swRegister.includes('UPDATE_BAR_DELAY'), 'no delayed bar: pending updates are announced immediately');
    assert.match(swRegister, /const UPDATE_NOTICE_DELAY = 1500;/);
    assert.match(swRegister, /document\.getElementById\('releaseUpdateBar'\)/);
    assert.match(swRegister, /bar\.classList\.remove\('hidden'\)/);
    // one quiet line, no button: nothing to tap, nothing floating over the content
    assert.doesNotMatch(swRegister, /releaseUpdateButton/);
    assert.doesNotMatch(html, /releaseUpdateButton/);
    assert.match(swRegister, /const UPDATE_TEXT_PENDING = 'فيه تحديث جديد — بنجهزه';/);
    assert.match(swRegister, /const UPDATE_TEXT_DONE = 'تم التحديث';/);
    assert.match(html, /id="releaseUpdateBar" role="status"/);
    assert.match(html, /id="releaseUpdateBarText"/);
    assert.doesNotMatch(html, /id="releaseUpdateBar"[^>]*fixed/);
    assert.doesNotMatch(html, /id="releaseUpdateBar"[^>]*bg-slate-900/);
});

test('the in-app update banner is gone for good', () => {
    // The user dropped the "update available" card; the app updates itself.
    // Nothing may bring the card, its text, its buttons or its palette back.
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    for (const [name, source] of [['js/sw-register.js', swRegister], ['css/style.css', css], ['index.html', html]]) {
        for (const leftover of ['showUpdateCard', 'closeUpdateCard', 'updateDeferred', 'updateCard', '--update-toast', 'تحديث الآن', 'يتوفر تحديث جديد']) {
            assert.ok(!source.includes(leftover), `${name} must not keep the update banner (${leftover})`);
        }
    }
});

test('an unsaved visible field blocks auto-reload even after focus moves away', () => {
    assert.match(swRegister, /document\.querySelectorAll\('input, textarea'\)/);
    assert.match(swRegister, /field\.disabled \|\| field\.readOnly \|\| field\.closest\('\.hidden, \[hidden\]'\)/);
    assert.match(swRegister, /element\.tagName === 'INPUT' && !TEXT_INPUT_TYPES\.includes\(element\.type\)/);
    assert.match(swRegister, /const appIsBusy = \(\) => hasUnsavedFieldValue\(\);/);
});

test('a value the app prefilled by itself never holds an update back', () => {
    // Settings names, month pickers and amounts are filled programmatically;
    // only a trusted input event (real typing) marks a field as unsaved work.
    assert.match(swRegister, /const DIRTY_FLAG = 'manzilDirty';/);
    assert.match(swRegister, /addEventListener\('input', event => \{/);
    assert.match(swRegister, /if \(!event\.isTrusted\) return;/);
    assert.match(swRegister, /field\.dataset\[DIRTY_FLAG\] = '1';/);
    assert.match(swRegister, /if \(element\.dataset\[DIRTY_FLAG\] !== '1'\) return false;/);
});
