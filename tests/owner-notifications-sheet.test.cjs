const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const access = read('js/access.js');
const css = read('css/style.css');

/** The desktop block only: the sheet's absolute rule lives there. */
function wideBlock() {
    const start = css.indexOf('@media (min-width: 1024px) {\n    /* اللوحة مطلقة جوّه حاوية الزر نفسه');
    assert.ok(start > -1, 'the wide-screen sheet block is missing');
    return css.slice(start, css.indexOf('\n}', css.indexOf('.ow-head-notifs .ow-sheet-close', start)));
}

test('the notification sheet is rendered inside the trigger container on wide screens', () => {
    // البانل كان مطلق جوّه .ow-strip الفاضي، فكان يفتح بعيد عن زر الإشعارات وفوق كارت
    // الشهر. دلوقتي بيتحط جوّه حاوية الزر نفسه على الواسع.
    assert.match(access, /const notificationSheet = `<div id="ow-panel-notifs"/);
    assert.match(access, /<div class="ow-head-notifs">\$\{notificationTrigger\}\$\{notificationSheet\}<\/div>/);
    // على الموبايل بيفضل في تدفق الصفحة تحت شريط الإشعارات.
    assert.match(access, /<div class="ow-strip-row">\$\{widePortal \? '' : notificationTrigger\}<\/div>\s*\n\s*\$\{widePortal \? '' : notificationSheet\}/);
});

test('the wide-screen sheet hangs under its trigger, inside the viewport, with its own scroll', () => {
    const block = wideBlock();
    assert.match(block, /\.ow-head-notifs \{ position: relative; \}/);
    assert.match(block, /\.ow-sheet \{[^}]*inset-inline-end: 0;/);
    assert.match(block, /\.ow-sheet \{[^}]*inset-inline-start: auto;/);
    assert.match(block, /\.ow-sheet \{[^}]*top: calc\(100% \+/);
    assert.match(block, /\.ow-sheet \{[^}]*width: min\(26rem, calc\(100vw -/);
    assert.match(block, /\.ow-sheet \{[^}]*max-height: min\(24rem, calc\(100dvh -/);
    assert.match(block, /\.ow-sheet \{[^}]*overflow-y: auto;/);
    // اللوحة الجوّه محتاجة زر إغلاق ظاهر على الواسع كمان.
    assert.match(block, /\.ow-head-notifs \.ow-sheet-close \{ display: inline-flex;/);
});

test('the sheet stays in the page flow on phones so it never freezes the portal', () => {
    const start = css.indexOf('@media (max-width: 1023.98px) {');
    assert.ok(start > -1, 'the phone sheet block is missing');
    const phones = css.slice(start, css.indexOf('@media (max-width: 560px) {', start));
    assert.match(phones, /\.ow-sheet \{ position: static;/);
    assert.match(phones, /\.ow-sheet \{[^}]*overflow-y: auto;/);
    assert.match(phones, /\.ow-sheet \{[^}]*max-height: min\(60dvh,/);
});

test('the sheet closes on an outside click and on Escape', () => {
    const binder = access.slice(access.indexOf('function bindOwnerNotificationsMenu()'), access.indexOf('function focusOwnerNotifications()'));
    assert.match(binder, /const sheet = document\.getElementById\('ow-panel-notifs'\)/);
    assert.match(binder, /if \(!sheet \|\| !target \|\| sheet\.contains\(target\)\) return;/);
    assert.match(binder, /target\.closest\('\[aria-controls="ow-panel-notifs"\]'\)/);
    assert.match(binder, /setOwnerSectionOpen\('notifs', false\)/);
    // Escape ما يقفلش اللوحة وهو فاتح فوقها مودال بياخد Escape لنفسه.
    assert.match(binder, /getTopmostOpenModal\(\)\) return;/);
});
