const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
assert.ok(meta, 'index.html must define a Content-Security-Policy meta tag');

const directives = new Map(
    meta[1].split(';')
        .map(part => part.trim().split(/\s+/))
        .filter(parts => parts[0])
        .map(parts => [parts[0], parts.slice(1)])
);

const tokens = name => directives.get(name) || [];

test('CSP is declared before any script or stylesheet is loaded', () => {
    const cspIndex = html.indexOf('Content-Security-Policy');
    assert.ok(cspIndex > -1);
    assert.ok(cspIndex < html.indexOf('<script'), 'CSP must precede the first script');
    assert.ok(cspIndex < html.indexOf('<link rel="stylesheet"'), 'CSP must precede the first stylesheet');
});

test('CSP blocks plugins, framing, base hijacking and cross-origin forms', () => {
    assert.deepEqual(tokens('default-src'), ["'self'"]);
    assert.deepEqual(tokens('object-src'), ["'none'"]);
    assert.deepEqual(tokens('frame-src'), ["'none'"]);
    assert.deepEqual(tokens('base-uri'), ["'self'"]);
    assert.deepEqual(tokens('form-action'), ["'self'"]);
    assert.deepEqual(tokens('worker-src'), ["'self'"]);
});

test('CSP allows in-memory Groq audio but no new network origins', () => {
    assert.deepEqual([...tokens('media-src')].sort(), ["'self'", 'blob:'].sort());
    assert.ok(!tokens('media-src').some(token => token.startsWith('http')));
});

test('Cairo is self-hosted: local @font-face files, precached, and no Google Fonts origin allowed', () => {
    const fontsDir = path.join(root, 'fonts');
    const cairoCss = fs.readFileSync(path.join(fontsDir, 'cairo.css'), 'utf8');
    const faces = cairoCss.match(/@font-face\s*{[^}]*}/g) || [];
    assert.deepEqual(faces.map(f => f.match(/font-weight:\s*(\d+)/)[1]), ['400', '600', '700', '900']);
    for (const face of faces) {
        const url = face.match(/url\('\.\/([^'?]+)/)[1];
        assert.ok(!/^https?:/.test(url), 'font source must be a relative file');
        assert.ok(fs.statSync(path.join(fontsDir, url)).size > 10000, `${url} must exist and not be empty`);
    }
    assert.ok(!/https?:\/\//.test(cairoCss), 'cairo.css must not reference a remote URL');
    assert.match(html, /<link rel="stylesheet" href="fonts\/cairo\.css/);
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    for (const name of ['cairo.css', 'cairo-v400.woff2', 'cairo-v600.woff2', 'cairo-v700.woff2', 'cairo-v900.woff2']) {
        assert.ok(sw.includes(`./fonts/${name}`), `${name} must be precached for offline use`);
    }
    for (const directive of ['style-src', 'font-src']) {
        assert.ok(!tokens(directive).some(t => /googleapis|gstatic/.test(t)), `${directive} must not allow Google Fonts`);
    }
});

test('CSP allows only the CDNs and Supabase origins the app actually uses', () => {
    // Tailwind is built locally via PostCSS and JS libraries are self-hosted.
    assert.ok(!tokens('script-src').includes('https://cdn.tailwindcss.com'));
    assert.ok(!tokens('script-src').includes('https://cdn.jsdelivr.net'));
    assert.ok(!tokens('style-src').includes('https://cdnjs.cloudflare.com'), 'Font Awesome is self-hosted');
    assert.ok(!tokens('font-src').includes('https://cdnjs.cloudflare.com'), 'Font Awesome is self-hosted');
    assert.ok(tokens('connect-src').includes('https://musvcrkljccubwbcrtjs.supabase.co'));
    assert.ok(tokens('connect-src').includes('wss://musvcrkljccubwbcrtjs.supabase.co'));
    assert.ok(!tokens('connect-src').includes('https://raw.githubusercontent.com'));
    assert.ok(!tokens('connect-src').includes('https://huggingface.co'));
});

test('connect-src is restricted to same-origin and the configured Supabase project', () => {
    const supabaseSource = fs.readFileSync(path.join(root, 'js', 'supabase.js'), 'utf8');
    const configured = /const SUPABASE_URL = '([^']+)'/.exec(supabaseSource);
    assert.ok(configured, 'the Supabase project URL must be declared in js/supabase.js');
    const httpsOrigin = new URL(configured[1]).origin;
    const wssOrigin = httpsOrigin.replace(/^https:/, 'wss:');
    assert.deepEqual([...tokens('connect-src')].sort(), ["'self'", httpsOrigin, wssOrigin].sort());
});

test('CSP never falls back to a wildcard for scripts, styles or connections', () => {
    for (const name of ['script-src', 'style-src', 'default-src']) {
        assert.ok(!tokens(name).some(token => token.includes('*')), `${name} must not use a wildcard`);
    }
    // The assistant uses only same-origin app assets and the configured Supabase endpoints.
    const wildcards = tokens('connect-src').filter(token => token.includes('*'));
    assert.deepEqual(wildcards, []);
});

test('every external stylesheet and script host is permitted by the CSP (none today)', () => {
    const tags = [...html.matchAll(/<(?:link|script)\b[^>]*>/g)].map(match => match[0]);
    const hosts = tags
        .map(tag => tag.match(/(?:src|href)="(https:\/\/[^"]+)"/)?.[1])
        .filter(Boolean)
        .map(url => new URL(url).origin);
    assert.deepEqual(hosts, [], 'every stylesheet and script is self-hosted');
    for (const origin of hosts) {
        const allowed = [...tokens('style-src'), ...tokens('font-src'), ...tokens('script-src')];
        assert.ok(allowed.includes(origin), `${origin} must be allowlisted`);
    }
});

test('Tailwind is served from a local built stylesheet, not the browser CDN', () => {
    assert.ok(!html.includes('cdn.tailwindcss.com'), 'the browser Tailwind CDN must not be loaded');
    assert.match(html, /<link rel="stylesheet" href="css\/tailwind\.css\?v=[0-9a-f]+">/);
    const css = fs.readFileSync(path.join(root, 'css', 'tailwind.css'), 'utf8');
    assert.ok(css.includes('.flex'), 'the built stylesheet must contain Tailwind utilities');
    assert.ok(css.includes('.min-h-screen'));
});

test('script-src does not allow eval or new Function', () => {
    assert.ok(!tokens('script-src').includes("'unsafe-eval'"), "'unsafe-eval' must stay removed");
    assert.ok(!tokens('script-src').some(token => token.startsWith('http')), 'no remote script hosts');
});

test('no production module reads inline handler attributes off the shell', () => {
    const files = [];
    const walk = dir => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.js')) files.push(full);
        }
    };
    walk(path.join(root, 'js'));
    const pattern = /getAttribute\(['"]on(?:click|change|input|submit|keydown)['"]\)|\[on(?:click|change|input|submit|keydown)[\]=\^~]/;
    const offenders = files
        .filter(file => pattern.test(fs.readFileSync(file, 'utf8')))
        .map(file => path.relative(root, file));
    assert.deepEqual(offenders, [], 'modules must read data-action, not inline handler attributes');
});

test('the report image button is built from the delegated action and gets a listener', () => {
    const reports = fs.readFileSync(path.join(root, 'js', 'reports.js'), 'utf8');
    assert.match(reports, /getAttribute\('data-action'\)/);
    assert.match(reports, /button\.addEventListener\('click', \(\) => \{ exportReportAsImage/);
    assert.ok(!/setAttribute\('on(?:click|change|input|submit|keydown)'/.test(reports), 'dynamic buttons must not carry inline handlers');
});

test('stylesheets select shell controls by data-action, never by inline handler attributes', () => {
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    assert.ok(!/\[on(?:click|change|input|submit|keydown)[\]=^~*$|]/.test(css), 'css must not select [onclick] style attributes');
    assert.match(css, /#tab-dashboard button\[data-action="openNoticeModal"\]/);
    assert.match(css, /button\.text-xs\.text-indigo-400\[data-action="switchTab"\]/);
});
