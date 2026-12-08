<<<<<<< HEAD
const CACHE_NAME = 'manzil-1f894f3b5b';
=======
const CACHE_NAME = 'manzil-9b9d00ae72';
>>>>>>> 3254cb4 (fix(dark): derive --p-dark-*-soft from the state colour)
const APP_CACHE_PREFIX = 'manzil-';
const APP_SHELL = [
    './',
    './index.html',
    './css/tailwind.css?v=f8ea82433b',
    './fonts/cairo.css?v=aecf0ab114',
    './fonts/noto-kufi-arabic.css?v=6085c0b48e',
    './fonts/noto-kufi-arabic.woff2?v=68d36543dd',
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
<<<<<<< HEAD
    './css/style.css?v=5a6f5d3182',
    './js/sw-register.js?v=912c21a55c',
    './js/reports/core/shared.js?v=46d62e50c9',
    './js/telemetry.js?v=manzil-1f894f3b5b',
    './js/state.js?v=c334cf8185',
    './js/access.js?v=bc8353871d',
=======
    './css/style.css?v=5a6f5d3182',
    './js/sw-register.js?v=912c21a55c',
    './js/reports/core/shared.js?v=46d62e50c9',
    './js/telemetry.js?v=manzil-1f894f3b5b',
    './js/state.js?v=c334cf8185',
    './js/access.js?v=bc8353871d',
>>>>>>> 3254cb4 (fix(dark): derive --p-dark-*-soft from the state colour)
    './js/push.js?v=39a0e20ae4',
    './js/render.js?v=56203382e0',
    './js/crud.js?v=d4c44b3df5',
    './js/notices.js?v=5dfe86568a',
    './js/reports/shared/charts.js?v=25ff8ebac1',
    './js/reports/shared/excel-exporter.js?v=68cce22e32',
    './js/reports/shared/performance.js?v=c569867b58',
    './js/manager-signup.js?v=7654f1ad69',
    './js/owner-reports.js?v=cb3caf4386',
<<<<<<< HEAD
    './js/reports.js?v=manzil-1f894f3b5b',
=======
    './js/reports.js?v=manzil-1f894f3b5b',
>>>>>>> 3254cb4 (fix(dark): derive --p-dark-*-soft from the state colour)
    './js/settings.js?v=8f588c34a6',
    './js/supabase.js?v=4ffe8e3451',
    './js/cashbox.js?v=79c340c33f',
    './js/subscription-rates.js?v=d0576df10c',
    './js/app.js?v=ed6cf8b95f',
    './js/monthly-close.js?v=286df646fb',
    './js/backup.js?v=3965d2c5dd',
<<<<<<< HEAD
    './js/assistant.js?v=manzil-1f894f3b5b',
=======
    './js/assistant.js?v=manzil-1f894f3b5b',
>>>>>>> 3254cb4 (fix(dark): derive --p-dark-*-soft from the state colour)
    './js/assistant-groq.js?v=4e18e54e15',
    './manifest.json?v=b667089741',
    './icons/manzil-logo.webp?v=3b4621ba66',
    './icons/assistant-abbah.webp?v=e5776ac0e6',
    './icons/assistant-abbah-full.webp?v=d4803161ea',
    './icons/icon-192.png?v=08f7588d14',
    './icons/icon-512.png?v=03dba442ff'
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
