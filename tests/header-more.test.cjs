'use strict';
// «⋯» الهيدر: كل الوظايف القديمة موجودة جوه القايمة، ومفيش زرار ضاع.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');

test('زرار «⋯» موجود وبيوصل للقايمة', () => {
    assert.match(html, /id="headerMoreBtn"/);
    assert.match(html, /aria-controls="headerMoreMenu"/);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /id="headerMoreMenu"/);
});

test('كل أزرار الهيدر القديمة موجودة جوه القايمة', () => {
    const start = html.indexOf('id="headerMoreMenu"');
    const end = html.indexOf('</header>', start);
    const menu = html.slice(start, end);
    for (const id of ['appSpaceSwitch', 'appSettingsBtn', 'signupAdminBtn', 'accessSwitchBtn']) {
        assert.ok(menu.includes(`id="${id}"`), `${id} لازم يبقى جوه القايمة`);
    }
    const menuOpen = html.indexOf('id="headerMoreMenu"');
    for (const id of ['managerNotificationsBtn', 'dsSearchTrigger', 'quickThemeBtn', 'headerBuildingTitle']) {
        const at = html.indexOf(`id="${id}"`);
        assert.ok(at > 0 && at < menuOpen, `${id} لازم يفضل في صف الهيدر قبل القايمة`);
    }
});

test('القايمة بتتقفل بـEsc وبالضغط برّه وبترجّع التركيز', () => {
    assert.match(appJs, /function bindHeaderMore\(\)/);
    assert.match(appJs, /event\.key !== 'Escape'/);
    assert.match(appJs, /wrap\.contains\(event\.target\)/);
    assert.match(appJs, /button\.focus\(\)/);
    assert.match(appJs, /bindHeaderMore\(\);/);
});

test('كل زرار في القايمة ليه لافتة مقروءة', () => {
    for (const label of ['الإعدادات', 'طلبات التسجيل', 'خروج / تبديل المستخدم']) {
        assert.ok(html.includes(`data-menu-label="${label}"`), label);
    }
});
