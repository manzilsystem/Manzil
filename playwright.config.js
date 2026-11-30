const { defineConfig, devices } = require('@playwright/test');

const port = 8123;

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
    projects: [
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
        }
    ]
});
