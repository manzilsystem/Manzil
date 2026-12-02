const CACHE_NAME = 'manzil-8aa352347d';
const APP_CACHE_PREFIX = 'manzil-';
const APP_SHELL = [
    './',
    './index.html',
    './css/tailwind.css?v=a6ea0616ad',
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
    './css/style.css?v=fb0943bf49',
    './js/sw-register.js?v=d41a126d13',
    './js/telemetry.js?v=manzil-8aa352347d',
    './js/state.js?v=2aec133591',
    './js/access.js?v=78a66732d6',
    './js/push.js?v=6aa1f4ed63',
    './js/render.js?v=20d467f860',
    './js/crud.js?v=2c3c1ae8bc',
    './js/notices.js?v=6a9ec3f4bc',
    './js/reports.js?v=b09a4ae6aa',
    './js/settings.js?v=f5daceeb3d',
    './js/supabase.js?v=6960c0dcac',
    './js/cashbox.js?v=e0392114d0',
    './js/subscription-rates.js?v=d0576df10c',
    './js/app.js?v=709e6e0032',
    './js/monthly-close.js?v=39d91bd511',
    './js/backup.js?v=b4d7953ec9',
    './js/assistant.js?v=cd9f6563fd',
    './js/assistant-voice.js?v=5700c22048',
    './js/assistant-groq.js?v=1e2f9be9dc',
    './manifest.json?v=3f552df72d',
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
