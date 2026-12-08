const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const migration = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261103063455_owner_login_rate_limit.sql'),
    'utf8'
);
const hashMigration = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261103105902_key_owner_login_rate_limit_hashes.sql'),
    'utf8'
);
const rateLimitMigration = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261103144117_check_owner_login_rate_limit.sql'),
    'utf8'
);
const loginFunction = fs.readFileSync(
    path.join(root, 'supabase/functions/owner-login/index.ts'),
    'utf8'
);
const pinChangeFunction = fs.readFileSync(
    path.join(root, 'supabase/functions/complete-owner-pin-change/index.ts'),
    'utf8'
);
const client = fs.readFileSync(path.join(root, 'js/supabase.js'), 'utf8');
const { CHECKS } = require('../scripts/check-supabase.cjs');

test('owner login Edge Function does not require a pre-existing JWT', () => {
    // The guarantee is verified live because Branching no longer sends
    // verify_jwt settings from config.toml when it deploys functions.
    const check = CHECKS.find(item => item.id === 'owner-login');
    assert.ok(check, 'check:supabase must probe owner-login without a JWT');
    assert.equal(check.method, 'OPTIONS');
    assert.equal(check.sendKey, false);
    assert.deepEqual(check.expected, [200]);
});

test('functions declared for Branching stay free of heavy npm bundles', () => {
    const config = fs.readFileSync(path.join(root, 'supabase/config.toml'), 'utf8');
    const declared = Array.from(config.matchAll(/^\[functions\.([^\]]+)\]/gm), match => match[1]).sort();
    assert.deepEqual(declared, ['assistant-groq', 'health', 'manager-login', 'monitor-client-errors', 'owner-login']);

    for (const slug of declared) {
        const source = fs.readFileSync(path.join(root, 'supabase/functions', slug, 'index.ts'), 'utf8');
        assert.doesNotMatch(source, /\bfrom\s*['"]npm:/, `${slug} must not import npm packages`);
    }
});

test('owner login attempts are stored privately as hashes with a bounded lockout window', () => {
    assert.ok(hashMigration.includes('DELETE FROM private.owner_login_attempts'));
    assert.match(migration, /CREATE TABLE private\.owner_login_attempts/i);
    assert.match(migration, /phone_hash text PRIMARY KEY CHECK \(phone_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/i);
    assert.match(migration, /ENABLE ROW LEVEL SECURITY/i);
    assert.match(migration, /REVOKE ALL ON TABLE private\.owner_login_attempts FROM PUBLIC, anon, authenticated, service_role/i);
    assert.match(migration, /failed_attempts > 5/i);
    assert.match(migration, /interval '15 minutes'/i);
});

test('only the service role can call the owner login rate-limit RPC', () => {
    assert.match(rateLimitMigration, /REVOKE ALL ON FUNCTION public\.owner_login_rate_limit\(text, text\) FROM PUBLIC, anon, authenticated/i);
    assert.match(rateLimitMigration, /GRANT EXECUTE ON FUNCTION public\.owner_login_rate_limit\(text, text\) TO service_role/i);
});

test('owner login hashes the phone, rate-limits before Auth, and never returns a session for invalid credentials', () => {
    assert.match(loginFunction, /crypto\.subtle\.importKey\([\s\S]*?name: 'HMAC'[\s\S]*?hash: 'SHA-256'/i);
    assert.match(loginFunction, /crypto\.subtle\.sign\('HMAC', key/);
    assert.match(loginFunction, /hashPhone\(phone, serviceRoleKey\)/);
    assert.match(loginFunction, /profiles\?select=id&phone=eq\./);
    assert.match(loginFunction, /building_members\?select=user_id[\s\S]*?role=eq\.owner/);
    assert.match(loginFunction, /p_action: 'attempt'/);
    assert.match(loginFunction, /json\(429,/);
    assert.ok(loginFunction.indexOf("p_action: 'attempt'") < loginFunction.indexOf('loginOwner('), 'the limiter runs before any credential check');
    assert.ok(loginFunction.indexOf("p_action: 'attempt'") < loginFunction.indexOf('profiles?select=id'), 'unknown phone probes must be rate-limited before profile lookup');
    assert.match(loginFunction, /p_action: 'release'/);
    assert.match(loginFunction, /error: 'invalid_credentials'/);
    assert.match(loginFunction, /session:\s*\{[\s\S]*access_token:[\s\S]*refresh_token:/);
    assert.doesNotMatch(loginFunction, /serviceRoleKey.*access_token/i);
});

test('both owner PIN and manager password logins are routed through protected Edge Functions', () => {
    // المالك و المدير بيدخلوا من دالتين محميتين: التحقق من السر (PIN أو كلمة المرور) بيحصل
    // عندنا مع عدّاد محاولات، وبعد أول دخول كلمة مرور Auth بتبقى قيمة مشتقة محدش بيكتبها.
    assert.match(client, /functions\.invoke\('owner-login'/);
    assert.match(client, /functions\.invoke\('manager-login'/);
    assert.match(client, /auth\.setSession\(/);
    assert.doesNotMatch(client, /auth\.signInWithPassword\(/);
});

test('first PIN change shares the same account lockout policy', () => {
    assert.match(pinChangeFunction, /owner_login_rate_limit/);
    assert.match(pinChangeFunction, /p_action: 'attempt'/);
    assert.match(pinChangeFunction, /p_action: 'success'/);
    assert.match(pinChangeFunction, /p_action: 'release'/);
});


test('temporary Auth outages do not consume or clear owner PIN failure counters', () => {
    const outageBranch = loginFunction.slice(loginFunction.indexOf("outcome.kind === 'unavailable'"), loginFunction.indexOf('const accessToken'));
    assert.match(outageBranch, /releaseAttempt\(supabaseUrl, serviceRoleKey, phoneHash/);
    assert.match(outageBranch, /login_unavailable/);
    assert.doesNotMatch(outageBranch, /p_action: 'success'/);
    assert.match(loginFunction, /p_action: 'release'/);
    const shared = fs.readFileSync(path.join(root, 'supabase/functions/_shared/owner-credentials.ts'), 'utf8');
    assert.match(shared, /const isCredentialRejection = \(status: number\) => status === 400 \|\| status === 401/);
    assert.match(shared, /auth_signin_\$\{legacy\.status\}/);

    assert.match(pinChangeFunction, /outcome\.kind === 'unavailable'[\s\S]*?releaseAttempt\(\)[\s\S]*?login_unavailable/);
});

test('rate limiter releases transient reservations without consuming a failed PIN attempt', () => {
    assert.match(rateLimitMigration, /p_action NOT IN \('attempt', 'release', 'success'\)/);
    assert.match(rateLimitMigration, /p_action = 'release'/);
    assert.match(rateLimitMigration, /failed_attempts = GREATEST\(0, failed_attempts - 1\)/);
    assert.match(rateLimitMigration, /IF v_failed_attempts >= 5 THEN/);
    assert.match(rateLimitMigration, /RETURN jsonb_build_object\('allowed', false, 'retry_after_seconds', 900\)/);
});
