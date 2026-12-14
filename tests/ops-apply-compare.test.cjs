'use strict';
// محاكاة بس لمسار المقارنة داخل نفس التشغيل: psql مزيّف بيطلّع حالات جاهزة وبيسجّل استدعاءاته.
// مفيش اتصال ولا تطبيق على إنتاج ولا حاجة تتكتب خارج temp.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'ops-apply-compare.sh');
const VERSION = '20261215100000';
const SENTINEL_URL = 'postgresql://user:SENTINEL_PW_123@db.sentinel.example:5432/postgres';

const BEFORE = [
    'object|private.helper', 'trigger|t_one', 'ledger|20261210170000',
    'count|residents|22', 'digest|income|aaa', 'invariant|none|0',
].join('\n');
const AFTER_OK = `${BEFORE}\nobject|private.new_helper\nledger|${VERSION}`;

function setup({ before = BEFORE, after = AFTER_OK, failOn = '' } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'opsim-'));
    const migrations = path.join(dir, 'migrations');
    fs.mkdirSync(migrations);
    fs.writeFileSync(path.join(migrations, '20261210170000_old.sql'), '-- old');
    fs.writeFileSync(path.join(migrations, `${VERSION}_new.sql`), '-- new');
    fs.writeFileSync(path.join(dir, 'before.txt'), before);
    fs.writeFileSync(path.join(dir, 'after.txt'), after);
    fs.writeFileSync(path.join(dir, 'expectations.json'), JSON.stringify({}));
    const fake = path.join(dir, 'fake-psql.sh');
    fs.writeFileSync(fake, `#!/usr/bin/env bash
dir="${dir}"
args="$*"
if [[ "$args" == *"--single-transaction"* ]]; then
  echo APPLY >> "$dir/calls.log"
  [ "${failOn}" = "apply" ] && { echo "ERROR: boom host=db.sentinel.example password=SENTINEL_PW_123" >&2; exit 3; }
  exit 0
fi
n=$(cat "$dir/n" 2>/dev/null || echo 0); n=$((n+1)); echo $n > "$dir/n"
if [ $n -eq 1 ]; then echo READ_BEFORE >> "$dir/calls.log"; [ "${failOn}" = "before" ] && { echo "ERROR host=db.sentinel.example" >&2; exit 2; }; cat "$dir/before.txt"
else echo READ_AFTER >> "$dir/calls.log"; [ "${failOn}" = "after" ] && exit 2; cat "$dir/after.txt"; fi
`, { mode: 0o755 });
    return { dir, migrations, fake };
}

function run(ctx, env = {}) {
    const result = spawnSync('bash', [SCRIPT], {
        encoding: 'utf8',
        env: {
            PATH: process.env.PATH, DB_URL: SENTINEL_URL, VERSION, PSQL_BIN: ctx.fake,
            MIGRATIONS_DIR: ctx.migrations, EXPECTATIONS: path.join(ctx.dir, 'expectations.json'), ...env,
        },
    });
    const calls = fs.existsSync(path.join(ctx.dir, 'calls.log'))
        ? fs.readFileSync(path.join(ctx.dir, 'calls.log'), 'utf8').trim().split('\n') : [];
    return { ...result, out: `${result.stdout}${result.stderr}`, calls };
}

test('مسار سليم: قبل ثم تطبيق ثم بعد بالترتيب، والنتيجة نجاح، ومفيش قيم ولا اتصال في المخرج', () => {
    const r = run(setup());
    assert.strictEqual(r.status, 0, r.out);
    assert.deepStrictEqual(r.calls, ['READ_BEFORE', 'APPLY', 'READ_AFTER']);
    assert.match(r.out, /النتيجة: نجاح/);
    assert.doesNotMatch(r.out, /SENTINEL|sentinel\.example|aaa/);
});

test('بصمة جدول اتغيّرت من غير ما الهجرة تقول: فشل، من غير أي قيمة', () => {
    const r = run(setup({ after: AFTER_OK.replace('digest|income|aaa', 'digest|income|LEAKVAL777').replace('count|residents|22', 'count|residents|987123') }));
    assert.strictEqual(r.status, 1, r.out);
    assert.match(r.out, /النتيجة: فشل/);
    assert.match(r.out, /digest\|income/);
    assert.doesNotMatch(r.out, /LEAKVAL777|987123|aaa|SENTINEL/);
});

test('البصمة المسموح بتغيّرها في ops/production-expectations بتعدّي', () => {
    const ctx = setup({ after: AFTER_OK.replace('digest|income|aaa', 'digest|income|bbb') });
    fs.writeFileSync(path.join(ctx.dir, 'expectations.json'), JSON.stringify({ [VERSION]: { digest_may_change: ['income'] } }));
    const r = run(ctx);
    assert.strictEqual(r.status, 0, r.out);
    assert.match(r.out, /النتيجة: نجاح/);
});

test('قراية «قبل» فشلت: ما يتطبّقش حاجة، ورسالة الخطأ الخام ما بتتطبعش', () => {
    const r = run(setup({ failOn: 'before' }));
    assert.strictEqual(r.status, 1);
    assert.deepStrictEqual(r.calls, ['READ_BEFORE']);
    assert.doesNotMatch(r.out, /SENTINEL|sentinel\.example/);
    assert.match(r.out, /ما اتنفّذ حاجة/);
});

test('التطبيق فشل: مقارنة ما اتنفّذتش وده مكتوب فشل مش نجاح، ومفيش تسريب', () => {
    const r = run(setup({ failOn: 'apply' }));
    assert.strictEqual(r.status, 1);
    assert.deepStrictEqual(r.calls, ['READ_BEFORE', 'APPLY']);
    assert.match(r.out, /المقارنة ما اتنفّذتش/);
    assert.doesNotMatch(r.out, /النتيجة: نجاح|SENTINEL|sentinel\.example|boom/);
});

test('قراية «بعد» فشلت بعد التطبيق: فشل صريح بيقول راجع يدويًا، مش نجاح', () => {
    const r = run(setup({ failOn: 'after' }));
    assert.strictEqual(r.status, 1);
    assert.deepStrictEqual(r.calls, ['READ_BEFORE', 'APPLY', 'READ_AFTER']);
    assert.match(r.out, /اتطبّقت/);
    assert.doesNotMatch(r.out, /النتيجة: نجاح/);
});

test('مقارنة غايبة (حالة بعد فاضية) مش بتتحسب نجاح', () => {
    const r = run(setup({ after: '' }));
    assert.notStrictEqual(r.status, 0);
    assert.doesNotMatch(r.out, /النتيجة: نجاح/);
});

test('نسخة غلط أو ملف هجرة مش موجود: ما يتنفّذش أي استدعاء لقاعدة', () => {
    const ctx = setup();
    for (const version of ['bad', '20261215999999']) {
        const r = run(ctx, { VERSION: version });
        assert.strictEqual(r.status, 1);
        assert.deepStrictEqual(r.calls, []);
    }
});

test('الاتصال مش بيتطبع ولا بيتحط في ملفات خارج temp، والـtemp بيتمسح', () => {
    const ctx = setup();
    const before = new Set(fs.readdirSync(os.tmpdir()));
    const r = run(ctx);
    assert.doesNotMatch(r.out, /SENTINEL|sentinel\.example/);
    const created = fs.readdirSync(os.tmpdir()).filter(name => !before.has(name) && name.startsWith('tmp.'));
    assert.deepStrictEqual(created, []);
});
