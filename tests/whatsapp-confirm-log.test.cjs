const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const notices = fs.readFileSync(path.join(root, 'js/notices.js'), 'utf8');
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261201060000_whatsapp_message_log.sql'), 'utf8');
const sqlCode = sql.replace(/--.*$/gm, '');
const UUID = '11111111-1111-4111-8111-111111111111';

function fakeEl() {
  const el = { children: [], listeners: {}, attrs: {}, removed: false };
  el.setAttribute = (k, v) => { el.attrs[k] = v; };
  el.addEventListener = (type, fn) => { el.listeners[type] = fn; };
  el.append = (...kids) => { kids.forEach(kid => { kid.parent = el; el.children.push(kid); }); };
  el.remove = () => {
    el.removed = true;
    const parent = el.parent;
    if (parent && Array.isArray(parent.children)) {
      const at = parent.children.indexOf(el);
      if (at >= 0) parent.children.splice(at, 1);
    }
  };
  return el;
}

function load(extra = {}) {
  const store = new Map();
  const opened = [];
  const toasts = [];
  const dialogs = [];
  const buttons = [];
  const inserts = [];
  const updates = [];
  const ctx = {
    crypto: require('node:crypto').webcrypto,
    activeBuildingId: 'b1', currentUserRole: 'manager',
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    window: { open: url => opened.push(url) },
    toast: (m, t) => toasts.push({ m, t }),
    document: {
      body: { append: el => dialogs.push(el) },
      getElementById: () => null,
      createElement: tag => { const el = fakeEl(); el.tag = tag; if (tag === 'button') buttons.push(el); return el; }
    },
    supabaseClient: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
      from: () => ({
        insert: async row => { inserts.push(row); return { error: null }; },
        update: row => ({ eq: async (c, id) => { updates.push({ row, id }); return { error: null }; } })
      })
    },
    ...extra
  };
  vm.runInNewContext(notices + '\nthis.open = openWhatsAppWithLog; this.read = readWhatsAppLog;', ctx);
  return { ctx, store, opened, toasts, dialogs, buttons, inserts, updates };
}

const entry = over => ({ kind: 'reminder', url: 'https://wa.me/201000000000?text=x', phone: '201000000000', residentId: UUID, apartment: 'شقة 3', ownerName: 'منى', ...over });

test('opening WhatsApp records nothing as sent until the manager answers', () => {
  const t = load();
  let results = 0;
  t.ctx.open(entry({ onResult: () => { results += 1; } }));
  assert.equal(t.opened.length, 1);
  assert.equal(t.dialogs.length, 1, 'the question is shown');
  assert.equal(results, 0);
  assert.equal(t.ctx.read()[0].result, 'opened');
});

test('yes marks it confirmed, no marks it failed, later leaves it opened', () => {
  for (const [index, expected] of [[0, 'confirmed'], [1, 'failed']]) {
    const t = load();
    const got = [];
    t.ctx.open(entry({ onResult: a => got.push(a) }));
    t.buttons[index].listeners.click();
    assert.deepEqual(got, [expected]);
    assert.equal(t.ctx.read()[0].result, expected);
    assert.equal(t.dialogs[0].removed, true);
  }
  const t = load();
  const got = [];
  t.ctx.open(entry({ onResult: a => got.push(a) }));
  t.buttons[2].listeners.click();
  assert.deepEqual(got, []);
  assert.equal(t.ctx.read()[0].result, 'opened');
});

test('the log row is written to the database and its result updated after the answer', async () => {
  const t = load();
  t.ctx.open(entry({ kind: 'receipt', incomeId: UUID, receiptRef: 'AB12', phone: '201000000000' }));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(t.inserts.length, 1);
  assert.equal(t.inserts[0].kind, 'receipt');
  assert.equal(t.inserts[0].income_id, UUID);
  assert.equal(t.inserts[0].receipt_ref, 'AB12');
  assert.equal(t.inserts[0].result, 'opened');
  assert.equal(t.inserts[0].created_by, 'u1');
  t.buttons[0].listeners.click();
  await new Promise(r => setTimeout(r, 0));
  assert.equal(t.updates.length, 1);
  assert.equal(t.updates[0].row.result, 'confirmed');
});

test('a missing table or no network keeps the local log working', async () => {
  const t = load({ supabaseClient: { auth: { getSession: async () => { throw new Error('offline'); } } } });
  t.ctx.open(entry());
  t.buttons[0].listeners.click();
  await new Promise(r => setTimeout(r, 0));
  assert.equal(t.ctx.read()[0].result, 'confirmed');  assert.equal(t.toasts.filter(x => /محفوظ على الجهاز ده/.test(x.m)).length, 1, 'the manager is told the server copy is missing');
  t.ctx.open(entry());
  await new Promise(r => setTimeout(r, 0));
  assert.equal(t.toasts.filter(x => /محفوظ على الجهاز ده/.test(x.m)).length, 1, 'told once per session, not on every tap');
});

test('the local log is capped', () => {
  const t = load();
  // distinct messages, so the double-tap guard does not collapse them
  for (let i = 0; i < 320; i += 1) t.ctx.open(entry({ phone: '2012' + String(i).padStart(8, '0'), url: 'https://wa.me/2012' + String(i).padStart(8, '0') + '?text=x' }));
  assert.equal(t.ctx.read().length, 300);
});

test('no send path marks or records before the answer', () => {
  const reminder = notices.slice(notices.indexOf('function sendArrearsReminderFor('), notices.indexOf('function openArrearsRemindersList('));
  assert.doesNotMatch(reminder.replace(/onResult[\s\S]*$/, ''), /markArrearsReminderSent/);
  assert.match(reminder, /openWhatsAppWithLog\(/);
  const single = notices.slice(notices.indexOf('function sendWhatsAppReminder('), notices.indexOf('function arrearsMonthsMessageLabel') > 0 ? notices.indexOf('function sendWhatsAppReminder(') + 2200 : undefined);
  assert.match(single, /onResult: answer => \{ if \(answer === 'confirmed'\) markArrearsReminderSent/);
  assert.doesNotMatch(notices, /window\.open\(built\.url/);
  const receipt = notices.slice(notices.indexOf('function sendIncomeReceiptOnWhatsApp('));
  assert.match(receipt, /openWhatsAppWithLog\(\{\s*kind: 'receipt'/);
});

test('whatsapp_message_log migration is additive, manager-only and holds no money', () => {
  assert.doesNotMatch(sql, /\b(drop\s+table|drop\s+column|truncate|delete\s+from)/i);
  assert.doesNotMatch(sqlCode, /amount|balance|numeric/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.whatsapp_message_log FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE/);
  assert.match(sql, /GRANT UPDATE \(result, updated_at\)/);
  assert.doesNotMatch(sql, /GRANT[^;]*DELETE/);
  assert.equal((sql.match(/private\.is_building_manager\(building_id\)/g) || []).length >= 3, true);
  assert.match(sql, /created_by = \(SELECT auth\.uid\(\)\)/);
  assert.match(sql, /result IN \('opened', 'confirmed', 'failed'\)/);
});

test('a second message keeps the first question on screen instead of replacing it', () => {
  const els = new Map();
  const bars = [];
  const t = load({
    document: {
      body: { append: el => { els.set(el.id, el); } },
      getElementById: id => els.get(id) || null,
      createElement: tag => {
        const el = fakeEl(); el.tag = tag;
        if (tag !== 'button') bars.push(el);
        return el;
      }
    }
  });
  let firstAnswer = null;
  t.ctx.open(entry({ residentId: UUID, onResult: a => { firstAnswer = a; } }));
  t.ctx.open(entry({ residentId: '22222222-2222-4222-8222-222222222222', phone: '201111111111', url: 'https://wa.me/201111111111?text=y' }));
  const stack = els.get('whatsappSentStack');
  assert.ok(stack, 'the bars live in one stack');
  assert.equal(stack.children.length, 2, 'both questions stay open');
  assert.equal(bars.filter(b => b.id === 'whatsappSentConfirm').length, 2);
  // answering the older question still records its own send
  const firstOverlay = stack.children[0];
  const yes = firstOverlay.children[0].children[2].children[0];
  yes.listeners.click();
  assert.equal(firstAnswer, 'confirmed');
  assert.equal(stack.children.length, 1, 'the answered bar goes, the newer one stays');
});

test('a double tap opens WhatsApp once for the same message', () => {
  const t = load();
  t.ctx.open(entry());
  t.ctx.open(entry());
  assert.equal(t.opened.length, 1, 'one tab for one message');
  assert.equal(t.toasts.filter(x => /اتفتحت/.test(x.m)).length, 1);
});

test('a different apartment a moment later still opens', () => {
  const t = load();
  t.ctx.open(entry());
  t.ctx.open(entry({ residentId: '33333333-3333-4333-8333-333333333333', phone: '201222222222', url: 'https://wa.me/201222222222?text=z' }));
  assert.equal(t.opened.length, 2);
});
