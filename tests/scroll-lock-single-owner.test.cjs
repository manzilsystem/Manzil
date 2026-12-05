const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Scroll bugs on the owner portal came back again and again because locks and touch layers were
// handled in many places. Rules now pinned: syncScrollLocks (js/app.js) is the only owner of
// body.modal-open and of any inline lock on html/body; nothing may leave touch-action: none on a
// container the finger scrolls through; absolutely positioned hit areas need a positioned parent.
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const jsFiles = fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.js') && f !== 'telemetry.js');

test('only app.js touches body.modal-open', () => {
    for (const file of jsFiles) {
        const src = read('js/' + file);
        const hits = src.split('\n').filter(line => /classList\.(add|remove|toggle)\(\s*['"]modal-open['"]/.test(line));
        if (file === 'app.js') assert.equal(hits.length, 1, 'app.js sets modal-open in exactly one place (syncScrollLocks)');
        else assert.deepEqual(hits, [], `${file} must call syncScrollLocks, not set modal-open itself`);
    }
});

test('no script sets overflow, position or touch-action on html or body', () => {
    for (const file of jsFiles) {
        const src = read('js/' + file);
        const bad = src.split('\n').filter(line => /(document\.body|document\.documentElement)\.style\.(overflow|overflowY|overflowX|position|touchAction|top|width)\s*=/.test(line));
        assert.deepEqual(bad, [], `${file} sets a scroll lock directly on html/body`);
    }
});

test('the doorman is a card in the page flow: nothing floats, nothing can leave touch-action: none behind', () => {
    const css = read('css/style.css');
    const js = ['assistant.js', 'app.js'].map(file => read('js/' + file)).join('\n');
    assert.doesNotMatch(css, /assistant-fab/, 'no floating doorman styles remain');
    assert.doesNotMatch(css, /\.abdo-home[^{]*\{[^}]*touch-action:\s*none/, 'a finger on the doorman card must scroll the page');
    const card = css.match(/\n\.abdo-home \{([^}]*)\}/);
    assert.ok(card && !/position:\s*(?:fixed|absolute|sticky)/.test(card[1]), 'the card stays in the page flow');
    assert.doesNotMatch(js, /assistantFab|manzilAssistantFabPos/, 'no launcher drag or scroll code remains');
});

test('syncScrollLocks derives modal-open from open dialogs and strips stray inline locks', () => {
    const src = read('js/app.js');
    assert.match(src, /function syncScrollLocks\(\)/);
    assert.match(src, /getOpenModals\(\)\.length > 0/);
    assert.match(src, /new MutationObserver\(queueScrollLockSync\)/);
    assert.match(src, /touchend', queueScrollLockSync/);
});
