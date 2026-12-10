const CACHE_NAME = '__MANZIL_RELEASE__';
const APP_CACHE_PREFIX = 'manzil-';
const APP_SHELL = [
    './',
    './index.html',
    './css/tailwind.css',
    './fonts/cairo.css',
    './fonts/noto-kufi-arabic.css',
    './fonts/noto-kufi-arabic.woff2',
    './fonts/cairo-v400.woff2',
    './fonts/cairo-v600.woff2',
    './fonts/cairo-v700.woff2',
    './fonts/cairo-v900.woff2',
    './fonts/tajawal.css',
    './fonts/tajawal-400-arabic.woff2',
    './fonts/tajawal-400-latin.woff2',
    './fonts/tajawal-500-arabic.woff2',
    './fonts/tajawal-500-latin.woff2',
    './fonts/tajawal-700-arabic.woff2',
    './fonts/tajawal-700-latin.woff2',
    './fonts/tajawal-800-arabic.woff2',
    './fonts/tajawal-800-latin.woff2',
    './fonts/fontawesome/all.min.css',
    './fonts/fontawesome/fa-brands-400.woff2',
    './fonts/fontawesome/fa-regular-400.woff2',
    './fonts/fontawesome/fa-solid-900.woff2',
    './fonts/fontawesome/fa-v4compatibility.woff2',
    './vendor/chart.umd.js',
    './vendor/supabase.js',
    './css/style.css',
    './css/login.css',
    './js/sw-register.js',
    './js/reports/core/shared.js',
    './js/telemetry.js',
    './js/state.js',
    './js/access.js',
    './js/push.js',
    './js/render.js',
    './js/crud.js',
    './js/notices.js',
    './js/reports/shared/charts.js',
    './js/reports/shared/excel-exporter.js',
    './js/reports/shared/performance.js',
    './js/manager-signup.js',
    './js/owner-reports.js',
    './js/reports.js',
    './js/settings.js',
    './js/supabase.js',
    './js/cashbox.js',
    './js/subscription-rates.js',
    './js/app.js',
    './js/monthly-close.js',
    './js/backup.js',
    './js/assistant.js',
    './js/assistant-groq.js',
    './manifest.json',
    './icons/manzil-logo.webp',
    './icons/assistant-abbah.webp',
    './icons/assistant-abbah-full.webp',
    './icons/icon-192.png',
    './icons/icon-512.png'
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
