const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const access = fs.readFileSync(path.join(__dirname, '..', 'js', 'access.js'), 'utf8');

// Two moments share one button: the login screen (no building loaded yet) and the owner portal
// (a building is loaded, so its manager number is the one to write to).
function loadApi({ managerPhone = '', insidePortal = false } = {}) {
    const opened = [];
    const notice = { textContent: '', classList: { remove() {}, add() {} } };
    const elements = {
        authIdentifier: { value: '01012345678' },
        ownerApartmentRequestNumber: { value: '12' },
        pinRequestNotice: notice
    };
    const sandbox = {
        ...require('./helpers/digits.cjs'),
        state: { managerPhone },
        document: { addEventListener() {}, getElementById: id => elements[id] || null },
        encodeURIComponent,
        window: { open: url => opened.push(url) },
        cleanPhone: value => {
            let phone = String(value || '').replace(/\D/g, '');
            if (phone.startsWith('00')) phone = phone.slice(2);
            else if (phone.startsWith('0')) phone = '20' + phone.slice(1);
            else if (phone.length === 10) phone = '20' + phone;
            return phone;
        }
    };
    if (insidePortal) sandbox.activeSession = { user: { id: 'u1' } };
    vm.runInNewContext(access + '\n;({ requestOwnerPinOnWhatsApp })', sandbox, { filename: 'js/access.js' });
    return { api: sandbox, opened, notice };
}

test('before login the support number stays the app owner number', () => {
    const { api, opened } = loadApi({ insidePortal: false });
    api.requestOwnerPinOnWhatsApp();
    assert.equal(opened.length, 1);
    assert.match(opened[0], /^https:\/\/wa\.me\/201027767039\?text=/);
});

test('inside the portal the request goes to the building manager number', () => {
    const { api, opened } = loadApi({ managerPhone: '01099998888', insidePortal: true });
    api.requestOwnerPinOnWhatsApp();
    assert.equal(opened.length, 1);
    assert.match(opened[0], /^https:\/\/wa\.me\/201099998888\?text=/);
    assert.doesNotMatch(opened[0], /201027767039/);
});

test('a building without a manager number asks the owner to contact the building manager', () => {
    const { api, opened, notice } = loadApi({ managerPhone: '', insidePortal: true });
    api.requestOwnerPinOnWhatsApp();
    assert.equal(opened.length, 0, 'no WhatsApp window opens without a manager number');
    assert.equal(notice.textContent, 'تواصل مع مدير المبنى للحصول على الرقم السري.');
});
