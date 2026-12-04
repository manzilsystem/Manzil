// Runs the real WhatsApp builders with one fixed data set. The snapshot in
// tests/fixtures/wa-main-snapshot.json was produced by main's code (Latin fmtNum, no wrapper).
const vm = require('node:vm');

function run(noticesSource, helpers) {
    const opened = [];
    const fields = {};
    const sandbox = {
        state: {
            buildingName: 'عمارة ١٢ النور',
            defaultSubscription: 1250.5,
            reminderMessageTemplate: undefined,
            residents: [
                { id: 'r1', name: 'أحمد ٣', apartmentNumber: '١٠', phone: '01027767039' },
                { id: 'r2', name: 'Mona 2', apartmentNumber: '7', phone: '01027767039' }
            ],
            income: [
                { id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 1250.5, date: '2026-11-05', purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: 'دفعة ١٢' },
                { id: 'i2', residentId: 'r2', month: 'نوفمبر ٢٠٢٦', amount: 300, date: '2026-11-06', purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' }
            ]
        },
        getCurrentMonth: () => 'نوفمبر 2026',
        renderReminderTemplate: (template, values) => String(template || '').replace(/\{([a-z_]+)\}/gi, (m, key) => String(values[key.toLowerCase()] ?? '')),
        getReminderMessageTemplate: () => '{name} | {apartment} | {amount} | {count} | {count_label} | {days} | {duration} | {months} | {building}',
        formatOverdueDuration: days => (Number(days) > 0 ? `${Number(days)} أيام` : ''),
        formatOverdueDurationLatin: days => (Number(days) > 0 ? `${Number(days)} أيام` : ''),
        calculateCumulativeDebt: () => ({ count: 2, totalDebt: 3350.5, daysOverdue: 45, unpaidMonths: ['نوفمبر 2026', 'ديسمبر ٢٠٢٦'], unpaidMonthDetails: [] }),
        getIncomePaymentMethodLabel: () => 'نقدًا',
        getReceiptThankYouMessage: () => 'شكرًا لكم',
        formatDate: iso => new Date(iso).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' }),
        formatApartmentLabel: v => `شقة ${v}`,
        requireManager: () => true,
        toast: () => {},
        esc: v => String(v ?? ''),
        document: { getElementById: id => (fields[id] ||= { value: '' }) },
        localStorage: { getItem: () => null, setItem: () => {} },
        window: { open: url => { opened.push(decodeURIComponent(String(url).split('?text=')[1] || '')); } },
        ...helpers
    };
    const api = vm.runInNewContext(`${noticesSource}\n({ applyNoticeTemplate, buildArrearsReminderMessage, sendWhatsAppReminder, sendIncomeReceiptOnWhatsApp })`, sandbox);
    api.applyNoticeTemplate('monthly_sub');
    const out = { noticeTemplate: fields.noticeInput.value };
    out.arrears = [{ resident: sandbox.state.residents[0], count: 2, totalDebt: 3350.5, daysOverdue: 45, unpaidMonths: [{ month: 'نوفمبر 2026' }, { month: 'ديسمبر ٢٠٢٦' }] }].map(api.buildArrearsReminderMessage).filter(Boolean).map(m => decodeURIComponent(m.url.split('?text=')[1]));
    api.sendWhatsAppReminder('r1');
    api.sendIncomeReceiptOnWhatsApp('i1');
    api.sendIncomeReceiptOnWhatsApp('i2');
    out.opened = opened;
    return out;
}
module.exports = { run };
