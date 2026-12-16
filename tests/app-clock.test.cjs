const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');

const state = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');
const start = state.indexOf("const APP_TIME_ZONE");
const end = state.indexOf("if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {\n    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startServerClockSync");
assert.ok(start > 0 && end > start, 'clock helpers found in js/state.js');
const clockSource = state.slice(start, end);
const monthStart = state.indexOf('function getCurrentMonth()');
const monthSource = state.slice(monthStart, state.indexOf('\n', monthStart));

// Runs the real helpers in a fresh process so the device timezone really differs.
function run(deviceZone, script) {
    const code = `
        const fmtNum = n => String(n);
        const monthsNames = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
        ${clockSource}
        ${monthSource}
        const wall = d => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join('-');
        ${script}`;
    return execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ: deviceZone }, encoding: 'utf8' }).trim();
}

const zones = ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Africa/Cairo'];

const formatDateStart = state.indexOf('function formatDate(iso)');
assert.ok(formatDateStart > 0, 'formatDate found in js/state.js');
const formatDateSource = state.slice(formatDateStart, state.indexOf('\n', formatDateStart));

// The print/PDF report is what he signs, so its dates must be the Cairo day like the screen, CSV and Excel.
test('formatDate prints the Cairo day whatever the device timezone is', () => {
    // 23:00 UTC on 3 November is already 4 November 01:00 in Cairo; on a non-Cairo device it is still 3 November.
    const script = `
        ${formatDateSource}
        console.log(formatDate('2026-11-03T23:00:00.000Z'));`;
    const cairo = run('Africa/Cairo', script);
    assert.equal(cairo, '٤ نوفمبر ٢٠٢٦');
    for (const zone of zones) {
        assert.equal(run(zone, script), cairo, zone);
    }
});

test('appNow reads Cairo wall time whatever the device timezone is', () => {
    for (const zone of zones) {
        // 2026-12-31 22:30 UTC is already 2027-01-01 00:30 in Cairo (UTC+2): the month flips for Cairo.
        assert.equal(run(zone, "console.log(wall(appNow(Date.UTC(2026, 11, 31, 22, 30))))"), '2027-1-1-0-30', zone);
        // 31 January 21:59 UTC is 23:59 in Cairo, one minute later it is 1 February.
        assert.equal(run(zone, "console.log(wall(appNow(Date.UTC(2027, 0, 31, 21, 59))))"), '2027-1-31-23-59', zone);
        assert.equal(run(zone, "console.log(wall(appNow(Date.UTC(2027, 0, 31, 22, 0))))"), '2027-2-1-0-0', zone);
    }
});

test('appNow follows Cairo daylight saving changes', () => {
    for (const zone of zones) {
        // Egypt moves to UTC+3 on the last Friday of April 2026 (24 April, 00:00 -> 01:00) and back on 29 October.
        assert.equal(run(zone, "console.log(wall(appNow(Date.UTC(2026, 3, 23, 21, 59))))"), '2026-4-23-23-59', zone);
        assert.equal(run(zone, "console.log(wall(appNow(Date.UTC(2026, 3, 23, 22, 0))))"), '2026-4-24-1-0', zone);
        // Summer offset is +3: 30 April 21:30 UTC is already 1 May 00:30 in Cairo.
        assert.equal(run(zone, "console.log(wall(appNow(Date.UTC(2026, 3, 30, 21, 30))))"), '2026-5-1-0-30', zone);
        assert.equal(run(zone, "console.log(wall(appNow(Date.UTC(2026, 9, 29, 20, 59))))"), '2026-10-29-23-59', zone);
        assert.equal(run(zone, "console.log(wall(appNow(Date.UTC(2026, 9, 29, 21, 30))))"), '2026-10-29-23-30', zone);
        assert.equal(run(zone, "console.log(wall(appNow(Date.UTC(2026, 9, 30, 22, 0))))"), '2026-10-31-0-0', zone);
    }
});

test('the current month label comes from Cairo time, not the device timezone', () => {
    // 30 November 2026 23:30 in Los Angeles is 1 December 09:30 in Cairo.
    const script = `
        const real = Date.now; Date.now = () => Date.UTC(2026, 11, 1, 7, 30);
        const RealDate = Date;
        globalThis.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(Date.UTC(2026, 11, 1, 7, 30)); } static now() { return Date.UTC(2026, 11, 1, 7, 30); } static UTC(...a) { return RealDate.UTC(...a); } static parse(v) { return RealDate.parse(v); } };
        console.log(getCurrentMonth());`;
    assert.equal(run('America/Los_Angeles', script), 'ديسمبر 2026');
    assert.equal(run('Africa/Cairo', script), 'ديسمبر 2026');
});

test('a device clock far from the server is replaced by server time and warns', () => {
    const script = `
        const real = Date.UTC(2026, 10, 30, 12, 0);
        // device clock two days behind the server
        console.log(applyServerClock(real, real - 2 * 86400000), clockOffsetMs === 2 * 86400000);
        const RealDate = Date;
        const now = appNow(real - 2 * 86400000 + clockOffsetMs);
        console.log(wall(now));
        // within five minutes nothing changes
        console.log(applyServerClock(real, real - 4 * 60000), clockOffsetMs);
        // just over five minutes is corrected
        console.log(applyServerClock(real, real - 5 * 60000 - 1), clockOffsetMs);`;
    assert.equal(run('UTC', script), 'true true\n2026-11-30-14-0\ntrue 0\ntrue 300001');
});

test('syncServerClock reads the Date header of a signed-in Supabase response, ignores failures and never calls without a session', () => {
    const script = `
        const SUPABASE_URL = 'https://example.supabase.co';
        const SUPABASE_PUBLISHABLE_KEY = 'public-key';
        const calls = [];
        const devNow = Date.now();
        globalThis.fetch = async (url, opts) => { calls.push([url, opts.method, opts.headers.apikey, opts.headers.Authorization]); return { headers: { get: () => new Date(devNow + 3 * 3600 * 1000).toUTCString() } }; };
        (async () => {
            console.log(await syncServerClock(), calls.length);
            console.log(await syncServerClock('user-token'), Math.abs(clockOffsetMs - 3 * 3600 * 1000) < 3000, calls[0].join(' '));
            globalThis.fetch = async () => { throw new Error('offline'); };
            console.log(await syncServerClock('user-token'), Math.abs(clockOffsetMs - 3 * 3600 * 1000) < 3000);
            globalThis.fetch = async () => ({ headers: { get: () => null } });
            console.log(await syncServerClock('user-token'));
        })();`;
    assert.equal(run('UTC', script), 'false 0\ntrue true https://example.supabase.co/rest/v1/profiles?select=id&limit=0 HEAD public-key Bearer user-token\nfalse true\nfalse');
});

test('month, arrears and assistant paths read appNow, not the raw device clock', () => {
    const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    for (const [file, pattern] of [
        ['js/state.js', /function getCurrentMonth\(\) \{ const d = appNow\(\)/],
        ['js/state.js', /function isSubscriptionMonthOverdue\(monthLabel, now = appNow\(\)\)/],
        ['js/state.js', /function calculateCumulativeDebt[\s\S]*?const now = appNow\(\);/],
        ['js/notices.js', /function getArrearsReminderStatus\(residentId, now = appNow\(\)\)/],
        ['js/crud.js', /function getLocalMonthKey\(date = appNow\(\)\)/],
        ['js/assistant.js', /function answerAssistantQuery\(text, now = appNow\(\)\)/]
    ]) assert.match(read(file), pattern, file);
    assert.doesNotMatch(read('js/assistant.js'), /now = new Date\(\)/);
});
