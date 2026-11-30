const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

// The day key must be the Cairo calendar day on any device timezone. Each case runs in its own
// process because the device timezone is fixed when the process starts.
const root = path.join(__dirname, '..');
const script = `
const fs = require('node:fs'); const vm = require('node:vm');
const state = fs.readFileSync('${path.join(root, 'js', 'state.js').replace(/\\/g, '/')}', 'utf8');
const notices = fs.readFileSync('${path.join(root, 'js', 'notices.js').replace(/\\/g, '/')}', 'utf8');
const store = {};
const ctx = { console, Date, Intl, toast() {}, document: undefined,
  localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } };
vm.createContext(ctx);
vm.runInContext(state + '\\n' + notices.slice(notices.indexOf('function markArrearsReminderSent')), ctx);
const out = {};
for (const iso of JSON.parse(process.env.INSTANTS)) out[iso] = ctx.appDayKey(ctx.appNow(Date.parse(iso)));
vm.runInContext("function getArrearsReminderSentKey() { return 'k'; }", ctx);
vm.runInContext("function readArrearsReminderSent() { return { r1: '2026-11-27' }; }", ctx);
out.status = JSON.stringify(vm.runInContext("getArrearsReminderStatus('r1', appNow(Date.parse('2026-11-30T21:30:00Z')))", ctx));
console.log(JSON.stringify(out));
`;

// Cairo is UTC+2 on these dates. Cairo local times: 00:30, 12:00, 21:30 and 23:59 on 30 Nov 2026.
const instants = ['2026-11-29T22:30:00Z', '2026-11-30T10:00:00Z', '2026-11-30T19:30:00Z', '2026-11-30T21:59:00Z'];
const zones = ['Africa/Cairo', 'UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Asia/Tokyo', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'];

for (const zone of zones) {
    test(`appDayKey is the Cairo day on a ${zone} device`, () => {
        const run = spawnSync(process.execPath, ['-e', script], { env: { ...process.env, TZ: zone, INSTANTS: JSON.stringify(instants) }, encoding: 'utf8' });
        assert.equal(run.status, 0, run.stderr);
        const out = JSON.parse(run.stdout);
        assert.deepEqual(instants.map(iso => out[iso]), ['2026-11-30', '2026-11-30', '2026-11-30', '2026-11-30']);
        // Last reminder 27 Nov, now 23:30 Cairo on 30 Nov: three days, a follow-up, on every device.
        assert.equal(JSON.parse(out.status).days, 3);
        assert.equal(JSON.parse(out.status).kind, 'followup');
    });
}
