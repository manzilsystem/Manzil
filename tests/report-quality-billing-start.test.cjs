const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sources = ['js/state.js', 'js/reports/core/shared.js'].map(read).join('\n');
const fixedNow = new Date('2024-05-15T12:00:00.000Z');

class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}

// The report quality check («فحص جودة التقارير») names apartments whose billing start falls after a month
// that already carries a subscription payment: that payment stays in the period report and the cashbox but
// disappears from the annual summary, the apartments report and the statement. Read only, one pass over the
// income, and the note says what to fix.
function load(income = [], residents = []) {
    const note = { textContent: '', className: '' };
    const meter = { textContent: '', classList: { classes: new Set(), toggle(name, on) { on ? this.classes.add(name) : this.classes.delete(name); } } };
    const sandbox = {
        Date: FixedDate,
        console,
        document: { getElementById: id => (id === 'reportQualityNote' ? note : id === 'reportQualityMeter' ? meter : null) },
        getCashAccountLabel: code => code || '',
        getIncomePurposeLabel: purpose => purpose || '',
        toast() {}
    };
    sandbox.globalThis = sandbox;
    const api = vm.runInNewContext(
        `${sources}\n({ state, getBillingStartAfterPaymentResidents, runReportQualityCheck })`,
        sandbox,
        { filename: 'js/reports/core/shared.js' }
    );
    api.state.residents = residents;
    api.state.income = income;
    api.state.expenses = [];
    api.state.adjustments = [];
    return { ...api, note, meter };
}

function resident(id, apartmentNumber, billingStartMonth) {
    return {
        id, name: `ساكن ${apartmentNumber}`, apartmentNumber,
        monthlyAmount: 100,
        createdAt: '2024-01-01T00:00:00.000Z',
        billingStartMonth,
        subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 100 }]
    };
}

const payment = (id, residentId, month, amount = 100) => ({ id, residentId, month, amount, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-03-06T00:00:00.000Z' });

test('an apartment billed from a month after its first payment is listed', () => {
    const app = load([payment('i1', 'r1', 'مارس 2024')], [resident('r1', '7', '2024-05-01')]);
    const gaps = app.getBillingStartAfterPaymentResidents();
    assert.equal(gaps.length, 1);
    assert.equal(gaps[0].resident.apartmentNumber, '7');
    assert.equal(gaps[0].paidMonthKey, '2024-03-01');
    assert.equal(gaps[0].startMonthKey, '2024-05-01');
});

test('an apartment billed from the same month or earlier is not listed', () => {
    const app = load(
        [payment('i1', 'r1', 'مارس 2024'), payment('i2', 'r2', 'مارس 2024')],
        [resident('r1', '7', '2024-03-01'), resident('r2', '8', '2024-01-01')]
    );
    assert.equal(app.getBillingStartAfterPaymentResidents().length, 0);
});

test('the earliest payment is the one reported', () => {
    const app = load(
        [payment('i1', 'r1', 'أبريل 2024'), payment('i2', 'r1', 'فبراير 2024'), payment('i3', 'r1', 'مايو 2024')],
        [resident('r1', '7', '2024-06-01')]
    );
    assert.equal(app.getBillingStartAfterPaymentResidents()[0].paidMonthKey, '2024-02-01');
});

test('non-subscription, zero and other apartments\' payments are ignored', () => {
    const app = load(
        [
            { ...payment('i1', 'r1', 'مارس 2024'), purposeCode: 'development' },
            payment('i2', 'r1', 'فبراير 2024', 0),
            payment('i3', 'r2', 'فبراير 2024')
        ],
        [resident('r1', '7', '2024-05-01')]
    );
    assert.equal(app.getBillingStartAfterPaymentResidents().length, 0);
});

test('the quality note names the apartment and says what to fix', () => {
    const app = load([payment('i1', 'r1', 'مارس 2024')], [resident('r1', '7', '2024-05-01')]);
    const clean = app.runReportQualityCheck();
    assert.equal(clean, false);
    assert.match(app.note.textContent, /شقة ٧/);
    assert.match(app.note.textContent, /ملخص السنة/);
    assert.match(app.note.textContent, /صحّح بداية المحاسبة/);
    assert.ok(app.meter.classList.classes.has('is-warn'));
});

test('a clean building still reads as clean', () => {
    const app = load([payment('i1', 'r1', 'مارس 2024')], [resident('r1', '7', '2024-03-01')]);
    assert.equal(app.runReportQualityCheck(), true);
    assert.match(app.note.textContent, /كلها سليمة/);
    assert.equal(app.meter.classList.classes.has('is-warn'), false);
});

test('more than three apartments are summarised without listing them all', () => {
    const residents = ['1', '2', '3', '4', '5'].map((n, i) => resident(`r${i}`, n, '2024-05-01'));
    const income = residents.map((item, i) => payment(`i${i}`, item.id, 'مارس 2024'));
    const app = load(income, residents);
    assert.equal(app.getBillingStartAfterPaymentResidents().length, 5);
    app.runReportQualityCheck();
    assert.match(app.note.textContent, /وغيرها/);
});

test('a large building stays fast and bounded', () => {
    const residents = Array.from({ length: 200 }, (_, i) => resident(`r${i}`, String(i + 1), '2024-05-01'));
    const income = [];
    for (let i = 0; i < 20000; i += 1) income.push(payment(`i${i}`, `r${i % 200}`, 'مارس 2024'));
    const app = load(income, residents);
    // The bound is about the check's own work, so it is measured in CPU time. Wall-clock time also counts the
    // moments the runner had this process paused, which is what made this assertion flake on a busy machine:
    // the same commit measured 119 ms alone, 431 ms with four test files in parallel and 1030 ms with eight,
    // with no code change between them.
    const cpuBefore = process.cpuUsage();
    const started = Date.now();
    app.runReportQualityCheck();
    const cpuUsed = process.cpuUsage(cpuBefore);
    const cpuMs = (cpuUsed.user + cpuUsed.system) / 1000;
    assert.ok(cpuMs < 500, `the check must not block the screen (used ${cpuMs.toFixed(0)} ms of CPU)`);
    // A hang is still caught: the same call has to return in wall-clock time too.
    assert.ok(Date.now() - started < 5000, 'the check must finish, not hang');
});
