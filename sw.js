const CACHE_NAME = 'manzil-2969a2df49';
const APP_CACHE_PREFIX = 'manzil-';
const APP_SHELL = [
    './',
    './index.html',
    './css/tailwind.css?v=e4de00877b',
    './fonts/cairo.css?v=aecf0ab114',
    './fonts/cairo-v400.woff2?v=01db63ea49',
    './fonts/cairo-v600.woff2?v=5c3c5b28e1',
    './fonts/cairo-v700.woff2?v=d74379269b',
    './fonts/cairo-v900.woff2?v=bb8cb81865',
    './fonts/fontawesome/all.min.css?v=5022cd8ccb',
    './fonts/fontawesome/fa-brands-400.woff2?v=748332090c',
    './fonts/fontawesome/fa-regular-400.woff2?v=8e7e5ea1b1',
    './fonts/fontawesome/fa-solid-900.woff2?v=7152a6933e',
    './fonts/fontawesome/fa-v4compatibility.woff2?v=694a17c3d9',
    './vendor/chart.umd.js?v=c6d8bdd707',
    './vendor/supabase.js?v=8816af04d9',
    './css/style.css?v=f86f9bbc81',
    './js/sw-register.js?v=e21c16c4b8',
    './js/telemetry.js?v=manzil-2969a2df49',
    './js/state.js?v=77d385bdc8',
    './js/access.js?v=97707f27ff',
    './js/push.js?v=39a0e20ae4',
    './js/render.js?v=b7f5afb44d',
    './js/crud.js?v=0cd5c15823',
    './js/notices.js?v=9d6cbef827',
    './js/reports/shared/charts.js?v=474cb03158',
    './js/reports/shared/excel-exporter.js?v=68cce22e32',
    './js/reports/shared/performance.js?v=c569867b58',
    './js/manager-signup.js?v=da6cf75611',
    './js/owner-reports.js?v=d9a4699996',
    './js/assistant-fab.js?v=9ef655d618',
    './js/reports.js?v=993ea76815',
    './js/settings.js?v=193964501f',
    './js/supabase.js?v=544d25c559',
    './js/cashbox.js?v=7f5f7d11e7',
    './js/subscription-rates.js?v=d0576df10c',
    './js/app.js?v=a9a51170e2',
    './js/monthly-close.js?v=3a257426d4',
    './js/backup.js?v=fc11c412f1',
    './js/assistant.js?v=9968bd976b',
    './js/assistant-voice.js?v=5700c22048',
    './js/assistant-groq.js?v=1e2f9be9dc',
    './manifest.json?v=9e25a5b308',
    './icons/manzil-logo.png?v=94bfc1bbdb',
    './icons/assistant-abbah.webp?v=e5776ac0e6',
    './icons/assistant-abbah-full.webp?v=d4803161ea',
    './icons/icon-192.png?v=08f7588d14',
    './icons/icon-512.png?v=6f81b225e9'
];

self.addEventListener('install', event => {
    // Atomic pre-caching aborts the whole install when a single asset 404s,
    // which silently pins clients to the previous release. Store what is
    // reachable and let the next update retry the rest.
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => Promise.all(APP_SHELL.map(url => fetch(url, { cache: 'reload' })
                .then(response => (response.ok ? cache.put(url, response) : undefined))
                .catch(() => undefined))))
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
        // GitHub Pages serves HTML with a short max-age; revalidate so a release
        // is visible on the next open instead of after the HTTP cache expires.
        event.respondWith(
            fetch(new Request(request, { cache: 'no-cache' })).then(response => {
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
    // changes, which makes them immutable: the cached copy is always the newest
    // build for that URL, so it can be served without touching the network.
    if (url.searchParams.has('v')) {
        event.respondWith(
            caches.match(request).then(cached => cached || fetch(request).then(response => {
                if (response.ok && response.type === 'basic') {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
                }
                return response;
            }).catch(() => caches.match(request)))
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
