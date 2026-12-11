const { defineConfig, devices } = require('@playwright/test');

const port = 8123;

// Opt-in cross-browser run (CROSS_BROWSER=1): Firefox and WebKit run only the shell and settings
// specs. Firefox also runs the narrow sign-in footer spec, the engine that pushed the release
// line past a 320px screen edge. They are absent from the default config so the required Chromium
// shards are unchanged.
const crossBrowser = process.env.CROSS_BROWSER === '1';
const crossBrowserProjects = crossBrowser ? [
    { name: 'firefox', testMatch: /(smoke|settings|auth-foot-narrow|auth-footer-flow)\.spec\.js$/, timeout: 60_000, use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit', testMatch: /(smoke|settings)\.spec\.js$/, timeout: 60_000, use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } }
] : [];

module.exports = defineConfig({
    testDir: './e2e',
    timeout: 30_000,
    expect: { timeout: 5_000 },
    fullyParallel: true,
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['list'], ['github']] : 'list',
    use: {
        baseURL: `http://127.0.0.1:${port}`,
        trace: 'retain-on-failure',
        serviceWorkers: 'allow',
        // The app reads dates in Africa/Cairo; the tests read the browser clock. Pin both to the same zone.
        timezoneId: 'Africa/Cairo'
    },
    webServer: {
        command: 'node e2e/serve.cjs',
        url: `http://127.0.0.1:${port}/index.html`,
        reuseExistingServer: !process.env.CI,
        timeout: 30_000
    },
    projects: crossBrowser ? crossBrowserProjects : [
        {
            name: 'desktop',
            use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }
        },
        {
            name: 'mobile',
            use: { ...devices['Pixel 5'] }
        },
        // Mid-width layouts (small tablets, 13-inch laptops). They run only the
        // viewport layout spec so the full suite does not triple.
        {
            name: 'viewport-1024',
            testMatch: /viewport-layout\.spec\.js$/,
            use: { ...devices['Desktop Chrome'], viewport: { width: 1024, height: 768 } }
        },
        {
            name: 'viewport-1280',
            testMatch: /viewport-layout\.spec\.js$/,
            use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } }
        },
        // المقاسين اللي كانوا ناقصين: موبايل صغير ٣٢٠ وتابلت ٧٦٨. بيشغّلوا
        // سبيك المقاس الضيق بس، فالتابات الستة والمودالات بتتغطى من غير ما السويت كله يتضاعف.
        {
            name: 'narrow-320',
            testMatch: /narrow-width\.spec\.js$/,
            use: { ...devices['Desktop Chrome'], viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }
        },
        {
            name: 'tablet-768',
            testMatch: /narrow-width\.spec\.js$/,
            use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 }, hasTouch: true }
        },
        // Wide desktop monitors. Only the wide-viewport spec runs here, so the rest of
        // the suite does not triple; the content column has a cap and must hold it.
        {
            name: 'wide-1920',
            testMatch: /wide-viewport\.spec\.js$/,
            use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } }
        },
        {
            name: 'wide-2560',
            testMatch: /wide-viewport\.spec\.js$/,
            use: { ...devices['Desktop Chrome'], viewport: { width: 2560, height: 1440 } }
        },
        {
            name: 'wide-3840',
            testMatch: /wide-viewport\.spec\.js$/,
            use: { ...devices['Desktop Chrome'], viewport: { width: 3840, height: 2160 } }
        }
    ]
});
