const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const access = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');
const client = fs.readFileSync(path.join(root, 'js/supabase.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('the owner settings section carries بياناتي and the PIN change, and nothing else', () => {
    const start = access.indexOf('ow-sec-account');
    assert.notEqual(start, -1, 'the portal must render an account settings section');
    const end = access.indexOf('</section>', start);
    const section = access.slice(start, end);
    assert.match(section, /إعدادات حسابي/);
    assert.match(section, /<dt>الاسم<\/dt>/);
    assert.match(section, /<dt>الموبايل<\/dt>/);
    assert.match(section, /<dt>الشقة<\/dt>/);
    assert.match(section, /data-action="openOwnerPinChange"/);
    // The manager's settings and the portal's own sections are not copied in here, and the
    // section is read-only: no editable field of any kind.
    for (const forbidden of [
        'settingsBuildingName', 'settingsDefaultSub', 'settingsFloorCount',
        'ownerReceiptsTitle', 'ownerNoticesTitle', 'ownerManagerTitle',
        'reportOwnerPaymentFromButton', 'cashTransfer',
    ]) {
        assert.ok(!section.includes(forbidden), `the owner settings section must not carry ${forbidden}`);
    }
    assert.doesNotMatch(section, /<input/i);
    assert.doesNotMatch(section, /<textarea/i);
});

test('the PIN change is reachable from the owner settings and reuses the audited dialog', () => {
    assert.match(app, /'openOwnerPinChange',/);
    assert.match(app, /'closeOwnerPinChange',/);
    assert.match(client, /function openOwnerPinChange\(\)/);
    assert.match(client, /applyOwnerPinChangeMode\('voluntary'\)/);
    assert.match(client, /function closeOwnerPinChange\(\)/);
    assert.match(html, /id="ownerPinChangeIntro"/);
    assert.match(html, /id="ownerPinChangeCancel"[^>]*data-action="closeOwnerPinChange"/);
    assert.match(html, /id="currentOwnerPin"[^>]*type="password"|type="password"[^>]*id="currentOwnerPin"/);
    // The gate keeps its own words: the forced change still says «غيّر الرمز المؤقت».
    assert.match(client, /title\.textContent = first \? 'غيّر الرمز المؤقت' : 'تغيير الرقم السري'/);
});

test('the owner reads their own phone from the profile, never a stored secret', () => {
    assert.match(client, /select\('must_change_pin,theme_preference,full_name,phone'\)/);
    assert.match(client, /currentProfilePhone = typeof gateProfile\?\.phone === 'string'/);
    // No screen renders a PIN or a password value.
    for (const source of [client, access]) {
        assert.doesNotMatch(source, /innerHTML\s*=\s*[^;]*currentOwnerPin/);
        assert.doesNotMatch(source, /textContent\s*=\s*[^;]*newOwnerPin/);
    }
});
