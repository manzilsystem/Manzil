const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const access = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');
const supabase = fs.readFileSync(path.join(root, 'js/supabase.js'), 'utf8');
const reportFn = access.slice(access.indexOf('function reportOwnerPayment('), access.indexOf('function recordOwnerPaymentReportForOwner('));

test('reporting a payment records it, not just a WhatsApp message', () => {
  // The RPC has existed since 20261202130000_owner_payment_reports.sql but nothing
  // called it, so manager reports queue never saw an owner's report (audit F14).
  assert.match(supabase, /rpc\('owner_report_payment'/);
  assert.match(reportFn, /recordOwnerPaymentReportForOwner\(\{ resident, amount, month \}\)/);
});

test('WhatsApp still opens inside the user gesture, before the network call', () => {
  const openAt = reportFn.indexOf('openOwnerWhatsApp(');
  const recordAt = reportFn.indexOf('recordOwnerPaymentReportForOwner(');
  assert.ok(openAt > -1 && recordAt > openAt, 'WhatsApp must open first so the browser does not block the tab');
});

test('the report carries the building, apartment, amount and month key', () => {
  assert.match(supabase, /p_building_id: buildingId/);
  assert.match(supabase, /p_resident_id: residentId/);
  assert.match(supabase, /p_amount: Math\.round\(value \* 100\) \/ 100/);
  assert.match(access, /monthLabelToKey\(month\)/);
  assert.ok(access.includes('/^\\d{4}-\\d{2}$/.test(monthKey)'), 'month must be a YYYY-MM key or null');
});

test('the payment method is left for the manager to decide at acceptance', () => {
  assert.match(access, /method: null/);
});

test('a failed save is told to the owner instead of failing silently', () => {
  assert.match(access, /too_many_pending/);
  assert.match(access, /مااتسجلش في التطبيق/);
  assert.match(access, /\.catch\(\(\) => \{\}\)/);
});

test('an invalid or missing amount never reaches the RPC', () => {
  assert.match(supabase, /if \(!Number\.isFinite\(value\) \|\| value <= 0\) return \{ ok: false, reason: 'invalid_amount' \}/);
  assert.match(access, /if \(!Number\.isFinite\(value\) \|\| value <= 0\) return;/);
});
