const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
// سطر الإصدار وختم التثبيت اتنقلوا لـjs/release-line.js (سلسلة الإقلاع)، وsettings.js بيكمّل السطر.
const releaseLineSource = read('js/release-line.js');
const settingsSource = releaseLineSource + '\n' + read('js/settings.js');
const RELEASE = 'manzil-302f3103cb';
const VERSION = '1.4.2';

// The settings module is a plain script of function declarations, so it can be
// evaluated as-is and its shipped functions called directly. Nothing is copied
// into the test: the release line runs exactly as the app ships it.
function loadSettings({ release = RELEASE, version = VERSION, stored = null } = {}) {
    const storage = new Map();
    if (stored) storage.set('manzil-release-stamp', JSON.stringify(stored));
    const elements = new Map();
    const makeElement = tag => ({
        tagName: tag,
        className: '',
        dir: '',
        textContent: '',
        children: [],
        append(...nodes) { this.children.push(...nodes); }
    });
    const line = makeElement('p');
    elements.set('settingsAppVersion', line);
    const document = {
        getElementById: id => elements.get(id) || null,
        createElement: makeElement
    };
    const localStorage = {
        getItem: key => (storage.has(key) ? storage.get(key) : null),
        setItem: (key, value) => { storage.set(key, String(value)); }
    };
    const context = vm.createContext({
        window: { MANZIL_RELEASE: release, MANZIL_VERSION: version },
        document,
        localStorage,
        console,
        Intl,
        Date,
        JSON,
        String,
        Number,
        APP_TIME_ZONE: 'Africa/Cairo'
    });
    vm.runInContext(settingsSource, context, { filename: 'js/settings.js' });
    return { context, storage, line, stampOf: () => JSON.parse(storage.get('manzil-release-stamp') || 'null') };
}

test('the release line names the installed build and the moment it landed', () => {
    const { context, line } = loadSettings({ stored: { release: RELEASE, installedAt: '2026-12-02T10:56:00.000Z' } });
    context.renderAppVersionLine();

    const [label, id, separator, updated] = line.children;
    assert.equal(label.textContent, 'الإصدار ');
    assert.equal(id.textContent, 'v1.4.2', 'the line shows the short readable version, not the build hash');
    assert.equal(id.dir, 'ltr', 'the version label must not be reordered by the Arabic line');
    assert.equal(id.className, 'settings-app-version-id');
    assert.equal(separator.textContent, ' · ');
    // Cairo is UTC+2 in December, and the digits stay Latin like the rest of the screen.
    assert.equal(updated.textContent, 'آخر تحديث 2 ديسمبر 2026 في 12:56 م');
    assert.ok(!/[\u0660-\u0669]/.test(updated.textContent), 'the line must use Latin digits');
});

test('a build without a readable version still shows something instead of a blank', () => {
    const { context, line } = loadSettings({ version: '' });
    context.renderAppVersionLine();
    assert.equal(line.children[1].textContent, RELEASE, 'the build id is the fallback, never a dash');
});

test('the install stamp is written once per release, not on every open', () => {
    const first = loadSettings();
    const stamp = first.context.stampCurrentRelease(new Date('2026-12-02T10:56:00.000Z'));
    // The stamp is built inside the sandbox realm, so compare its fields.
    assert.equal(stamp.release, RELEASE);
    assert.equal(stamp.installedAt, '2026-12-02T10:56:00.000Z');

    // Opening the app again, days later and on the same release, must not move it.
    first.context.stampCurrentRelease(new Date('2026-12-09T08:00:00.000Z'));
    first.context.renderAppVersionLine();
    assert.equal(first.stampOf().installedAt, '2026-12-02T10:56:00.000Z');

    // A new build on the device is a new install, so the stamp moves once.
    const second = loadSettings({ release: 'manzil-aaaa111122', stored: first.stampOf() });
    second.context.stampCurrentRelease(new Date('2026-12-09T08:00:00.000Z'));
    assert.equal(second.stampOf().release, 'manzil-aaaa111122');
    assert.equal(second.stampOf().installedAt, '2026-12-09T08:00:00.000Z');
});

test('a missing stamp is filled on render instead of leaving the line blank', () => {
    const { context, line, stampOf } = loadSettings();
    context.renderAppVersionLine();
    assert.equal(stampOf().release, RELEASE);
    assert.match(line.children[3].textContent, /^آخر تحديث \d/);
});

test('the release id comes from the build, never a hand-written literal', () => {
    assert.match(releaseLineSource, /window\.MANZIL_RELEASE/);
    assert.ok(!/manzil-[0-9a-f]{10}/.test(settingsSource),
        'the release line must not hard-code a release id');
    // js/telemetry.js is generated with the release the build stamped into it.
    assert.match(read('js/telemetry.js'), /const RELEASE = 'manzil-[0-9a-f]{10}';/);
    // The readable version is baked by the same build, and version.json keeps both:
    // the short number for people, the build id for caches and reports.
    assert.match(read('js/telemetry.js'), /const VERSION = '\d+\.\d+\.\d+';/);
    const shipped = JSON.parse(read('version.json'));
    assert.match(shipped.version, /^\d+\.\d+\.\d+$/);
    assert.match(shipped.release, /^manzil-[0-9a-f]{10}$/);
    assert.ok(!/manzil-[0-9a-f]{10}/.test(settingsSource), 'the release line must not print the build id');
});

test('the app stamps the release at start, not when settings is opened', () => {
    assert.match(read('js/app.js'), /async function initApp\(\) \{\s*stampCurrentRelease\(\);/);
    assert.match(settingsSource, /function openSettingsModal\(\) \{\s*if \(!requireManager\(\)\) return;\s*renderAppVersionLine\(\);/);
});

test('the release line is the last row of the settings footer', () => {
    const modal = read('src/partials/modals.html');
    assert.match(modal, /<p id="settingsAppVersion" class="settings-app-version"><\/p>\s*<\/footer>/,
        'the line must close the settings footer');
    const css = read('css/style.css');
    assert.match(css, /#settingsModal \.settings-footer \{[^}]*flex-wrap: wrap;/,
        'the footer must wrap so the line gets its own row');
    assert.match(css, /#settingsModal \.settings-app-version \{[^}]*flex: 1 0 100%;[^}]*overflow-wrap: anywhere;/,
        'the line must take the full row and wrap instead of overflowing');
    // The footer note is hidden on a phone; the release line must not be.
    assert.ok(!/settings-app-version[^{]*\{[^}]*display: none/.test(css),
        'the release line must stay visible on a phone');
});

test('the sign-in footer names the release that is actually running, next to the version', () => {
    // رقم النسخة لوحده (v1.4.2) مش بيفرق بين جلسة قديمة وجلسة محدّثة؛ بصمة الإصدار هي اللي بتقول.
    const listeners = {};
    const footer = { textContent: '' };
    const context = vm.createContext({
        window: { MANZIL_RELEASE: RELEASE, MANZIL_VERSION: VERSION },
        document: {
            getElementById: id => (id === 'authVersionLabel' ? footer : null),
            addEventListener: (type, handler) => { listeners[type] = handler; }
        },
        localStorage: { getItem: () => null, setItem: () => {} },
        console, Intl, Date, JSON, String, Number,
        fetch: () => Promise.reject(new Error('no network in this test'))
    });
    vm.runInContext(releaseLineSource, context, { filename: 'js/release-line.js' });
    listeners.DOMContentLoaded();
    assert.equal(footer.textContent, `الإصدار v1.4.2 · ${RELEASE}`);
});
