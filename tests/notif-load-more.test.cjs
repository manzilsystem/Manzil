'use strict';
// مركز الإشعارات: «إشعارات سابقة» بتتعرض على دفعات بدل سقف صامت عند 20.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const access = read('js/access.js');
const app = read('js/app.js');

test('مفيش سقف صامت: القايمة بتتقص على حد بيتزوّد بدفعات', () => {
    assert.doesNotMatch(access, /readList\.slice\(0, 20\)/);
    assert.match(access, /const MANAGER_EARLIER_BATCH = 20;/);
    assert.match(access, /let managerEarlierLimit = MANAGER_EARLIER_BATCH;/);
    assert.match(access, /readList\.slice\(0, managerEarlierLimit\)/);
});

test('زرار «عرض المزيد» بيظهر بس لما يفضل إشعارات، وبيقول الكام الباقي', () => {
    assert.match(access, /readList\.length > managerEarlierLimit/);
    assert.match(access, /data-action="showMoreEarlierNotifications"/);
    assert.match(access, /عرض المزيد \(\$\{fmtNum\(readList\.length - managerEarlierLimit\)\} متبقي\)/);
});

test('الزرار بيزوّد الدفعة وبيرسم تاني، والعدّاد بيفضل على العدد الكلي', () => {
    assert.match(access, /function showMoreEarlierNotifications\(\) \{\s*\n\s*managerEarlierLimit \+= MANAGER_EARLIER_BATCH;\s*\n\s*renderManagerNotifications\(\);/);
    // العدّاد في العنوان لسه بياخد readList.length الكلي مش المعروض.
    assert.match(access, /إشعارات سابقة \(\$\{fmtNum\(readList\.length\)\}\)/);
    // الإجراء متسجّل في موزّع الأحداث وإلا الزرار مش هيشتغل.
    assert.match(app, /'showMoreEarlierNotifications',/);
});
