const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const notices = read('js/notices.js');
const html = read('index.html');

function loadNotices(extra = {}) {
    const opened = [];
    const modals = [];
    let confirmed = 0;
    const sandbox = {
        state: { buildingName: 'عمارة النور', reminderMessageTemplate: undefined },
        appNow: () => new Date(),
        appDayKey: (now = new Date()) => now.toISOString().slice(0, 10),
        getCurrentMonth: () => 'نوفمبر ٢٠٢٦',
        fmtNum: n => (Number(n) || 0).toLocaleString('en-US'),
        fmtNumRaw: n => (Number(n) || 0).toLocaleString('en-US'),
        fmtNumMessage: require('./helpers/digits.cjs').fmtNumMessage,
        toArabicDigitsMessage: require('./helpers/digits.cjs').toArabicDigitsMessage,
        formatApartmentLabelMessage: require('./helpers/digits.cjs').formatApartmentLabelMessage,
        renderReminderTemplate: (template, values) => String(template || '').replace(/\{([a-z_]+)\}/gi, (match, key) =>
            Object.prototype.hasOwnProperty.call(values, key.toLowerCase()) ? String(values[key.toLowerCase()] ?? '') : ''),
        getReminderMessageTemplate: () => 'مرحباً {name}، متأخرات {amount} ج.م ({count} شهر) عن {months}.',
        formatOverdueDuration: days => (Number(days) > 0 ? `${Number(days)} يومًا` : ''),
        requireManager: () => true,
        toast: () => {},
        esc: v => String(v ?? ''),
        document: { getElementById: () => null },
        localStorage: { getItem: () => null, setItem: () => {} },
        openModal: id => { modals.push(id); },
        window: {
            confirm: () => { confirmed += 1; return true; },
            open: url => { opened.push(url); }
        },
        ...extra
    };
    const api = vm.runInNewContext(
        `${notices}\n({ buildArrearsReminderMessage, sendBulkArrearsReminders, sendArrearsReminderFor, openArrearsRemindersList, cleanPhone, arrearsMonthsMessageLabel })`,
        sandbox,
        { filename: 'arrears-reminder-test.js' }
    );
    return { api, opened, modals, confirmCalls: () => confirmed };
}

function report(residents) {
    return { residents };
}

test('arrears reminders build encoded wa.me links and skip residents without a phone', () => {
    const { api } = loadNotices();
    const messages = report([
        {
            resident: { id: 'r1', name: 'أحمد', apartmentNumber: '١', phone: '01027767039' },
            count: 2, totalDebt: 500, daysOverdue: 45,
            unpaidMonths: [{ month: 'نوفمبر ٢٠٢٦' }, { month: 'ديسمبر ٢٠٢٦' }]
        },
        {
            resident: { id: 'r2', name: 'بلا هاتف', apartmentNumber: '٢', phone: '' },
            count: 1, totalDebt: 250, daysOverdue: 10,
            unpaidMonths: [{ month: 'نوفمبر ٢٠٢٦' }]
        }
    ]).residents.map(api.buildArrearsReminderMessage).filter(Boolean);

    assert.equal(messages.length, 1, 'resident without a phone must be skipped');
    const [message] = messages;
    assert.equal(message.residentId, 'r1');
    assert.equal(message.phone, '201027767039', 'local 0-prefixed numbers become international 20-prefixed');
    assert.match(message.url, /^https:\/\/wa\.me\/201027767039\?text=/);
    const decoded = decodeURIComponent(message.url.split('?text=')[1]);
    assert.match(decoded, /أحمد/);
    assert.match(decoded, /٥٠٠/);
    assert.match(decoded, /٢ شهر/);
    assert.match(decoded, /نوفمبر ٢٠٢٦، ديسمبر ٢٠٢٦/, 'unpaid months are listed together');
    assert.doesNotMatch(message.url, /\s/, 'the message must be URL-encoded');
});

test('the bulk button opens the reminders list instead of opening every WhatsApp tab at once', () => {
    const lateReport = report([
        { resident: { id: 'r1', name: 'أحمد', apartmentNumber: '١', phone: '01027767039' }, count: 1, totalDebt: 100, daysOverdue: 5, unpaidMonths: [{ month: 'نوفمبر ٢٠٢٦' }] }
    ]);
    const { api, opened, modals } = loadNotices({ buildArrearsReport: () => lateReport, getArrearsReportFilters: () => ({}) });
    api.sendBulkArrearsReminders();
    assert.deepEqual(modals, ['arrearsRemindersModal']);
    assert.equal(opened.length, 0, 'nothing is opened until the manager taps send on a row');
});

test('sendArrearsReminderFor opens one WhatsApp chat for the chosen apartment only', () => {
    const lateReport = report([
        { resident: { id: 'r1', name: 'أحمد', apartmentNumber: '١', phone: '01027767039' }, count: 1, totalDebt: 100, daysOverdue: 5, unpaidMonths: [{ month: 'نوفمبر ٢٠٢٦' }] },
        { resident: { id: 'r2', name: 'منى', apartmentNumber: '٣', phone: '01111111111' }, count: 2, totalDebt: 300, daysOverdue: 40, unpaidMonths: [{ month: 'نوفمبر ٢٠٢٦' }] }
    ]);
    const { api, opened } = loadNotices({ buildArrearsReport: () => lateReport, getArrearsReportFilters: () => ({}) });
    api.sendArrearsReminderFor('r2');
    assert.equal(opened.length, 1);
    assert.ok(opened[0].startsWith('https://wa.me/201111111111?text='));
});

test('sendArrearsReminderFor opens nothing for an apartment without a phone or arrears', () => {
    const noPhone = loadNotices({
        buildArrearsReport: () => report([
            { resident: { id: 'r1', name: 'أحمد', apartmentNumber: '١', phone: '' }, count: 1, totalDebt: 100, daysOverdue: 5, unpaidMonths: [{ month: 'نوفمبر ٢٠٢٦' }] }
        ]),
        getArrearsReportFilters: () => ({})
    });
    noPhone.api.sendArrearsReminderFor('r1');
    noPhone.api.sendArrearsReminderFor('missing');
    assert.equal(noPhone.opened.length, 0);
});

test('the reminders list reuses the editable template, marks sent rows and caps the list', () => {
    assert.match(notices, /function openArrearsRemindersList\(/);
    assert.match(notices, /getReminderMessageTemplate\(\)/);
    assert.match(notices, /renderReminderTemplate\(/);
    assert.match(notices, /requireManager\(\)/);
    assert.match(notices, /markArrearsReminderSent/);
    assert.match(notices, /ARREARS_REMINDER_PAGE_SIZE/);
    assert.doesNotMatch(notices, /items?\.forEach\(item => window\.open/, 'never open many tabs at once');
});

test('Amm Abdo understands a reminder command and opens the list without sending anything', () => {
    const assistant = read('js/assistant.js');
    assert.match(assistant, /function parseAssistantReminderCommand\(/);
    assert.match(assistant, /reminder-open-request/);
    assert.match(assistant, /openArrearsRemindersList\(/);
});

test('the arrears panel exposes a bulk WhatsApp reminder button next to the CSV export', () => {
    const panel = html.slice(html.indexOf('id="arrearsPanel"'), html.indexOf('id="auditLogPanel"'));
    assert.match(panel, /data-action="sendBulkArrearsReminders"/);
    assert.match(panel, /data-action="exportArrearsCSV"/);
});

test('Amm Abdo has a once-a-day morning brief and a "ملخص اليوم" command', () => {
    const assistant = read('js/assistant.js');
    assert.match(assistant, /function buildAssistantMorningBriefAnswer\(/);
    assert.match(assistant, /function maybeAppendAssistantMorningBrief\(/);
    assert.match(assistant, /return 'morning_brief'/);
    assert.match(assistant, /function assistantMorningBriefIsDue\(/, 'the brief shows once per day per account, and the day survives a new tab');
    assert.match(assistant, /if \(!assistantCanWrite\(\)\) return false;/, 'manager only');
});

test('cleanPhone accepts Egyptian and international numbers and rejects junk', () => {
    const { api } = loadNotices();
    const cases = [
        ['01012345678', '201012345678'],
        ['010 1234-5678', '201012345678'],
        ['+20 101 234 5678', '201012345678'],
        ['+44 7911 123456', '447911123456'],
        ['0044 7911 123456', '447911123456'],
        ['+1 (415) 555-2671', '14155552671'],
        ['٠١٠١٢٣٤٥٦٧٨', '201012345678'],
        ['abc', ''],
        ['123', ''],
        ['+1234567890123456', ''],
        ['', '']
    ];
    for (const [input, expected] of cases) assert.equal(api.cleanPhone(input), expected, input);
});

test('a long run of unpaid months is summarized so the amount stays readable in WhatsApp', () => {
    const { api } = loadNotices();
    assert.equal(api.arrearsMonthsMessageLabel(['نوفمبر ٢٠٢٦', 'ديسمبر ٢٠٢٦']), 'نوفمبر ٢٠٢٦، ديسمبر ٢٠٢٦');
    assert.equal(api.arrearsMonthsMessageLabel([{ month: 'يناير ٢٠٢٦' }, { month: 'فبراير ٢٠٢٦' }]), 'يناير ٢٠٢٦، فبراير ٢٠٢٦');
    assert.equal(api.arrearsMonthsMessageLabel([]), '');
    const many = ['يناير ٢٠٢٤', 'فبراير ٢٠٢٤', 'مارس ٢٠٢٤', 'أبريل ٢٠٢٤', 'مايو ٢٠٢٤', 'يونيو ٢٠٢٤', 'يوليو ٢٠٢٤'];
    assert.equal(api.arrearsMonthsMessageLabel(many), 'أقدمها يناير ٢٠٢٤');
    const twelve = Array.from({ length: 12 }, (unused, index) => 'شهر ' + (index + 1));
    assert.equal(api.arrearsMonthsMessageLabel(twelve), 'أقدمها شهر 1');
});

test('the consolidated reminders list covers every late apartment, not the arrears report filters', () => {
    const listBody = notices.slice(notices.indexOf('function renderArrearsReminderRows('), notices.indexOf('function toggleArrearsReminderPreview('));
    // The list goes through the helper, which is the unfiltered report minus suspended apartments.
    assert.match(listBody, /getAutomaticArrearsReminderReport\(\)/);
    assert.match(notices.slice(notices.indexOf('function getAutomaticArrearsReminderReport('), notices.indexOf('function renderArrearsReminderRows(')), /buildArrearsReport\(\{\}\)/);
    assert.doesNotMatch(listBody, /getArrearsReportFilters\(\)/, 'a filtered report on screen must not narrow the reminder list');
    const sendBody = notices.slice(notices.indexOf('function sendArrearsReminderFor('), notices.indexOf('function openArrearsRemindersList('));
    assert.match(sendBody, /buildArrearsReport\(\{\}\)/);
    assert.doesNotMatch(sendBody, /getArrearsReportFilters\(\)/, 'a row must send even when the report is filtered elsewhere');
});

test('a month that took a part payment is named in the count while the amount stays exact', () => {
    const { api } = loadNotices({
        getMonthlyDueAmountForMonth: () => 150,
        getReminderMessageTemplate: () => 'مرحباً {name}، متأخرات {amount} ج.م ({count_label}) عن {months}.'
    });
    const built = api.buildArrearsReminderMessage({
        resident: { id: 'r1', name: 'أحمد', apartmentNumber: '١', phone: '01027767039' },
        count: 2, totalDebt: 200, daysOverdue: 40,
        unpaidMonths: [{ month: 'أكتوبر ٢٠٢٦', amount: 50 }, { month: 'نوفمبر ٢٠٢٦', amount: 150 }]
    });
    const decoded = decodeURIComponent(built.url.split('?text=')[1]);
    assert.match(decoded, /٢٠٠/);
    assert.match(decoded, /شهر ودفعة جزئية/, 'one full month plus the partial one');
    assert.doesNotMatch(decoded, /2 شهر/, 'the partial month is not counted as a full month');
});

test('a long run with one part-paid month still reads as speech', () => {
    const { api } = loadNotices({
        getMonthlyDueAmountForMonth: () => 150,
        getReminderMessageTemplate: () => 'مرحباً {name}، متأخرات {amount} ج.م ({count_label}) عن {months}.'
    });
    const months = Array.from({ length: 23 }, (unused, index) => ({ month: 'شهر ' + (index + 1), amount: index === 0 ? 50 : 150 }));
    const built = api.buildArrearsReminderMessage({
        resident: { id: 'r2', name: 'منى', apartmentNumber: '٢', phone: '01111111111' },
        count: 23, totalDebt: 3350, daysOverdue: 400, unpaidMonths: months
    });
    const decoded = decodeURIComponent(built.url.split('?text=')[1]);
    assert.match(decoded, /٢٢ شهر ودفعة جزئية/);
    assert.match(decoded, /٣٬٣٥٠/);
});

test('the reminder text that leaves to residents reads in Arabic-Indic digits', () => {
    const stateSource = read('js/state.js');
    const start = stateSource.indexOf('function formatOverdueDuration(days)');
    const end = stateSource.indexOf('const MANZIL_THEME_LIST', start);
    const { formatOverdueDuration } = vm.runInNewContext(
        stateSource.slice(start, end) + '\n({ formatOverdueDuration })',
        { fmtNumMessage: require('./helpers/digits.cjs').fmtNumMessage }
    );
    // A message that leaves the app reads like the screen: Arabic-Indic digits, «٬» for thousands.
    assert.equal(formatOverdueDuration(5), '٥ أيام');
    assert.equal(formatOverdueDuration(14), '١٤ يومًا');
    assert.equal(formatOverdueDuration(1), 'يوم واحد');
    assert.equal(formatOverdueDuration(0), '');
    assert.match(notices, /duration: [^\n]*formatOverdueDuration\(/, 'the outgoing template uses the same duration wording as the screen');
    const { api } = loadNotices({
        formatOverdueDuration,
        getReminderMessageTemplate: () => 'متأخر {duration} — {amount} ج.م'
    });
    const message = api.buildArrearsReminderMessage({
        resident: { id: 'r1', name: 'أحمد', apartmentNumber: '١', phone: '01027767039' },
        count: 1, totalDebt: 500, daysOverdue: 45, unpaidMonths: [{ month: 'نوفمبر ٢٠٢٦' }]
    });
    const decoded = decodeURIComponent(message.url.split('?text=')[1]);
    assert.equal(decoded, 'متأخر ٤٥ يومًا — ٥٠٠ ج.م');
    // The number a person dials stays Latin so WhatsApp can open the chat.
    assert.match(message.url, /^https:\/\/wa\.me\/201027767039\?text=/);
});
