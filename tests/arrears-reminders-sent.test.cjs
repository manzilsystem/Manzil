const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const notices = fs.readFileSync(path.join(root, 'js/notices.js'), 'utf8');
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261201030000_arrears_reminders_sent.sql'), 'utf8');

function slice(from, to) {
  const a = notices.indexOf(from);
  const b = notices.indexOf(to);
  assert.ok(a >= 0 && b > a, from);
  return notices.slice(a, b);
}

function sandbox(local, remote, building = 'b1') {
  const store = new Map(Object.entries(local || {}));
  const context = {
    activeBuildingId: building, currentUserRole: 'manager',
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    appDayKey: () => '2026-12-01',
    supabaseClient: null,
    store
  };
  vm.runInNewContext(slice('function getArrearsReminderSentKey', 'const ARREARS_FOLLOWUP_DAYS')
    + `\narrearsReminderSentRemote = ${JSON.stringify(remote || {})}; arrearsReminderSentRemoteBuilding = '${building}';`
    + '\nthis.read = readArrearsReminderSent; this.mark = markArrearsReminderSent;', context);
  return context;
}

test('a mark made by another manager shows here, and the newer date wins', () => {
  const key = 'manzil:b1:arrears-reminders-sent';
  const ctx = sandbox({ [key]: JSON.stringify({ r1: '2026-11-28', r2: '2026-11-30' }) }, { r1: '2026-11-30', r3: '2026-11-29' });
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.read())), { r1: '2026-11-30', r2: '2026-11-30', r3: '2026-11-29' });
});

test('remote marks of another building are ignored', () => {
  const ctx = sandbox({}, { r1: '2026-11-30' }, 'b1');
  ctx.activeBuildingId = 'b2';
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.read())), {});
});

test('marking works with no network and still writes the local copy', () => {
  const ctx = sandbox({}, {});
  ctx.mark('r9');
  assert.equal(JSON.parse(ctx.store.get('manzil:b1:arrears-reminders-sent')).r9, '2026-12-01');
});

test('reminders_sent migration is additive and manager-only', () => {
  assert.doesNotMatch(sql, /\b(drop\s+table|drop\s+column|truncate|delete\s+from)/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.arrears_reminders_sent FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE/);
  assert.doesNotMatch(sql, /GRANT[^;]*DELETE/);
  assert.equal((sql.match(/private\.is_building_manager\(building_id\)/g) || []).length >= 3, true);
  assert.match(sql, /sent_by = \(SELECT auth\.uid\(\)\)/);
});

function remoteContext(client, building = 'b1') {
  const context = {
    activeBuildingId: building, currentUserRole: 'manager', supabaseClient: client,
    localStorage: { getItem: () => null, setItem: () => {} }, appDayKey: () => '2026-12-01'
  };
  vm.runInNewContext(slice('let arrearsReminderSentRemote', 'function markArrearsReminderSent')
    + '\nthis.load = loadArrearsRemindersSent; this.push = pushArrearsReminderSent; this.get = () => arrearsReminderSentRemote;', context);
  return context;
}

test('remote marks are read in pages, so more than 1000 apartments are all seen', async () => {
  const rows = Array.from({ length: 2300 }, (_, i) => ({ resident_id: 'r' + String(i).padStart(4, '0'), sent_on: '2026-11-30' }));
  const ranges = [];
  const client = { from: () => {
    const q = { select: () => q, eq: () => q, order: () => q, range: (a, b) => { ranges.push([a, b]); return Promise.resolve({ data: rows.slice(a, b + 1), error: null }); } };
    return q;
  } };
  const ctx = remoteContext(client);
  await ctx.load();
  assert.equal(Object.keys(ctx.get()).length, 2300);
  assert.deepEqual(ranges, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test('a push keeps the building it started in even if the active building changes while waiting', async () => {
  let written = null;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const client = {
    auth: { getSession: async () => { await gate; return { data: { session: { user: { id: 'u1' } } } }; } },
    from: () => ({ upsert: async row => { written = row; return { error: null }; } })
  };
  const ctx = remoteContext(client, 'b1');
  const pending = ctx.push('r1', '2026-12-01');
  ctx.activeBuildingId = 'b2';
  release();
  await pending;
  assert.equal(written.building_id, 'b1');
});

test('a slow load does not overwrite marks after the building changed', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const client = { from: () => { const q = { select: () => q, eq: () => q, order: () => q, range: async () => { await gate; return { data: [{ resident_id: 'r1', sent_on: '2026-11-30' }], error: null }; } }; return q; } };
  const ctx = remoteContext(client, 'b1');
  const pending = ctx.load();
  ctx.activeBuildingId = 'b2';
  release();
  await pending;
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.get())), {});
});
