// A new apartment's first subscription rate used to start from the device clock: created just
// after Cairo midnight on a device in another timezone, the price started a whole month early.
// The month now comes from the Cairo clock, whatever timezone the device runs in.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
// المصدر بيتكتب في ملف بدل ما يتبعت كوسيط سطر أوامر: لينكس بيحدد طول الوسيط الواحد
// بـ128 كيلوبايت، فـstate.js أول ما يعدّي الحد ده الاختبار بيفشل بـE2BIG من غير أي عيب في الكود.
const stateSourcePath = path.join(os.tmpdir(), `manzil-state-${process.pid}.js`);
fs.writeFileSync(stateSourcePath, stateSource);
const crudSource = fs.readFileSync(path.join(root, 'js', 'crud.js'), 'utf8');

// Cairo midnight on 1 November 2026 is still 31 October in UTC and in Los Angeles.
const JUST_AFTER_CAIRO_MIDNIGHT = '2026-10-31T22:30:00.000Z';
const LATE_ON_THE_LAST_CAIRO_DAY = '2026-10-31T20:00:00.000Z';

function rateMonthInZone(timeZone, instant, billingStartMonth) {
    const script = `
        const fs = require('node:fs');
        const vm = require('node:vm');
        const source = fs.readFileSync(${JSON.stringify(stateSourcePath)}, 'utf8');
        const app = vm.runInNewContext(source + '\\n({ residentFirstRateMonthKey, appNow })', {}, { filename: 'state.js' });
        const instant = Date.parse(${JSON.stringify(instant)});
        process.stdout.write(JSON.stringify({
            month: app.residentFirstRateMonthKey(${JSON.stringify(billingStartMonth)}, app.appNow(instant)),
            local: new Date(instant).getFullYear() + '-' + String(new Date(instant).getMonth() + 1).padStart(2, '0')
        }));
    `;
    const out = execFileSync(process.execPath, ['-e', script], { env: { ...process.env, TZ: timeZone } });
    return JSON.parse(String(out));
}

for (const timeZone of ['UTC', 'America/Los_Angeles']) {
    test(`a new apartment created just after Cairo midnight starts its price in the Cairo month (${timeZone})`, () => {
        const result = rateMonthInZone(timeZone, JUST_AFTER_CAIRO_MIDNIGHT);
        assert.notEqual(result.local, '2026-11', `the device clock in ${timeZone} still reads October, which is the bug`);
        assert.equal(result.month, '2026-11-01');
    });

    test(`a new apartment created late on the last Cairo day stays in that month (${timeZone})`, () => {
        assert.equal(rateMonthInZone(timeZone, LATE_ON_THE_LAST_CAIRO_DAY).month, '2026-10-01');
    });

    test(`an earlier billing start still wins over the creation month (${timeZone})`, () => {
        assert.equal(rateMonthInZone(timeZone, JUST_AFTER_CAIRO_MIDNIGHT, '2026-08-01').month, '2026-08-01');
    });

    test(`a billing start later than the creation month does not move the first rate (${timeZone})`, () => {
        assert.equal(rateMonthInZone(timeZone, JUST_AFTER_CAIRO_MIDNIGHT, '2027-01-01').month, '2026-11-01');
    });
}

test('creating an apartment reads the rate month from the Cairo clock, not from new Date()', () => {
    const createPath = crudSource.slice(crudSource.indexOf('function saveResident'), crudSource.indexOf('const rateMonthKey'));
    assert.ok(createPath.length > 0, 'the apartment create path must exist');
    assert.match(crudSource, /const rateMonthKey = residentFirstRateMonthKey\(billingStartMonth\);/);
    assert.ok(!crudSource.includes('getLocalMonthKey(createdAt)'), 'the device clock must not decide the rate month');
});
