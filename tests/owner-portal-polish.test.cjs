const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const access = read('js/access.js');
const css = read('css/style.css');
const authModals = read('src/partials/auth-modals.html');

test('the payment report button is hidden when nothing is due, and a line says why', () => {
    // زر البلاغ من غير مستحق بيشجّع بلاغات غلط؛ بيختفي وبيتحل محله سطر بيشرح.
    assert.match(access, /remainingThisMonth > 0 \|\| previousArrears > 0 \? `<button type="button" data-on="click" data-action="openOwnerPaymentReport"/);
    assert.match(access, /مفيش مبلغ مستحق عليك دلوقتي، فمش محتاج تبلّغ بدفعة/);
    // ومفيش زرار بلاغ من غير الشرط ده.
    assert.doesNotMatch(access, /class="ow-btn \$\{remainingThisMonth > 0 \|\| previousArrears > 0 \? 'ow-btn-main' : 'ow-btn-quiet'\}"><i class="fa-solid fa-paper-plane"/);
});

test('the owner toast stays at the bottom while a sheet is open', () => {
    assert.match(css, /body\.owner-mode\.modal-open #toastContainer \{ top: auto; bottom: calc\(1\.25rem \+ env\(safe-area-inset-bottom, 0px\)\); \}/);
});

test('the first PIN change form does not use the browser validation bubble', () => {
    assert.match(authModals, /<form novalidate data-on="submit" data-action="submitFirstOwnerPinChange"/);
});
