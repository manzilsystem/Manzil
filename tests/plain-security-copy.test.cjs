// C8: settings and backup copy is written for a building manager, not for a developer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const modals = fs.readFileSync(path.join(root, 'src', 'partials', 'modals.html'), 'utf8');
const backup = fs.readFileSync(path.join(root, 'js', 'backup.js'), 'utf8');

test('no technical database or hashing terms reach the manager-facing copy', () => {
    for (const term of ['RLS', 'SHA-256', 'PostgreSQL']) {
        assert.equal(modals.includes(term), false, `${term} must not appear in the settings markup`);
    }
});

test('the backup status messages say what the check does instead of naming the algorithm', () => {
    const statuses = backup.match(/'[^']*(?:التحقق|تنزيل)[^']*'/g) || [];
    for (const status of statuses) {
        assert.equal(status.includes('SHA-256'), false, `${status} must not name the algorithm`);
    }
    assert.match(backup, /التحقق من سلامة الملف/);
});

test('the security copy still says the data is protected and isolated per building', () => {
    assert.match(modals, /بياناتك محمية: كل مبنى بيشوف بياناته هو بس/);
    assert.match(modals, /حماية البيانات/);
    assert.match(modals, /كل مبنى معزول عن التاني/);
});
