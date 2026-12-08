const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const fixedNow = new Date('2024-05-15T12:00:00.000Z');

class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}

// The billing start is the month an apartment starts being charged. Moving it later than a month that
// already carries a payment hides that payment from the annual summary, the apartments report and the
// statement while the period report and the cashbox still show it. These tests pin the rule the forms use
// to refuse that change, and the exception that keeps unrelated edits possible on an apartment already in
// that state.
function load() {
    const stubs = `
        function getCashAccountLabel(code) { return code || ''; }
        function getIncomePurposeLabel(purpose) { return purpose || ''; }
        function toast() {}
    `;
    return vm.runInNewContext(
        `${stubs}\n${stateSource}\n({ state, getFirstPaidMonthBefore, getBillingStartPaymentConflict,
            billingStartPaymentConflictMessage })`,
        { Date: FixedDate, console },
        { filename: 'js/state.js' }
    );
}

function payment(residentId, month, amount, purposeCode = 'subscription') {
    return { id: `i-${month}-${amount}`, residentId, month, amount, purposeCode, cashAccountCode: 'main', date: '2024-03-06T00:00:00.000Z' };
}

test('a start month after an existing payment is refused', () => {
    const app = load();
    app.state.income = [payment('r1', 'مارس 2024', 100)];
    assert.equal(app.getBillingStartPaymentConflict({ id: 'r1' }, '2024-04-01', ''), '2024-03-01');
});

test('the earliest paid month is the one reported', () => {
    const app = load();
    app.state.income = [payment('r1', 'مارس 2024', 100), payment('r1', 'فبراير 2024', 100), payment('r1', 'أبريل 2024', 100)];
    assert.equal(app.getFirstPaidMonthBefore('r1', '2024-06-01'), '2024-02-01');
});

test('a payment on or after the new start does not block the change', () => {
    const app = load();
    app.state.income = [payment('r1', 'مايو 2024', 100)];
    assert.equal(app.getBillingStartPaymentConflict({ id: 'r1' }, '2024-04-01', ''), null);
});

test('another apartment\'s payments never block this one', () => {
    const app = load();
    app.state.income = [payment('r2', 'مارس 2024', 100)];
    assert.equal(app.getBillingStartPaymentConflict({ id: 'r1' }, '2024-04-01', ''), null);
});

test('a non-subscription payment does not block the change', () => {
    const app = load();
    app.state.income = [payment('r1', 'مارس 2024', 100, 'development')];
    assert.equal(app.getBillingStartPaymentConflict({ id: 'r1' }, '2024-04-01', ''), null);
});

test('a zero or negative payment does not block the change', () => {
    const app = load();
    app.state.income = [payment('r1', 'مارس 2024', 0)];
    assert.equal(app.getBillingStartPaymentConflict({ id: 'r1' }, '2024-04-01', ''), null);
});

test('an apartment already in that state keeps its unrelated edits', () => {
    const app = load();
    // The payment sits before the stored start: the state is already inconsistent, so renaming the
    // apartment must not be refused by this rule.
    app.state.income = [payment('r1', 'مارس 2024', 100)];
    assert.equal(app.getBillingStartPaymentConflict({ id: 'r1' }, '2024-06-01', '2024-05-01'), null);
});

test('moving the start back to the first paid month is allowed', () => {
    const app = load();
    app.state.income = [payment('r1', 'مارس 2024', 100)];
    assert.equal(app.getBillingStartPaymentConflict({ id: 'r1' }, '2024-03-01', '2024-05-01'), null);
});

test('a payment on a suspended month still blocks the change', () => {
    const app = load();
    app.state.income = [payment('r1', 'مارس 2024', 100)];
    const resident = { id: 'r1', billingStatus: { status: 'suspended', sinceMonth: '2024-03-01', reviewMonth: '2024-06-01', reason: 'vacant', note: '' } };
    assert.equal(app.getBillingStartPaymentConflict(resident, '2024-04-01', ''), '2024-03-01');
});

test('the message names the month and says what to do first', () => {
    const app = load();
    const message = app.billingStartPaymentConflictMessage('2024-03-01');
    assert.match(message, /مارس 2024/);
    assert.match(message, /ملخص السنة/);
    assert.match(message, /صحّح الدفعة/);
});
