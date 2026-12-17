const CACHE_NAME = 'manzil-ca16ff14b8';
const APP_CACHE_PREFIX = 'manzil-';
const APP_SHELL = [
    './',
    './index.html',
    './css/tailwind.css?v=fd003e0018',
    './fonts/cairo.css?v=aecf0ab114',
    './fonts/noto-kufi-arabic.css?v=6085c0b48e',
    './fonts/noto-kufi-arabic.woff2?v=68d36543dd',
    './fonts/cairo-v400.woff2?v=01db63ea49',
    './fonts/cairo-v600.woff2?v=5c3c5b28e1',
    './fonts/cairo-v700.woff2?v=d74379269b',
    './fonts/cairo-v900.woff2?v=bb8cb81865',
    './fonts/tajawal.css?v=285844d652',
    './fonts/tajawal-400-arabic.woff2?v=6c9081fd00',
    './fonts/tajawal-400-latin.woff2?v=b081f7bf79',
    './fonts/tajawal-500-arabic.woff2?v=4255019c1c',
    './fonts/tajawal-500-latin.woff2?v=9986de5db8',
    './fonts/tajawal-700-arabic.woff2?v=fa5e723266',
    './fonts/tajawal-700-latin.woff2?v=de8f431c14',
    './fonts/tajawal-800-arabic.woff2?v=5fa525682b',
    './fonts/tajawal-800-latin.woff2?v=0024126200',
    './fonts/fontawesome/all.min.css?v=5022cd8ccb',
    './fonts/fontawesome/fa-brands-400.woff2?v=748332090c',
    './fonts/fontawesome/fa-regular-400.woff2?v=8e7e5ea1b1',
    './fonts/fontawesome/fa-solid-900.woff2?v=7152a6933e',
    './fonts/fontawesome/fa-v4compatibility.woff2?v=694a17c3d9',
    './vendor/chart.umd.js?v=c6d8bdd707',
    './vendor/supabase.js?v=8816af04d9',
    './css/style.css?v=6c8c350380',
    './css/ds-screens.css?v=0000000000',
    './css/login.css?v=b1fa5bdbb5',
    './js/sw-register.js?v=912c21a55c',
    './js/shell-loader.js',
    './js/release-line.js',
    './js/reports/core/shared.js?v=090a54aed4',
    './js/telemetry.js?v=manzil-ca16ff14b8',
    './js/state.js?v=f9aace97fd',
    './js/access.js?v=a13acd7ba4',
    './js/push.js?v=3d34202019',
    './js/render.js?v=33c993f3f6',
    './js/crud.js?v=326abf0dd3',
    './js/notices.js?v=8ecbe1f2ae',
    './js/reports/shared/charts.js?v=25ff8ebac1',
    './js/reports/shared/excel-exporter.js?v=acbbb9b1c1',
    './js/reports/shared/performance.js?v=c569867b58',
    './js/manager-signup.js?v=7654f1ad69',
    './js/owner-reports.js?v=f8c526a193',
    './js/reports.js?v=manzil-ca16ff14b8',
    './js/settings.js?v=1bd761d519',
    './js/supabase.js?v=3d00e11c3a',
    './js/cashbox.js?v=4f43b2f868',
    './js/subscription-rates.js?v=d0576df10c',
    './js/app.js?v=ec7ad00cd3',
    './js/monthly-close.js?v=286df646fb',
    './js/backup.js?v=3965d2c5dd',
    './js/assistant.js?v=manzil-ca16ff14b8',
    './js/assistant-groq.js?v=4e18e54e15',
    './manifest.json?v=b667089741',
    './icons/manzil-logo.webp?v=3b4621ba66',
    './icons/assistant-abbah.webp?v=e5776ac0e6',
    './icons/assistant-abbah-full.webp?v=d4803161ea',
    './icons/icon-192.png?v=08f7588d14',
    './icons/icon-512.png?v=03dba442ff'
];

// حزمة تصدير PDF (946KB) مش على مسار أول رسمة، فمش بتتحط مع الشيل: بتتحضّر في الـinstall
// كمجموعة منفصلة، وبتتخطّى على اتصال بطيء أو Save-Data عشان ما تكلّفش المستخدم بيانات في أول
// فتح. لو اتخطّت، أول تصدير بيجيبها بمسارها المُبصَّم (?v=) والفرع تحت بيخزّنها وقتها، فالكاش
// بيلحقها من أول استخدام.
const OPTIONAL_SHELL = [
    './vendor/html2pdf.bundle.min.js'
];

/** اتصال بطيء أو Save-Data: المجموعة الاختيارية ما بتتحمّلش في الـinstall. */
function shellWorthPreloading() {
    const connection = self.navigator && (self.navigator.connection || self.navigator.mozConnection || self.navigator.webkitConnection);
    if (!connection) return true;
    if (connection.saveData) return false;
    return !/^(slow-2g|2g|3g)$/.test(String(connection.effectiveType || ''));
}

/** تخزين مجموعة روابط؛ الأصل الواحد الغائب ما بيفشّلش التثبيت كله. */
function cacheShellAssets(cache, urls, cacheMode) {
    return Promise.all(urls.map(url => fetch(url, { cache: cacheMode })
        .then(response => (response.ok ? cache.put(url, response) : undefined))
        .catch(() => undefined)));
}

self.addEventListener('install', event => {
    // Atomic pre-caching aborts the whole install when a single asset 404s,
    // which silently pins clients to the previous release. Store what is
    // reachable and let the next update retry the rest.
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cacheShellAssets(cache, APP_SHELL, 'reload')
                .then(() => (shellWorthPreloading() ? cacheShellAssets(cache, OPTIONAL_SHELL, 'default') : undefined)))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys
                .filter(key => key.startsWith(APP_CACHE_PREFIX) && key !== CACHE_NAME)
                .map(key => caches.delete(key))))
        .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);

    // CRITICAL FIX: Pass through ALL cross-origin requests directly.
    // This prevents Service Worker from interfering with CDN font loads
    // (for example the Supabase API and push endpoints).
    // Without this, the fetch handler would intercept and potentially fail
    // on cross-origin requests due to CORS issues.
    if (url.origin !== self.location.origin) {
        event.respondWith(fetch(request));
        return;
    }

    if (request.mode === 'navigate') {
        // GitHub Pages serves HTML with max-age=600; revalidate so a release is
        // visible on the next open instead of after the browser's cache expires.
        // A navigation request cannot be cloned into a new Request — its mode is
        // "navigate" and the constructor rejects that — so the fetch is rebuilt
        // from the URL. Passing the navigation through unchanged left the
        // browser's own ten-minute copy of the shell in charge.
        const revalidated = () => {
            try {
                return fetch(new Request(request.url, {
                    cache: 'reload',
                    credentials: 'same-origin',
                    redirect: 'follow'
                }));
            } catch (error) {
                return fetch(request);
            }
        };
        event.respondWith(
            revalidated().then(response => {
                if (response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
                }
                return response;
            }).catch(() => caches.match(request).then(cached => cached || caches.match('./index.html')))
        );
        return;
    }

    // Content-hashed assets carry a "?v=" token that changes whenever the file
    // changes, so a URL that is cached is cached for good — but that only holds
    // while the running shell is the one that asked for it. A shell that just
    // moved to a new release asks for new tokens, and a worker still on the old
    // cache must fetch them instead of answering from a stale entry. Network
    // first, cache only when the network fails (offline), which keeps the app
    // working with no connection and never pairs a new shell with old files.
    if (url.searchParams.has('v')) {
        event.respondWith(
            fetch(request).then(response => {
                if (response.ok && response.type === 'basic') {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
                }
                return response;
            }).catch(() => caches.match(request))
        );
        return;
    }

    event.respondWith(
        fetch(new Request(request, { cache: 'no-cache' })).then(response => {
            if (response.ok && response.type === 'basic') {
                const copy = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
            }
            return response;
        }).catch(() => caches.match(request))
    );
});

// Web Push handlers (push, notificationclick) live in their own file.
importScripts('./js/push-sw.js');
