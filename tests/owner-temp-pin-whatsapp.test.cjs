const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const crudSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'crud.js'), 'utf8');

const noticesSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'notices.js'), 'utf8');
const cleanPhoneSource = noticesSource.slice(noticesSource.indexOf('function cleanPhone'), noticesSource.indexOf('function sendWhatsAppReminder'));

function runSend({ phone = '', pin = '', apartmentNumber = '', ownerName = '', buildingName = '', withCleanPhone = false } = {}) {
    const opened = [];
    const toasts = [];
    const elements = {
        ownerTempPinPhone: { textContent: phone, dataset: { phone, apartmentNumber, ownerName, buildingName } },
        ownerTempPinValue: { value: pin },
    };
    const sandbox = {
        ...require('./helpers/digits.cjs'),
        document: { getElementById: id => elements[id] || null },
        window: { open: (...args) => opened.push(args) },
        toast: (message, type) => toasts.push({ message, type }),
    };
    const sendOwnerTempPinOnWhatsApp = vm.runInNewContext(
        `${withCleanPhone ? cleanPhoneSource : ''}\n${crudSource}\nsendOwnerTempPinOnWhatsApp`,
        sandbox,
        { filename: 'js/crud.js' }
    );
    sendOwnerTempPinOnWhatsApp();
    return { opened, toasts };
}

test('temporary PIN modal offers WhatsApp to the registered owner number and requires manual send', () => {
    assert.match(html, /data-on="click" data-action="sendOwnerTempPinOnWhatsApp"/);
    assert.match(html, /إرسال للمالك عبر واتساب/);
    assert.match(html, /راجع الرقم والرسالة ثم اضغط «إرسال»/);
});

test('WhatsApp opens to the registered number with the temporary PIN and the place', () => {
    const { opened, toasts } = runSend({
        phone: '+201068004792',
        pin: '25637901',
        apartmentNumber: '12',
        ownerName: 'محمد علي',
        buildingName: 'النور',
    });

    assert.equal(opened.length, 1);
    assert.equal(opened[0][1], '_blank');
    assert.equal(opened[0][2], 'noopener,noreferrer');
    const url = new URL(opened[0][0]);
    assert.equal(url.hostname, 'wa.me');
    assert.equal(url.pathname, '/201068004792');
    const message = url.searchParams.get('text');
    const lines = message.split('\n');

    // no title and no gender: the message never guesses who is reading it
    assert.doesNotMatch(message, /أستاذ/);
    assert.doesNotMatch(message, /\/ة/);
    assert.equal(lines[0], 'أهلًا بحضرتك 👋');
    assert.equal(lines[1], 'تم تجهيز دخولك لتطبيق منزل — النور، شقة ١٢.');
    // the code sits alone on its own line, exactly once
    assert.equal(lines.filter(line => line.trim() === '25637901').length, 1);
    assert.equal(lines[lines.indexOf('🔑 رمز الدخول المؤقت:') + 1], '25637901');
    assert.ok(message.includes('⚠️ متشاركهوش مع أي حد.'));
    // one step per line, in order, with no blank line between them
    assert.match(message, /📲 أول مرة تدخل، اتبع الخطوات دي بالترتيب:\n1️⃣ افتح الرابط: https:\/\/manzilsystem\.github\.io\/Manzil\/\n2️⃣ اختار «مالك الشقة».\n3️⃣ اكتب رقم الموبايل المسجل للشقة[^\n]*\n4️⃣ في خانة الرقم السري اكتب الرمز المؤقت اللي فوق\.\n5️⃣ هيطلب منك رقم سري جديد من ٦ أرقام/);
    assert.ok(message.includes('هتلاقي في التطبيق (للعرض فقط):'));
    ['👋', '🔑', '⚠️', '📲', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '💰', '🧾', '📜', '🔔', '📢', '📞'].forEach(emoji => {
        assert.ok(message.includes(emoji), `message must contain ${emoji}`);
    });
    assert.doesNotMatch(message, /^\d\) /m);
    assert.doesNotMatch(message, /^- /m);
    // blank lines only between sections
    const gaps = lines.map((line, index) => (line === '' ? index : -1)).filter(index => index >= 0);
    assert.equal(gaps.length, 4);
    assert.equal(toasts[0].type, 'success');
});

test('invalid phone or PIN does not open a WhatsApp message', () => {
    const { opened, toasts } = runSend({ phone: '010123', pin: '123', apartmentNumber: '12' });

    assert.equal(opened.length, 0);
    assert.equal(toasts[0].type, 'error');
});

test('a six-digit PIN is not treated as a newly issued temporary PIN', () => {
    const { opened, toasts } = runSend({ phone: '+201068004792', pin: '256379', apartmentNumber: '12' });

    assert.equal(opened.length, 0);
    assert.equal(toasts[0].type, 'error');
});

test('the place line falls back gracefully when the building or the apartment is missing', () => {
    const text = options => new URL(runSend({ phone: '+201068004792', pin: '25637901', ...options }).opened[0][0]).searchParams.get('text');

    const noBuilding = text({ apartmentNumber: '12' });
    assert.equal(noBuilding.split('\n')[1], 'تم تجهيز دخولك لتطبيق منزل — شقة ١٢.');

    const noApartment = text({ buildingName: 'النور' });
    assert.equal(noApartment.split('\n')[1], 'تم تجهيز دخولك لتطبيق منزل — النور.');

    const bare = text({});
    assert.equal(bare.split('\n')[1], 'تم تجهيز دخولك لتطبيق منزل.');
    assert.doesNotMatch(bare, /أستاذ/);
});

test('WhatsApp link normalizes a stored Egyptian 01 number to 20 and keeps international numbers', () => {
    const egypt = runSend({ phone: '010 6800-4792', pin: '25637901', apartmentNumber: '12', withCleanPhone: true });
    assert.equal(new URL(egypt.opened[0][0]).pathname, '/201068004792');
    const uk = runSend({ phone: '+44 7911 123456', pin: '25637901', apartmentNumber: '12', withCleanPhone: true });
    assert.equal(new URL(uk.opened[0][0]).pathname, '/447911123456');
});
