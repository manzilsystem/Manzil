const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'supabase/functions/monitor-client-errors/index.ts'),
  'utf8'
);

test('monitor-client-errors validates cron secret', () => {
  assert.match(source, /expectedSecret = Deno\.env\.get\(['"]CRON_SECRET['"]\)/);
  assert.match(source, /safeEqual\(secret, expectedSecret\)/);
  assert.doesNotMatch(source, /secret !== expectedSecret/);
});

test('monitor-client-errors checks client_errors table in last 24h', () => {
  assert.match(source, /\/rest\/v1\/client_errors\?select=id&created_at=gte\./);
  assert.match(source, /24 \* 60 \* 60 \* 1000/);
  assert.doesNotMatch(source, /\bfrom\s*['"]npm:/);
});

test('monitor-client-errors logs error when count exceeds threshold', () => {
  assert.match(source, /threshold = 100/);
  assert.match(source, /errorCount > threshold/);
  assert.match(source, /console\.error.*High error rate/);
});

// الإشعار متوقف: الفنكشن بتعدّ وتطبع بس، ومبتناديش المنتج.
test('monitor-client-errors counts errors and no longer calls the notification RPC', () => {
  assert.match(source, /client_errors\?select=id/);
  assert.doesNotMatch(source, /rpc\/notify_client_error_spike/);
  assert.match(source, /High error rate detected/);
});

// إشعار «معدل الأخطاء عالي» متوقف: مفيش أي حاجة تنادي المنتج تاني.
test('nothing calls the stopped client-error notification producer', () => {
    const root = path.join(__dirname, '..');
    const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'test-results') return [];
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
    const offenders = walk(root)
        .filter(file => /\.(ts|js|cjs|mjs|yml|yaml)$/.test(file))
        .filter(file => !/supabase[\\/]migrations[\\/]/.test(file))
        .filter(file => !/tests[\\/]/.test(file))
        .filter(file => fs.readFileSync(file, 'utf8').includes('notify_client_error_spike'))
        .map(file => path.relative(root, file));
    assert.deepEqual(offenders, [], `these files still call the stopped producer: ${offenders.join(', ')}`);
});
