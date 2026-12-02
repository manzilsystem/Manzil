// An app left open across midnight kept yesterday's day and last month's label: the month summary,
// the collection rate and the arrears badges are computed at render time and nothing re-rendered on a
// date change. The Cairo day is now compared on a timer, on focus and on every clock sync.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const stateSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');

function load({ dialogs = [] } = {}) {
    let renders = 0;
    let now = new Date('2026-11-30T21:55:00.000Z'); // 23:55 in Cairo
    class FixedDate extends Date {
        constructor(...args) { super(...(args.length ? args : [now])); }
        static now() { return now.getTime(); }
    }
    const sandbox = {
        Date: FixedDate,
        document: {
            body: { setAttribute() {}, getAttribute() { return 'dark'; } },
            querySelector: () => null,
            querySelectorAll: () => dialogs,
            getElementById: () => null,
            addEventListener() {}
        },
        renderAll: () => { renders++; }
    };
    const api = vm.runInNewContext(
        `${stateSource}\n({ refreshOnCairoDayChange, appDayKey, setNow: null })`,
        sandbox,
        { filename: 'day-rollover.js' }
    );
    return { api, sandbox, renders: () => renders, setNow: value => { now = value; } };
}

test('the first check only records the day and renders nothing', () => {
    const app = load();
    assert.equal(app.api.refreshOnCairoDayChange(), false);
    assert.equal(app.renders(), 0);
});

test('crossing Cairo midnight re-renders once, and only once', () => {
    const app = load();
    app.api.refreshOnCairoDayChange();
    assert.equal(app.api.appDayKey(), '2026-11-30');
    app.setNow(new Date('2026-11-30T22:05:00.000Z')); // 00:05 on 1 December in Cairo
    assert.equal(app.api.refreshOnCairoDayChange(), true);
    assert.equal(app.renders(), 1);
    assert.equal(app.api.refreshOnCairoDayChange(), false);
    assert.equal(app.renders(), 1);
});

test('an open dialog keeps the screen: the rollover waits for the next check', () => {
    const dialog = { classList: { contains: () => false } };
    const app = load({ dialogs: [dialog] });
    app.api.refreshOnCairoDayChange();
    app.setNow(new Date('2026-11-30T22:05:00.000Z'));
    assert.equal(app.api.refreshOnCairoDayChange(), false);
    assert.equal(app.renders(), 0);
});
