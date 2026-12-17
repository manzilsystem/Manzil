'use strict';

// التحديث الذاتي (بدون شريط) مسموح لشاشة الدخول بس: تاب ما كانش فيه جلسة أصلًا.
// التاب اللي كان فيه مدير داخل وضاعت جلسته مش شاشة دخول — الشريط بيفضل ظاهر،
// ومفيش reload من غير طلب، والزرار بيقول «سجّل دخول».
//
// الاختبار بيشغّل js/sw-register.js نفسه في sandbox مستقل ويدوّر السيناريو
// الحقيقي: نسخة جديدة على السيرفر + جلسة بتضيع. الحالة اللي ما كانش فيها جلسة
// خالص لازم تفضل شغالة زي ما هي (التحديث الذاتي على شاشة الدخول).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'sw-register.js'), 'utf8');
const RUNNING = 'manzil-aaaaaaaaaa';
const DEPLOYED = 'manzil-bbbbbbbbbb';

function run({ sessionSequence }) {
    const registry = {};
    const makeElement = id => {
        const classes = new Set(['release-update-bar']);
        return {
            id,
            textContent: id === 'releaseUpdateButton' ? 'حدّث الآن' : '',
            classList: {
                add: name => classes.add(name),
                remove: name => classes.delete(name),
                toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
                contains: name => classes.has(name)
            },
            querySelector: selector => registry[String(selector).replace('#', '')] || null,
            querySelectorAll: () => [],
            getAttribute: () => null,
            setAttribute: () => {},
            removeAttribute: () => {},
            closest: () => null
        };
    };
    registry.releaseUpdateBar = makeElement('releaseUpdateBar');
    registry.releaseUpdateButton = makeElement('releaseUpdateButton');
    registry.releaseUpdateBarText = makeElement('releaseUpdateBarText');

    const elements = registry;
    const timeouts = [];
    const intervals = [];
    const storage = new Map();
    const replaced = [];
    let sessionIndex = 0;
    const snapshotNow = () => {
        const value = sessionSequence[Math.min(sessionIndex, sessionSequence.length - 1)];
        return { hasSession: value, authLoading: false };
    };
    const document = {
        readyState: 'complete',
        visibilityState: 'visible',
        addEventListener: () => {},
        querySelectorAll: selector => {
            if (selector.includes('telemetry.js')) {
                return [{ getAttribute: () => `js/telemetry.js?v=${RUNNING}` }];
            }
            return [];
        },
        getElementById: id => elements[id] || null
    };
    const window = {
        manzilAppReady: true,
        manzilSessionSnapshot: () => {
            const snapshot = snapshotNow();
            sessionIndex += 1;
            return snapshot;
        },
        addEventListener: () => {},
        fetch: () => Promise.reject(new Error('unexpected fetch'))
    };
    const fetch = url => {
        const target = String(url);
        if (target.startsWith('version.json')) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve({ release: DEPLOYED }) });
        }
        if (target.startsWith('index.html?probe=')) {
            return Promise.resolve({ ok: true, text: () => Promise.resolve(`<script src="js/telemetry.js?v=${DEPLOYED}">`) });
        }
        return Promise.reject(new Error('unexpected fetch ' + target));
    };
    const sandbox = {
        window,
        document,
        navigator: {
            serviceWorker: {
                controller: {},
                addEventListener: () => {},
                register: () => Promise.resolve({ update: () => Promise.resolve() })
            }
        },
        location: {
            protocol: 'https:',
            href: 'https://example.test/Manzil/',
            replace: url => replaced.push(String(url))
        },
        sessionStorage: {
            getItem: key => (storage.has(key) ? storage.get(key) : null),
            setItem: (key, value) => storage.set(key, String(value)),
            removeItem: key => storage.delete(key)
        },
        fetch,
        URL,
        Element: class Element {},
        console,
        setTimeout: (fn, delay) => { timeouts.push({ fn, delay }); return timeouts.length; },
        clearTimeout: () => {},
        setInterval: (fn, delay) => { intervals.push({ fn, delay }); return intervals.length; }
    };
    sandbox.window.fetch = fetch;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    new vm.Script(source, { filename: 'js/sw-register.js' }).runInContext(sandbox);

    const flush = async () => {
        for (let i = 0; i < 8; i += 1) await new Promise(resolve => setImmediate(resolve));
    };
    const runTimers = async () => {
        for (let round = 0; round < 4; round += 1) {
            const pending = timeouts.splice(0, timeouts.length);
            for (const timer of pending) timer.fn();
            await flush();
        }
    };
    const runIntervals = async () => {
        for (const interval of intervals) interval.fn();
        await flush();
    };
    return { elements, replaced, storage, flush, runTimers, runIntervals };
}

test('a tab that never had a session still updates itself on the sign-in screen', async () => {
    const harness = run({ sessionSequence: [false] });
    await harness.flush();
    await harness.runTimers();
    assert.equal(harness.replaced.length, 1, 'the sign-in screen takes the update on its own');
    assert.match(harness.replaced[0], new RegExp(`r=${DEPLOYED}`));
});

test('a tab whose session was lost keeps the bar and never reloads by itself', async () => {
    const harness = run({ sessionSequence: [true, true, false] });
    await harness.flush();
    // الجلسة كانت موجودة أول ما الصفحة فتحت، وبعدين ضاعت والتحديث لسه معلّق
    await harness.runIntervals();
    await harness.runTimers();
    await harness.runIntervals();
    await harness.runTimers();
    assert.equal(harness.replaced.length, 0, 'a lost session must never reload the page by itself');
    assert.equal(harness.elements.releaseUpdateBar.classList.contains('hidden'), false, 'the bar stays visible');
    assert.equal(
        harness.elements.releaseUpdateBarText.textContent,
        'انتهت جلستك. سجّل دخول عشان تكمّل التحديث'
    );
    assert.equal(harness.elements.releaseUpdateButton.textContent, 'سجّل دخول');
});

test('the session-ended notice does not replace the normal bar while a session is alive', async () => {
    const harness = run({ sessionSequence: [true] });
    await harness.flush();
    await harness.runTimers();
    assert.equal(harness.replaced.length, 0, 'a signed-in tab waits for the user');
    assert.equal(
        harness.elements.releaseUpdateBarText.textContent,
        'فيه نسخة جديدة، حدّث لما تخلص'
    );
    assert.equal(harness.elements.releaseUpdateButton.textContent, 'حدّث الآن');
});
