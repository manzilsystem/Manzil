'use strict';
// اختبار PostgreSQL حقيقي ومعزول لـscripts/ops-apply-compare.sh: قاعدة محلية مؤقتة، بيانات وهمية، بنية ledger مماثلة.
// بيشتغل بس لو PG_TEST_URL متحدد (مثلاً postgresql://postgres@127.0.0.1:54329/postgres). مفيش اتصال بإنتاج ولا staging.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const BASE = process.env.PG_TEST_URL;
const skip = BASE ? false : 'PG_TEST_URL is not set';
const SCRIPT = path.join(__dirname, '..', 'scripts', 'ops-apply-compare.sh');
const FIXTURE = path.join(__dirname, 'fixtures', 'ops-state-fixture.sql');
const VERSION = '20261215100000';
let counter = 0;

function psql(url, args) {
    return spawnSync('psql', [url, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', ...args], { encoding: 'utf8' });
}
function withDb(name) {
    const u = new URL(BASE);
    u.pathname = `/${name}`;
    return u.toString();
}
function newDb() {
    counter += 1;
    const name = `opsim_${process.pid}_${counter}`;
    assert.strictEqual(psql(BASE, ['-c', `create database ${name}`]).status, 0);
    const url = withDb(name);
    assert.strictEqual(psql(url, ['-f', FIXTURE]).status, 0);
    return { name, url };
}
function dropDb(db) { psql(BASE, ['-c', `drop database if exists ${db.name}`]); }
function query(db, sql) { return psql(db.url, ['-c', sql]).stdout.trim(); }

function scenario(sql, { expectations = {}, dbUrl, mutate } = {}) {
    const db = newDb();
    if (mutate) mutate(db);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pgsim-'));
    fs.mkdirSync(path.join(dir, 'migrations'));
    fs.writeFileSync(path.join(dir, 'migrations', '20261210170000_old.sql'), '-- old');
    fs.writeFileSync(path.join(dir, 'migrations', `${VERSION}_new.sql`), sql);
    fs.writeFileSync(path.join(dir, 'expectations.json'), JSON.stringify(expectations));
    const r = spawnSync('bash', [SCRIPT], {
        encoding: 'utf8',
        env: { PATH: process.env.PATH, DB_URL: dbUrl || db.url, VERSION, MIGRATIONS_DIR: path.join(dir, 'migrations'), EXPECTATIONS: path.join(dir, 'expectations.json') },
    });
    return { db, r, out: `${r.stdout}${r.stderr}` };
}
const ledgerHas = db => query(db, `select count(*) from supabase_migrations.schema_migrations where version='${VERSION}'`) === '1';
const objectExists = (db, name) => query(db, `select count(*) from pg_proc where proname='${name}'`) === '1';

test('تطبيق سليم: الأوبجكت والـledger في نفس الترانزاكشن والنتيجة نجاح', { skip }, () => {
    const { db, r, out } = scenario('create function private.new_helper() returns int language sql as $$ select 3 $$;');
    try {
        assert.strictEqual(r.status, 0, out);
        assert.match(out, /النتيجة: نجاح/);
        assert.ok(objectExists(db, 'new_helper') && ledgerHas(db));
    } finally { dropDb(db); }
});

test('هجرة بتعدّل مبالغ الدخل من غير إعلان: فشل مقارنة من غير قيم، والتطبيق ماتراجعش (كشف مش منع)', { skip }, () => {
    const { db, r, out } = scenario('update public.income set amount = amount + 987654;');
    try {
        assert.strictEqual(r.status, 1, out);
        assert.match(out, /النتيجة: فشل/);
        assert.match(out, /digest\|income/);
        assert.doesNotMatch(out, /987654|1087654|\d{32}/);
        assert.ok(ledgerHas(db));
    } finally { dropDb(db); }
});

test('نفس التعديل مع إعلانه في expectations بيعدّي', { skip }, () => {
    const { db, r, out } = scenario('update public.income set amount = amount + 5;', { expectations: { [VERSION]: { digest_may_change: ['income'] } } });
    try {
        assert.strictEqual(r.status, 0, out);
        assert.match(out, /النتيجة: نجاح/);
    } finally { dropDb(db); }
});

test('ترانزاكشن واحدة: خطأ بعد إنشاء أوبجكت يتراجع كله (لا أوبجكت ولا ledger) من غير تفاصيل الخطأ', { skip }, () => {
    const { db, r, out } = scenario('create function private.half_done() returns int language sql as $$ select 9 $$;\nselect * from table_that_does_not_exist_zz;');
    try {
        assert.strictEqual(r.status, 1, out);
        assert.match(out, /ما اتطبّقتش/);
        assert.doesNotMatch(out, /النتيجة: نجاح|table_that_does_not_exist_zz|relation|ERROR|127\.0\.0\.1/);
        assert.ok(!objectExists(db, 'half_done'));
        assert.ok(!ledgerHas(db));
    } finally { dropDb(db); }
});

test('صف ledger مكرر: الإدراج يفشل فالهجرة كلها تتراجع', { skip }, () => {
    const { db, r, out } = scenario('create function private.dup_helper() returns int language sql as $$ select 4 $$;', {
        mutate: db => psql(db.url, ['-c', `insert into supabase_migrations.schema_migrations (version) values ('${VERSION}')`]),
    });
    try {
        assert.strictEqual(r.status, 1, out);
        assert.ok(!objectExists(db, 'dup_helper'));
        assert.doesNotMatch(out, /duplicate|ERROR|النتيجة: نجاح/);
    } finally { dropDb(db); }
});

test('هجرة تكسر استعلام الحالة: بتتطبّق، وقراية «بعد» بتفشل، والتبليغ بيقول اتطبّقت والمقارنة ما اتنفّذتش', { skip }, () => {
    const { db, r, out } = scenario('alter table public.notifications rename to notifications_old;');
    try {
        assert.strictEqual(r.status, 1, out);
        assert.match(out, /اتطبّقت/);
        assert.match(out, /المقارنة ما اتنفّذتش/);
        assert.doesNotMatch(out, /النتيجة: نجاح|notifications|relation|ERROR/);
        assert.ok(ledgerHas(db));
    } finally { dropDb(db); }
});

test('الحالة «قبل» مش مقروءة: ما اتطبّقش حاجة', { skip }, () => {
    const { db, r, out } = scenario('create function private.never() returns int language sql as $$ select 1 $$;', {
        mutate: db => psql(db.url, ['-c', 'alter table public.income rename to income_gone']),
    });
    try {
        assert.strictEqual(r.status, 1, out);
        assert.match(out, /ما اتنفّذ حاجة/);
        assert.ok(!objectExists(db, 'never') && !ledgerHas(db));
    } finally { dropDb(db); }
});

test('إشعار شغل بلا مسار (invariant): فشل من غير العدد', { skip }, () => {
    const { db, r, out } = scenario("insert into public.notifications values (77, 'work', null);");
    try {
        assert.strictEqual(r.status, 1, out);
        assert.match(out, /invariant\|work_notifications_without_path/);
        assert.doesNotMatch(out, /النتيجة: نجاح/);
    } finally { dropDb(db); }
});

test('اتصال مش شغال: فشل موحد، من غير اسم سيرفر أو كلمة سر', { skip }, () => {
    const { db, r, out } = scenario('create function private.nope() returns int language sql as $$ select 1 $$;', {
        dbUrl: 'postgresql://postgres:SENTINEL_PW_123@127.0.0.1:1/postgres',
    });
    try {
        assert.strictEqual(r.status, 1, out);
        assert.doesNotMatch(out, /SENTINEL|127\.0\.0\.1|connection|refused/);
        assert.ok(!objectExists(db, 'nope'));
    } finally { dropDb(db); }
});
