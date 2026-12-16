const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');

function load(nowIso) {
    const fixedNow = new Date(nowIso);
    class FixedDate extends Date {
        constructor(...args) { super(...(args.length ? args : [fixedNow])); }
        static now() { return fixedNow.getTime(); }
    }
    return vm.runInNewContext(
        `${source}\n({ state, getGraceWindowUnpaidMonths, graceWindowUnpaidNotice })`,
        { Date: FixedDate },
        { filename: 'js/state.js' }
    );
}

function seed(app) {
    app.state.subscriptionDueDay = 1;
    app.state.subscriptionGraceDays = 15;
    app.state.residents = [{
        id: 'r1', name: 'Resident 1', apartmentNumber: '1', createdAt: '2026-11-01T00:00:00.000Z',
        monthlyAmount: 100, billingStartMonth: '2026-11-01',
        subscriptionRates: [{ effectiveMonth: '2026-11-01', monthlyAmount: 100 }]
    }];
    app.state.income = [
        { id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 100, date: '2026-11-04T00:00:00.000Z' }
    ];
    app.state.expenses = [];
    app.state.adjustments = [];
}

test('grace notice appears while the month is still inside due day + grace days', () => {
    const app = load('2026-12-12T12:00:00.000Z');
    seed(app);
    const months = app.getGraceWindowUnpaidMonths();
    assert.equal(months.length, 1, 'one month inside the grace window');
    assert.equal(months[0].monthLabel, 'ديسمبر 2026');
    assert.equal(months[0].lastGraceLabel, '16 ديسمبر', 'last grace day comes from due day 1 + 15 days');
    assert.equal(months[0].unpaid, 100);
    const notice = app.graceWindowUnpaidNotice();
    // البيانات نفسها لاتينية (فوق)، والعرض بس هو اللي بيتحوّل عربي-هندي.
    assert.match(notice, /ديسمبر ٢٠٢٦/);
    assert.match(notice, /١٦ ديسمبر/);
    assert.match(notice, /مش محسوب متأخرات/);
    assert.doesNotMatch(notice, /[0-9]/);
});

test('grace notice disappears once the grace days are over', () => {
    const app = load('2026-12-20T12:00:00.000Z');
    seed(app);
    assert.equal(app.getGraceWindowUnpaidMonths().length, 0);
    assert.equal(app.graceWindowUnpaidNotice(), '');
});

test('no notice when the month is fully paid', () => {
    const app = load('2026-12-12T12:00:00.000Z');
    seed(app);
    app.state.income.push({ id: 'i2', residentId: 'r1', month: 'ديسمبر 2026', amount: 100, date: '2026-12-03T00:00:00.000Z' });
    assert.equal(app.graceWindowUnpaidNotice(), '');
});

test('no notice before the due day arrives', () => {
    const app = load('2026-12-12T12:00:00.000Z');
    seed(app);
    app.state.subscriptionDueDay = 20;
    assert.equal(app.graceWindowUnpaidNotice(), '');
});
