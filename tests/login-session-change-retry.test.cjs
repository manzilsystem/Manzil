const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'supabase.js'), 'utf8');

function extractFunction(src, name) {
    const start = src.search(new RegExp(`(?:async )?function ${name}\\(`));
    assert.ok(start >= 0, `function ${name} not found`);
    let depth = 0;
    for (let i = src.indexOf('{', start); i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        if (src[i] === '}') {
            depth -= 1;
            if (depth === 0) return src.slice(start, i + 1);
        }
    }
    throw new Error(`unterminated function ${name}`);
}

// الجلسة بتتغيّر وهي بتحمّل (تجديد توكن) فالتحميل بيتلغي. قبل الإصلاح كان المستخدم بيرجع
// لشاشة الدخول من غير أي رسالة حتى لو كلمة المرور صح. الدالة دي بتعيد التحميل مرة واحدة.
function loadRetry(overrides = {}) {
    const calls = { load: 0 };
    const sandbox = {
        activeSession: { user: { id: 'u1' }, access_token: 'a' },
        authGeneration: 7,
        loadState: async () => { calls.load += 1; return true; },
        isCurrentAuthSession: () => true,
        ...overrides
    };
    if (overrides.loadState) {
        const inner = overrides.loadState;
        sandbox.loadState = async (...args) => { calls.load += 1; return inner(...args); };
    }
    const code = `${extractFunction(source, 'reloadStateWithCurrentSession')}\nreloadStateWithCurrentSession`;
    const retry = vm.runInNewContext(code, sandbox);
    return { retry, calls, sandbox };
}

test('a session that changed while loading is reloaded with the current session instead of bouncing to login', async () => {
    const { retry, calls } = loadRetry();
    assert.equal(await retry('u1'), true, 'the retry must report recovery so login continues');
    assert.equal(calls.load, 1, 'the state must be loaded once with the current session');
});

test('the retry reports failure when the second load still fails, so the screen can show a message', async () => {
    const { retry } = loadRetry({ loadState: async () => false });
    assert.equal(await retry('u1'), false);
});

test('the retry reports failure when the reload lands on a stale session again', async () => {
    const { retry } = loadRetry({ isCurrentAuthSession: () => false });
    assert.equal(await retry('u1'), false);
});

test('a different user is never reloaded: that is an account switch, not a token refresh', async () => {
    const { retry, calls } = loadRetry({ activeSession: { user: { id: 'u2' } } });
    assert.equal(await retry('u1'), false);
    assert.equal(calls.load, 0, 'loadState must not run for a different user');
});

test('with no session left there is nothing to reload', async () => {
    const { retry, calls } = loadRetry({ activeSession: null });
    assert.equal(await retry('u1'), false);
    assert.equal(calls.load, 0);
});

test('a throwing reload is treated as failure, not as an unhandled rejection', async () => {
    const { retry } = loadRetry({ loadState: async () => { throw new Error('network'); } });
    assert.equal(await retry('u1'), false);
});

test('the login path no longer bounces to the login screen without a message', () => {
    // الشكل القديم: رجوع صامت من غير أي نص.
    const silentBlock = /if \(!loaded \|\| !isCurrentAuthSession\(session, generation\)\) \{\s*clearAuthenticatedState\(\);\s*setAuthModal\(true\);/;
    assert.ok(!silentBlock.test(extractFunction(source, 'submitSupabaseLogin')),
        'submitSupabaseLogin must not bounce silently');
    const retries = (source.match(/reloadStateWithCurrentSession\(/g) || []).length;
    assert.equal(retries, 3, 'one definition plus the two login paths must call the retry');
    assert.ok(source.includes("setAuthModal(true, 'تعذر تحميل بيانات المبنى، جرّب تدخل تاني.')"),
        'the auth-state listener must show the same clear message');
    assert.ok(source.includes("showSupabaseError('تعذر تحميل بيانات المبنى، جرّب تدخل تاني.')"),
        'the submit path must show the message in the existing error line');
});

test('a load that comes back cancelled is retried, not surfaced as an error', async () => {
    let runs = 0;
    const { retry, calls } = loadRetry({ loadState: async () => { runs += 1; return runs > 1; } });
    assert.equal(await retry('u1'), true, 'the second attempt must recover the session');
    assert.equal(calls.load, 2, 'the retry must run until the load lands');
});

test('the retry is bounded so a real failure still reports quickly', async () => {
    const { retry, calls } = loadRetry({ loadState: async () => false });
    assert.equal(await retry('u1'), false);
    assert.equal(calls.load, 3, 'three attempts, then the caller shows the message');
});
