const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const access = fs.readFileSync(path.join(__dirname, '..', 'js/access.js'), 'utf8');

test('the ring number is the total due now: what is left of the month plus the earlier arrears', () => {
    assert.match(access, /const totalDueNow = Math\.round\(\(Math\.round\(remainingThisMonth \* 100\) \+ Math\.round\(previousArrears \* 100\)\)\) \/ 100/);
    assert.match(access, /ow-ring-number[^>]*>\$\{fmtNum\(totalDueNow\)\}/);
});

test('the breakdown line and the caption name the month', () => {
    assert.match(access, /منه \$\{fmtNum\(remainingThisMonth\)\} اشتراك \$\{esc\(monthName\)\} \+ \$\{fmtNum\(previousArrears\)\} متأخرات/);
    assert.match(access, /من اشتراك \$\{esc\(monthName\)\}/);
    assert.doesNotMatch(access, /من اشتراك الشهر<\/p>/);
});

test('the payment report to the manager carries the same total, with the arrears months beside the month', () => {
    assert.match(access, /const reportAmount = totalDueNow/);
    assert.match(access, /data-arrears="\$\{esc\(previousArrears > 0 \? reportArrearsMonths : ''\)\}"/);
    assert.match(access, /arrears && month \? ' عن شهر ' \+ monthText \+ ' و' \+ arrears/);
});
