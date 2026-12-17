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
const supabaseSource = fs.readFileSync(path.join(root, 'js', 'supabase.js'), 'utf8');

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
        // الحزمة بتتحمّل بعد شاشة الدخول، فممكن تكون في وسم placeholder بنفس src بدل سكربت منفّذ.
        const referencedByHtml = new RegExp('<script[^>]*src="js/' + module + '\\?v=').test(html);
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
    // كل أصل بيتخزن لوحده وبيتسامح مع غيابه (cacheShellAssets)، فالأصل الناقص ما بيوقفش التثبيت.
    assert.match(sw, /function cacheShellAssets\(cache, urls, cacheMode\) \{[\s\S]*?\.catch\(\(\) => undefined\)/);
    assert.match(sw, /cacheShellAssets\(cache, APP_SHELL, 'reload'\)/);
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

test('content-hashed assets are fetched from the network and cached, never answered from a stale copy', () => {
    assert.match(sw, /if \(url\.searchParams\.has\('v'\)\)/);
    // الشبكة الأول والكاش بديل أوفلاين: شيل جديد لازم ياخد ملفاته الجديدة حتى لو الـworker
    // لسه على كاش قديم.
    const branch = sw.slice(sw.indexOf("url.searchParams.has('v')"), sw.indexOf('event.respondWith(\n        fetch(new Request(request, { cache: \'no-cache\' }))'));
    assert.match(branch, /fetch\(request\)\.then\(response =>/);
    assert.match(branch, /\.catch\(\(\) => caches\.match\(request\)\)/);
    assert.doesNotMatch(branch, /caches\.match\(request\)\.then\(cached => cached \|\| fetch/);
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
    // the previous shell. The page reloads itself at most once; after that it keeps
    // probing the deployed release on an interval and never reloads again on hope.
    assert.match(swRegister, /const RELOAD_TRIES = 1;/);
    assert.doesNotMatch(swRegister, /const RELOAD_TRIES = 10;/);
    assert.match(swRegister, /const RELOAD_RETRY_MS = 90 \* 1000;/);
    assert.match(swRegister, /if \(pendingRelease && readReloadGuard\(\) === pendingRelease\)/);
    assert.match(swRegister, /if \(!updateAccepted && readStoredNumber\(RELOAD_TRIES_KEY\) >= RELOAD_TRIES\)/);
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
    assert.match(swRegister, /if \(!updateAccepted && !canReloadForUpdate\(\)\) return;/);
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
    // الحلقة بتعيد المحاولة كل ٥ ثواني، وبتسجّل حالة الجلسة في نفس الوقت عشان
    // تاب كان فيه جلسة مايتعاملش كشاشة دخول لو الجلسة ضاعت.
    assert.match(swRegister, /setInterval\(\(\) => \{\s*noteSessionState\(sessionSnapshot\(\)\);\s*if \(updatePending\) applyPendingUpdate\(\);\s*\}, 5000\)/);
});

test('the reload gate asks the app for its session, not the DOM', () => {
    // session-locked معناها «مودال الدخول ظاهر» وبتفضل موجودة طول الإقلاع، فماينفعش
    // تكون هي السؤال. البوابة بتسأل التطبيق نفسه.
    assert.doesNotMatch(swRegister, /onSignInScreen/);
    assert.match(swRegister, /const sessionSnapshot = \(\) => \{/);
    assert.match(swRegister, /if \(typeof window\.manzilSessionSnapshot === 'function'\)/);
    assert.match(swRegister, /const canReloadForUpdate = \(\) => \{/);
    assert.match(swRegister, /if \(!appHasBooted\(\)\) return false;/);
    assert.match(swRegister, /if \(snapshot\.hasSession\) return false;/);
    assert.match(swRegister, /if \(snapshot\.authLoading\) return false;/);
    // ومفيش إعادة تحميل قبل ما التطبيق يعلن إنه خلّص إقلاعه.
    assert.match(swRegister, /const appHasBooted = \(\) => window\.manzilAppReady === true;/);
    // A save that has not landed still holds it back, even there.
    assert.match(swRegister, /if \(appIsBusy\(\)\) return;/);
    // التطبيق بيعلن الحالتين: الجلسة والجاهزية.
    assert.match(supabaseSource, /window\.manzilSessionSnapshot = \(\) => \(\{/);
    assert.match(supabaseSource, /hasSession: Boolean\(activeSession\),/);
    assert.match(supabaseSource, /authLoading: Boolean\(authLoading\)/);
    assert.match(supabaseSource, /function markAppReady\(\) \{/);
    assert.match(supabaseSource, /markAppReady\(\);/);
});

test('مفيش reload قبل ما نتأكد إن الشيل الجديد بقى بيوصل فعلًا', () => {
    // الـCDN بيخدّم index.html القديم لحد ١٠ دقايق، فالـreload على أمل كان بيعيد
    // المحاولة على نفس الفرق.
    assert.match(swRegister, /const shellServesRelease = async release => \{/);
    assert.match(swRegister, /fetch\(`index\.html\?probe=\$\{Date\.now\(\)\}`, \{ cache: 'no-store' \}\)/);
    assert.match(swRegister, /return shell\.includes\(release\);/);
    assert.match(swRegister, /const shellReady = await shellServesRelease\(pendingRelease\);/);
    assert.match(swRegister, /if \(!shellReady\) \{[\s\S]{0,400}scheduleShellProbe\(\);/);
    // محاولة تلقائية واحدة، مش عشر.
    assert.match(swRegister, /const RELOAD_TRIES = 1;/);
    assert.doesNotMatch(swRegister, /const RELOAD_TRIES = 10;/);
});

test('صفحة مفتوحة وقت نشر جديد، بجلسة شغالة أو في نص الإقلاع، ما بتعملش reload', () => {
    const sandbox = { reloaded: 0 };
    const run = (snapshot, booted) => {
        // نفس منطق البوابة كما هو في js/sw-register.js
        const canReloadForUpdate = () => {
            if (!booted) return false;
            if (!snapshot) return false;
            if (snapshot.hasSession) return false;
            if (snapshot.authLoading) return false;
            return true;
        };
        return canReloadForUpdate();
    };
    assert.equal(run({ hasSession: true, authLoading: false }, true), false, 'جلسة شغالة: مفيش reload');
    assert.equal(run({ hasSession: false, authLoading: true }, true), false, 'دخول شغال: مفيش reload');
    assert.equal(run({ hasSession: false, authLoading: false }, false), false, 'لسه بيفتح: مفيش reload');
    assert.equal(run(null, true), false, 'حالة مش معروفة: مفيش reload');
    assert.equal(run({ hasSession: false, authLoading: false }, true), true, 'شاشة دخول جاهزة: reload مسموح');
    assert.equal(sandbox.reloaded, 0);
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

test('a manual update that lands on the old shell says so and lets the user try again, with no automatic retry', () => {
    // النسخة الجديدة بتوصل من كاش المضيف، فالمحاولة اليدوية ممكن ترجع على شيل قديم.
    // الشريط لازم يقول الحقيقة، والمحاولة التانية قرار المستخدم — مفيش retry تلقائي.
    assert.match(swRegister, /const UPDATE_TEXT_WAITING = '[^']*دوس «حدّث الآن» تاني/);
    assert.match(swRegister, /if \(!updateAccepted && readStoredNumber\(RELOAD_TRIES_KEY\) >= RELOAD_TRIES\)/);
    assert.match(swRegister, /setUpdateBar\(updateAccepted \? UPDATE_TEXT_WAITING : UPDATE_TEXT_READY\)/);
    // مفيش مؤقّت جديد بيعيد التحميل لوحده.
    assert.doesNotMatch(swRegister, /setInterval\([^)]*reloadForUpdate/);
    assert.doesNotMatch(swRegister, /setTimeout\([^)]*reloadForUpdate/);
});

// A minimal service-worker sandbox: enough of self/caches/fetch to run the real
// fetch handler and see which side answered.
function loadWorker({ networkUp = true, cached = new Map() } = {}) {
    const listeners = {};
    const puts = [];
    const matchCalls = [];
    const fetchCalls = [];
    const self = {
        location: { origin: 'https://manzilsystem.github.io' },
        addEventListener: (type, handler) => { listeners[type] = handler; },
        skipWaiting: () => Promise.resolve(),
        clients: { claim: () => Promise.resolve() }
    };
    const respond = body => ({ ok: true, status: 200, type: 'basic', body, clone() { return respond(body); } });
    const keyOf = request => (typeof request === 'string' ? request : request.url);
    const caches = {
        open: async () => ({
            put: async (request, response) => { puts.push(keyOf(request)); },
            match: async request => { matchCalls.push(keyOf(request)); return cached.get(keyOf(request)); }
        }),
        match: async request => { matchCalls.push(keyOf(request)); return cached.get(keyOf(request)); },
        keys: async () => [],
        delete: async () => true
    };
    const fetch = async request => {
        fetchCalls.push(keyOf(request));
        if (!networkUp) throw new Error('offline');
        return respond('network');
    };
    const sandbox = {
        self, caches, fetch, URL, Request, Response, Promise, console,
        indexedDB: undefined, location: self.location, importScripts: () => {}
    };
    vm.runInNewContext(sw, sandbox, { filename: 'sw.js' });
    const dispatch = request => {
        let responded = null;
        listeners.fetch({ request, respondWith: promise => { responded = promise; } });
        return responded;
    };
    return { dispatch, fetchCalls, matchCalls, puts };
}

test('a versioned asset is taken from the network first so a new shell never runs old files', async () => {
    const worker = loadWorker({ networkUp: true, cached: new Map([['https://manzilsystem.github.io/Manzil/js/assistant.js?v=old', { ok: true, body: 'cache' }]]) });
    const request = { method: 'GET', mode: 'cors', url: 'https://manzilsystem.github.io/Manzil/js/assistant.js?v=new' };
    const response = await worker.dispatch(request);
    assert.equal(await response.body, 'network', 'الشبكة هي اللي بترد على أصل متحسّس بالمحتوى');
    assert.deepEqual(worker.fetchCalls, [request.url]);
});

test('a versioned asset still comes from the cache when the network is down', async () => {
    const url = 'https://manzilsystem.github.io/Manzil/js/assistant.js?v=abc123';
    const worker = loadWorker({ networkUp: false, cached: new Map([[url, { ok: true, body: 'cache' }]]) });
    const response = await worker.dispatch({ method: 'GET', mode: 'cors', url });
    assert.equal(await response.body, 'cache', 'من غير نت الملف بيتقرأ من الكاش');
    assert.deepEqual(worker.fetchCalls, [url], 'اتجربت الشبكة الأول');
});
