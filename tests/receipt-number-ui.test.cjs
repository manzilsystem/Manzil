const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const access = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');
const supabase = fs.readFileSync(path.join(root, 'js/supabase.js'), 'utf8');

function pick(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') { depth -= 1; if (depth === 0) return source.slice(start, i + 1); }
  }
  throw new Error('unterminated ' + name);
}

test('receiptDisplayRef shows the zero-padded number first and falls back to the reference', () => {
  const context = { toArabicDigits: v => String(v).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[d]) };
  vm.runInNewContext(pick(access, 'receiptDisplayRef') + '\nthis.f = receiptDisplayRef', context);
  // In-app display uses Arabic-Indic digits like every other number.
  assert.equal(context.f({ reference: 'AB12CD34EF56', receiptNo: 12 }), '٠٠١٢ · AB12CD34EF56');
  assert.equal(context.f({ reference: 'AB12CD34EF56', receiptNo: null }), 'AB12CD34EF56');
  assert.equal(context.f({ reference: 'AB12', receiptNo: 0 }), 'AB12');
  assert.equal(context.f({}), '');
  const latin = { toArabicDigits: v => String(v) };
  vm.runInNewContext(pick(access, 'receiptDisplayRef') + '\nthis.f = receiptDisplayRef', latin);
  assert.equal(latin.f({ reference: 'AB12', receiptNo: 12 }), '0012 · AB12');
});

test('every receipt surface uses the stored number, none prints the bare reference', () => {
  assert.doesNotMatch(access, /رقم الإيصال: \$\{esc\(receipt\.reference\)\}/);
  assert.doesNotMatch(access, /إيصال رقم \$\{esc\(receipt\.reference\)\}/);
  assert.match(access, /receiptDisplayRef\(receipt\)/);
  assert.match(access, /reference: toLatinDigits\(withRawDigits\(\(\) => receiptDisplayRef\(receipt\)\)\) \|\| '—'/);
});

test('numbers are looked up by the same key the database uses', () => {
  assert.match(access, /receiptNumberFor\(match \? reference : payment\.id\)/);
});

test('loading numbers never blocks loading or saving, and refreshes after each save', () => {
  const loader = pick(supabase, 'loadReceiptNumbers');
  assert.match(loader, /catch \(error\)/);
  assert.match(supabase, /activeBuildingVersion = Number\(data\.version\);\s+loadReceiptNumbers\(\);/);
  assert.match(supabase, /residentLeaseDetailsQuery,\s+loadReceiptNumbers\(\)/);
});
