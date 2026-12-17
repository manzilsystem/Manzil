const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const access = read('js/access.js');
const render = read('js/render.js');

test('reporting a payment is offered only when money is actually due', () => {
    // القرار اتغيّر: الزرار مايظهرش خالص لو مفيش مستحق، وبيتحل محله سطر بيقول ليه.
    assert.match(access, /remainingThisMonth > 0 \|\| previousArrears > 0 \? `<button type="button" data-on="click" data-action="openOwnerPaymentReport"/);
    assert.match(access, /مفيش مبلغ مستحق عليك دلوقتي، فمش محتاج تبلّغ بدفعة/);
});

