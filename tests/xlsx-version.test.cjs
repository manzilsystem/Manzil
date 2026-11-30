const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

test('SheetJS is pinned to a release that fixes the 0.18.5 advisories', () => {
    const version = lock.packages['node_modules/xlsx'].version;
    const [major, minor, patch] = version.split('.').map(Number);
    assert.ok(major > 0 || minor > 20 || (minor === 20 && patch >= 3), `xlsx ${version} must be 0.20.3 or newer`);
});

test('the vendored SheetJS bundle is the locked release', () => {
    const bundle = fs.readFileSync(path.join(root, 'vendor', 'xlsx.full.min.js'), 'utf8');
    const version = lock.packages['node_modules/xlsx'].version;
    assert.ok(bundle.includes(`version:"${version}"`) || bundle.includes(`"${version}"`), 'vendor/xlsx.full.min.js must match the locked version');
});
