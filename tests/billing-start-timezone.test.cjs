// A resident created just after Cairo midnight belongs to the Cairo month, whatever timezone the
// device running the app is in. Reading the creation month off the device clock pushed the billing
// start a month back on any device west of Cairo and invented a full month of arrears.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const stateSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');

function load() {
    return vm.runInNewContext(
        `${stateSource}\n({ getResidentBillingStartKey, appDayKey, appNow })`,
        {},
        { filename: 'billing-start-timezone.js' }
    );
}

test('a resident created just after Cairo midnight starts billing in the Cairo month', () => {
    const app = load();
    // 00:30 on 1 November in Cairo is still 31 October in UTC.
    assert.equal(app.getResidentBillingStartKey({ createdAt: '2026-11-01T00:30:00+02:00' }), '2026-11-01');
    assert.equal(app.getResidentBillingStartKey({ createdAt: '2026-11-01T00:30:00.000Z' }), '2026-11-01');
});

test('a resident created late on the last Cairo day stays in that month', () => {
    const app = load();
    // 23:30 on 31 October in Cairo is already 1 November in UTC, and must not roll forward.
    assert.equal(app.getResidentBillingStartKey({ createdAt: '2026-10-31T23:30:00+02:00' }), '2026-10-01');
});

test('an explicit billing start month still wins over the creation date', () => {
    const app = load();
    assert.equal(
        app.getResidentBillingStartKey({ createdAt: '2026-11-01T00:30:00+02:00', billingStartMonth: '2026-01-01' }),
        '2026-01-01'
    );
});

test('an unreadable creation date yields no billing start instead of a wrong month', () => {
    const app = load();
    assert.equal(app.getResidentBillingStartKey({ createdAt: 'not-a-date' }), null);
});
