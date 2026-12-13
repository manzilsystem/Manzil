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
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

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
    const navigateBranch = sw.slice(sw.indexOf("request.mode === 'navigate'"), sw.indexOf("url.searchParams.has('v')"));
    assert.ok(navigateBranch.length > 100, 'the navigate branch must exist');
    // A navigation request cannot be cloned into a new Request (its mode is
    // "navigate"), so the revalidating fetch is rebuilt from the URL. The old
    // `new Request(request, ...)` form threw, which handed the navigation back to
    // the browser's own ten-minute copy of the shell.
    assert.doesNotMatch(navigateBranch, /new Request\(request,/);
    assert.match(navigateBranch, /fetch\(new Request\(request\.url, \{/);
    assert.match(navigateBranch, /cache: 'reload'/);
    assert.match(navigateBranch, /caches\.match\('\.\/index\.html'\)/);
});

test('content-hashed assets are cached immutably and served without revalidating', () => {
    assert.match(sw, /if \(url\.searchParams\.has\('v'\)\)/);
    assert.match(sw, /caches\.match\(request\)\.then\(cached => cached \|\| fetch\(request\)/);
});

test('the page re-checks the worker and the deployed release every minute while it stays open', () => {
    assert.match(swRegister, /updateViaCache: 'none'/);
    // The host's CDN holds index.html, sw.js and version.json for up to ten
    // minutes, so the in-page check is what decides how long a user keeps seeing
    // the previous release; one minute keeps that window as short as it can be.
    assert.match(swRegister, /setInterval\(\(\) => \{[\s\S]*?refreshWorker\(\); checkRelease\(\);[\s\S]*?\}, 60 \* 1000\);/);
    assert.doesNotMatch(swRegister, /30 \* 60 \* 1000/);
    assert.doesNotMatch(swRegister, /2 \* 60 \* 1000/);
});

test('the running release is compared with version.json on every load', () => {
    assert.match(swRegister, /fetch\(`version\.json\?t=\$\{Date\.now\(\)\}`, \{ cache: 'no-store' \}\)/);
    // js/telemetry.js declares RELEASE with const (a lexical global, never on window)
    // and it is deferred while this file is not, so the id is read lazily from its tag.
    assert.match(swRegister, /typeof RELEASE === 'string' && RELEASE/);
    assert.match(swRegister, /script\[src\*="telemetry\.js"\]/);
    assert.match(swRegister, /\[?&\]v=\(manzil-\[0-9a-f\]\+\)/);
    // The reload carries the release id, so the browser's own copy of the shell
    // cannot answer it; the attempt number makes every retry a distinct URL.
    assert.match(swRegister, /url\.searchParams\.set\('r', pendingRelease\)/);
    assert.match(swRegister, /url\.searchParams\.set\('n', String\(attempt\)\)/);
    assert.match(swRegister, /location\.replace\(url\.toString\(\)\)/);
    // A reload that lands inside the host's ten-minute cache window comes back on
    // the previous shell. It is retried on a fixed interval, a bounded number of
    // times, instead of being abandoned until the tab is closed.
    assert.match(swRegister, /const RELOAD_TRIES = 10;/);
    assert.match(swRegister, /const RELOAD_RETRY_MS = 90 \* 1000;/);
    assert.match(swRegister, /if \(pendingRelease && readReloadGuard\(\) === pendingRelease\)/);
    assert.match(swRegister, /if \(readStoredNumber\(RELOAD_TRIES_KEY\) >= RELOAD_TRIES\)/);
    assert.match(swRegister, /sessionStorage\.setItem\(RELOAD_GUARD_KEY, value\)/);
    // The retries are spent once the page is on the deployed release.
    assert.match(swRegister, /if \(deployed === current\) \{[\s\S]*?clearReloadAttempts\(\);/);
    // The release markers are stripped from the address bar after the reload.
    assert.match(swRegister, /clean\.searchParams\.delete\('r'\)/);
    assert.match(swRegister, /clean\.searchParams\.delete\('n'\)/);
    assert.match(swRegister, /history\.replaceState\(null, '', clean\.toString\(\)\)/);
    // A failed or missing version.json is "unknown", never a reload.
    assert.match(swRegister, /if \(!deployed\) return;/);
});

test('a new deployment offers the update instead of reloading the open app', () => {
    assert.match(swRegister, /let updatePending = false/);
    // The reload drops the session the user is working in, so it is the user's
    // decision: the line offers the release and its one button takes it.
    assert.match(swRegister, /let updateAccepted = false;/);
    assert.match(swRegister, /const button = event\.target instanceof Element \? event\.target\.closest\('#releaseUpdateButton'\) : null;/);
    assert.match(swRegister, /updateAccepted = true;/);
    assert.match(swRegister, /if \(!updateAccepted && !onSignInScreen\(\)\) return;/);
    // Nothing the user is in the middle of is cut off: unsaved typing, an open
    // form and a save that has not come back yet all hold the reload back.
    assert.match(swRegister, /const appIsBusy = \(\) => hasUnsavedFieldValue\(\) \|\| writesInFlight > 0 \|\| openFormHasContent\(\);/);
    assert.match(swRegister, /let writesInFlight = 0;/);
    assert.match(swRegister, /if \(method === 'GET' \|\| method === 'HEAD'\) return nativeFetch\(\.\.\.args\);/);
    assert.match(swRegister, /const GATE_DIALOG_IDS = \['pinLockModal'\];/);
    assert.match(swRegister, /updatePending = true;\s*applyPendingUpdate\(\);/);
    // A busy app still hears about the update, and keeps its work.
    assert.match(swRegister, /if \(appIsBusy\(\)\) return;/);
    assert.match(swRegister, /reloading = true;[\s\S]*?location\.replace\(url\.toString\(\)\);/);
    assert.match(swRegister, /setInterval\(\(\) => \{ if \(updatePending\) applyPendingUpdate\(\); \}, 5000\)/);
});

test('the sign-in screen is the one screen that takes the update by itself', () => {
    // No session and nothing typed into it, so the reload costs the user nothing.
    assert.match(swRegister, /const onSignInScreen = \(\) => \{/);
    assert.match(swRegister, /document\.body\.classList\.contains\('session-locked'\)/);
    assert.match(swRegister, /const lock = document\.getElementById\('pinLockModal'\);/);
    assert.match(swRegister, /return Boolean\(lock && !lock\.classList\.contains\('hidden'\)\);/);
    // A save that has not landed still holds it back, even there.
    assert.match(swRegister, /if \(appIsBusy\(\)\) return;/);
});

test('a pending update is announced at once with the one button that takes it', () => {
    // No silent wait and no delayed bar: the user hears about every release the
    // moment it is known, and decides when to move to it.
    assert.ok(!swRegister.includes('UPDATE_BAR_DELAY'), 'no delayed bar: pending updates are announced immediately');
    assert.match(swRegister, /const UPDATE_NOTICE_DELAY = 1500;/);
    assert.match(swRegister, /document\.getElementById\('releaseUpdateBar'\)/);
    assert.match(swRegister, /bar\.classList\.remove\('hidden'\)/);
    assert.match(swRegister, /const UPDATE_TEXT_READY = 'فيه نسخة جديدة، حدّث لما تخلص';/);
    assert.match(swRegister, /const UPDATE_TEXT_DONE = 'تم التحديث';/);
    // One quiet line in the page flow, carrying one button.
    assert.match(html, /id="releaseUpdateBar" role="status"/);
    assert.match(html, /id="releaseUpdateBarText"/);
    assert.match(html, /<button type="button" id="releaseUpdateButton"/);
    assert.match(html, /id="releaseUpdateBarText">فيه نسخة جديدة، حدّث لما تخلص</);
    assert.doesNotMatch(html, /id="releaseUpdateBar"[^>]*fixed/);
    assert.doesNotMatch(html, /id="releaseUpdateBar"[^>]*bg-slate-900/);
    // The offer goes away with its button once the page is on the new release.
    assert.match(css, /\.release-update-bar\.is-done \.release-update-bar-button \{ display: none; \}/);
});

test('the in-app update banner is gone for good', () => {
    // The user dropped the "update available" card; the app updates itself.
    // Nothing may bring the card, its text, its buttons or its palette back.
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
    assert.match(swRegister, /const appIsBusy = \(\) => hasUnsavedFieldValue\(\)/);
});

test('an open form or a save in flight also holds the automatic reload back', () => {
    // A payment sheet the app prefilled is still work one tap from being lost.
    assert.match(swRegister, /document\.querySelectorAll\('\[role="dialog"\], \[role="alertdialog"\]'\)/);
    assert.match(swRegister, /if \(dialog\.classList\.contains\('hidden'\) \|\| dialog\.closest\('\.hidden, \[hidden\]'\)\) return false;/);
    // The PIN lock is the way in, not a form being filled.
    assert.match(swRegister, /if \(GATE_DIALOG_IDS\.includes\(dialog\.id\)\) return false;/);
    // Every write goes through window.fetch, so a request in flight is visible.
    assert.match(swRegister, /window\.fetch = \(\.\.\.args\) => \{/);
    assert.match(swRegister, /return nativeFetch\(\.\.\.args\)\.finally\(\(\) => \{ writesInFlight -= 1; \}\);/);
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
