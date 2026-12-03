const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const access = fs.readFileSync(path.join(__dirname, '..', 'js', 'access.js'), 'utf8');

function loadApi(managerPhone) {
    const opened = [];
    const notices = [];
    const notice = { textContent: '', classList: { remove() {}, add() {} } };
    const elements = {
        authIdentifier: { value: '01012345678' },
        ownerApartmentRequestNumber: { value: '12' },
        pinRequestNotice: notice
    };
    const sandbox = {
        state: { managerPhone },
        document: { addEventListener() {}, getElementById: id => elements[id] || null },
        window: { open: url => opened.push(url) },
        encodeURIComponent,
        openOwnerWhatsApp: entry => opened.push(entry.url),
        cleanPhone: value => {
            let phone = String(value || '').replace(/\D/g, '');
            if (phone.startsWith('00')) phone = phone.slice(2);
            else if (phone.startsWith('0')) phone = '20' + phone.slice(1);
            else if (phone.length === 10) phone = '20' + phone;
            return phone;
        }
    };
    vm.runInNewContext(access + '\n;({ requestOwnerPinOnWhatsApp })', sandbox, { filename: 'js/access.js' });
    return { api: sandbox, opened, notices, notice };
}

test('the PIN request goes to the building manager number, not a hardcoded personal one', () => {
    const { api, opened } = loadApi('01099998888');
    api.requestOwnerPinOnWhatsApp();
    assert.equal(opened.length, 1);
    assert.match(opened[0], /^https:\/\/wa\.me\/201099998888\?text=/);
    assert.doesNotMatch(opened[0], /201027767039/);
});

test('a building without a manager number asks the owner to contact the building manager', () => {
    const { api, opened, notice } = loadApi('');
    api.requestOwnerPinOnWhatsApp();
    assert.equal(opened.length, 0, 'no WhatsApp window opens without a manager number');
    assert.equal(notice.textContent, 'تواصل مع مدير المبنى للحصول على الرقم السري.');
});
