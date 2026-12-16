const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const accessSource = fs.readFileSync('js/access.js', 'utf8');

function makeClassList() {
    const names = new Set();
    return {
        names,
        add: name => names.add(name),
        remove: name => names.delete(name),
        toggle: (name, force) => { if (force) names.add(name); else names.delete(name); },
        contains: name => names.has(name),
    };
}

function runRequest(phone = '', apartmentNumber = '', options = {}) {
    const opened = [];
    const attributes = {};
    const store = new Map();
    const box = { classList: makeClassList() };
    const link = { classList: makeClassList(), setAttribute: (name, value) => { attributes[name] = value; } };
    const notice = { textContent: '' };
    box.classList.add('hidden');
    link.classList.add('hidden');
    const elements = {
        authIdentifier: { value: phone },
        authPassword: { value: '654321' },
        ownerApartmentRequestNumber: { value: apartmentNumber },
        pinRequestNotice: notice,
        pinRequestConfirmation: box,
        pinRequestWhatsAppLink: link,
    };
    const sandbox = {
        // الطلب بيقرأ رقم مدير العمارة؛ الاختبارات بتستخدم رقم العمارة نفسه.
        state: options.state === undefined ? { managerPhone: '01027767039' } : options.state,
        authLoginMode: options.mode || 'owner',
        activeSession: options.activeSession || null,
        sessionStorage: {
            getItem: key => (store.has(key) ? store.get(key) : null),
            setItem: (key, value) => { store.set(key, String(value)); },
            removeItem: key => { store.delete(key); },
        },
        ...require('./helpers/digits.cjs'),
        document: {
            getElementById: id => elements[id] || null,
            addEventListener() {},
        },
        window: { open: (...args) => opened.push(args) },
        updateAccessSwitchButton() {},
    };
    const app = vm.runInNewContext(
        `${accessSource}\n({ requestOwnerPinOnWhatsApp, refreshOwnerPinRequestConfirmation, clearOwnerPinRequestConfirmation })`,
        sandbox
    );
    app.requestOwnerPinOnWhatsApp();
    return { app, sandbox, opened, box, link, notice, attributes };
}

test('login screen offers a manual WhatsApp PIN request and explains the send step', () => {
    assert.match(html, /data-on="click" data-action="requestOwnerPinOnWhatsApp"/);
    assert.match(html, /id="pinRequestNotice"[^>]*role="status"/);
    assert.match(html, /for="ownerApartmentRequestNumber"[^>]*>رقم الشقة/);
    assert.match(html, /لرسالة واتساب فقط/);
    assert.match(html, /اضغط «إرسال» لإبلاغ مدير المبنى/);
});

test('the PIN request confirmation sits outside the collapsible help section', () => {
    const helpStart = html.indexOf('<details id="ownerLoginHelp"');
    const helpEnd = html.indexOf('</details>', helpStart);
    const boxAt = html.indexOf('id="pinRequestConfirmation"');
    const linkAt = html.indexOf('id="pinRequestWhatsAppLink"');
    assert.ok(helpStart > -1 && helpEnd > -1 && boxAt > -1 && linkAt > -1);
    // جوه قسم المساعدة كان بيختفي مع أي قفل أو إخفاء للقسم.
    assert.ok(boxAt > helpEnd, 'pinRequestConfirmation must come after </details>');
    assert.ok(linkAt > boxAt);
    assert.doesNotMatch(html.slice(helpStart, helpEnd), /id="pinRequestNotice"/);
});

test('WhatsApp request opens the building manager number with Arabic text and no secret', () => {
    const { opened, box, link, notice, attributes } = runRequest('01098765432', '12B');
    assert.equal(opened.length, 1);
    assert.equal(opened[0][1], '_blank');
    assert.equal(opened[0][2], 'noopener,noreferrer');
    const url = new URL(opened[0][0]);
    assert.equal(url.hostname, 'wa.me');
    assert.equal(url.pathname, '/201027767039');
    const message = url.searchParams.get('text');
    assert.match(message, /الرقم السري/);
    assert.match(message, /01098765432/);
    assert.match(message, /رقم الشقة: 12B/);
    assert.doesNotMatch(message, /كلمة المرور|PIN الحالي|654321/);
    assert.equal(box.classList.contains('hidden'), false);
    assert.match(notice.textContent, /تم تجهيز طلبك في واتساب/);
    // نفس رسالة wa.me متاحة كلينك لو نافذة واتساب ما فتحتش.
    assert.equal(attributes.href, opened[0][0]);
    assert.equal(link.classList.contains('hidden'), false);
});

test('the confirmation stays after the login screen re-applies the saved owner mode', () => {
    const { app, sandbox, box } = runRequest('01098765432', '12');
    assert.equal(box.classList.contains('hidden'), false);
    // clearAuthenticatedState بيندي setLoginMode بالمحفوظ؛ لازم التأكيد يفضل معروض.
    sandbox.authLoginMode = 'owner';
    app.refreshOwnerPinRequestConfirmation();
    assert.equal(box.classList.contains('hidden'), false);
    // وفي وضع المدير بيتخفي (الشاشة بقت شاشة مدير).
    sandbox.authLoginMode = 'manager';
    app.refreshOwnerPinRequestConfirmation();
    assert.equal(box.classList.contains('hidden'), true);
    sandbox.authLoginMode = 'owner';
    app.refreshOwnerPinRequestConfirmation();
    assert.equal(box.classList.contains('hidden'), false);
    // وبعد ما المالك يدخل التطبيق مفيش تأكيد متبقي.
    app.clearOwnerPinRequestConfirmation();
    assert.equal(box.classList.contains('hidden'), true);
    app.refreshOwnerPinRequestConfirmation();
    assert.equal(box.classList.contains('hidden'), true);
});

test('WhatsApp request works if the owner has not entered a phone number', () => {
    const { opened } = runRequest('');
    const url = new URL(opened[0][0]);
    assert.equal(url.pathname, '/201027767039');
    assert.match(url.searchParams.get('text'), /أحتاج الرقم السري/);
    assert.doesNotMatch(url.searchParams.get('text'), /رقم الجوال الذي أحاول الدخول به/);
});

test('WhatsApp request prompts for the apartment number when its optional field is blank', () => {
    const { opened } = runRequest('', '');
    const message = new URL(opened[0][0]).searchParams.get('text');
    assert.match(message, /رقم الشقة: \(اكتب رقم الشقة هنا\)/);
});

test('a building without a manager number shows the contact message with no WhatsApp link', () => {
    const { opened, box, link, notice } = runRequest('', '', { state: { managerPhone: '' }, activeSession: {} });
    assert.equal(opened.length, 0);
    assert.equal(box.classList.contains('hidden'), false);
    assert.equal(link.classList.contains('hidden'), true);
    assert.match(notice.textContent, /تواصل مع مدير المبنى/);
});
