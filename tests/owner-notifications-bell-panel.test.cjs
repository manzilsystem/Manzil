const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const access = read('js/access.js');
const css = read('css/style.css');
const app = read('js/app.js');

/** جسم دالة بالاسم، لآخر قوس بيقفلها في نفس المستوى. */
function bodyOf(name) {
    const start = access.indexOf(`function ${name}(`);
    assert.ok(start > -1, `${name} is missing`);
    let depth = 0;
    for (let i = access.indexOf('{', start); i < access.length; i += 1) {
        if (access[i] === '{') depth += 1;
        else if (access[i] === '}') {
            depth -= 1;
            if (depth === 0) return access.slice(start, i + 1);
        }
    }
    throw new Error(`${name} has no closing brace`);
}

test('the bell panel carries the whole list: rows, unit chip, mark-all and the empty state', () => {
    const menu = bodyOf('renderOwnerNotificationsMenu');
    // القائمة نفسها اللي كانت في الشيت، مش نسخة تانية ولا لينك لمكان تاني.
    assert.match(menu, /ownerNotificationsListHtmlCache/);
    assert.match(menu, /data-action="markAllOwnerNotificationsRead"/);
    assert.match(menu, /اعتبر الكل مقروءًا/);
    assert.match(menu, /ow-sheet-body/);
    assert.match(menu, /لا توجد إشعارات حتى الآن/);
    // زر «عرض الإشعارات» اللي كان بيودّي على سطر البوابة اتشال.
    assert.doesNotMatch(menu, /openOwnerNotificationsFromBell/);
    assert.doesNotMatch(menu, /عرض الإشعارات/);
    // الشارة على الجرس بتتحسب من نفس القائمة.
    assert.match(menu, /const unread = list\.filter\(item => !item\.readAt\)\.length;/);
});

test('the cached list is the rendered rows with the unit chip and the earlier-notifications fold', () => {
    assert.match(access, /let ownerNotificationsListHtmlCache = '';/);
    assert.match(access, /ownerNotificationsListHtmlCache = notificationRows;/);
    assert.match(access, /const renderOwnerNotificationRow = notification => \{[\s\S]{0,700}ow-notif-unit/);
    assert.match(access, /const renderOwnerNotificationRow = notification => \{[\s\S]{0,1600}اعتبره مقروءًا/);
    assert.match(access, /const notificationRows = [\s\S]{0,900}إشعارات سابقة/);
});

test('the portal keeps one entry point: no strip, no in-page sheet, no second toggle', () => {
    for (const dead of ['ow-strip', 'ow-panel-notifs', 'notificationTrigger', 'notificationSheet', 'openOwnerNotificationsFromBell', 'notifToggleAttrs']) {
        assert.equal(access.indexOf(dead), -1, `${dead} must be gone from js/access.js`);
    }
    assert.equal(app.indexOf('openOwnerNotificationsFromBell'), -1, 'the old action must be unregistered');
    // «كل الإشعارات مقروءة» ما بقاش يظهر في أي مكان.
    assert.doesNotMatch(access, /كل الإشعارات مقروءة/);
});

test('the bell badge is untouched: it hides at zero and caps at ٩٩+', () => {
    const bell = bodyOf('renderOwnerNotificationsBell');
    assert.match(bell, /badge\.classList\.toggle\('hidden', unread === 0\)/);
    assert.match(bell, /'٩٩\+'/);
    assert.match(bell, /renderOwnerNotificationsMenu\(\);/);
});

test('opening notifications from anywhere lands on the bell panel', () => {
    const focus = bodyOf('focusOwnerNotifications');
    assert.match(focus, /toggleOwnerNotificationsMenu\(true\)/);
    assert.doesNotMatch(focus, /scrollIntoView/);
    assert.doesNotMatch(focus, /setOwnerSectionOpen\('notifs'/);
});

test('the panel scrolls inside itself and stays under the bell', () => {
    assert.match(css, /#ownerNotificationsMenu \{[^}]*max-height: min\(24rem, calc\(100dvh -/);
    assert.match(css, /#ownerNotificationsMenu \{[^}]*overflow-y: auto;/);
    assert.match(css, /#ownerNotificationsMenu \{[^}]*width: min\(26rem, calc\(100vw -/);
    assert.match(css, /#ownerNotificationsMenu \.ow-sheet-head \{ position: sticky; top: 0;/);
    // الدروب-داون نفسه مطلق تحت زر الجرس.
    assert.match(css, /\.manager-notifications-menu \{\s*position: absolute;[\s\S]{0,120}inset-inline-end: 0;/);
});

test('outside click and Escape close the panel, but not over an open modal', () => {
    const binder = bodyOf('bindOwnerNotificationsMenu');
    assert.match(binder, /closeOwnerNotificationsMenu\(\)/);
    assert.match(binder, /!control\.contains/);
    assert.match(binder, /getTopmostOpenModal\(\)\) return;/);
    assert.doesNotMatch(binder, /ow-panel-notifs/);
});
