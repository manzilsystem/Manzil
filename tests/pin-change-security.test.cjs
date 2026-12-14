const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const migration = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261101174507_restrict_profile_updates.sql'),
    'utf8'
);
const client = fs.readFileSync(path.join(root, 'js/supabase.js'), 'utf8');
const edgeFunction = fs.readFileSync(
    path.join(root, 'supabase/functions/complete-owner-pin-change/index.ts'),
    'utf8'
);
const credentialLayer = fs.readFileSync(
    path.join(root, 'supabase/functions/_shared/owner-credentials.ts'),
    'utf8'
);
const credentialMigration = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261201040000_owner_pin_credentials.sql'),
    'utf8'
);
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('authenticated clients cannot update profile rows or the first-login flag directly', () => {
    assert.match(migration, /drop policy if exists profiles_update_self on public\.profiles/i);
    assert.match(migration, /revoke update on table public\.profiles from public, anon, authenticated/i);
    assert.doesNotMatch(
        client,
        /from\(['"]profiles['"]\)\s*\.update\s*\(\s*\{\s*must_change_pin\s*:/i
    );
});

test('owner data stays behind the PIN gate in RLS and the client does not preload it', () => {
    assert.match(migration, /create or replace function private\.owner_pin_change_complete\(\)/i);
    assert.match(migration, /profile\.must_change_pin is true/i);
    for (const policy of [
        'buildings_select_members',
        'residents_manager_or_owner_select',
        'income_manager_or_owner_select',
        'notices_members_select',
    ]) {
        const policyStart = migration.indexOf(`alter policy ${policy}`);
        assert.notEqual(policyStart, -1, `migration must update ${policy}`);
        const nextPolicyStart = migration.indexOf('\nalter policy ', policyStart + 1);
        const policySql = migration.slice(policyStart, nextPolicyStart === -1 ? undefined : nextPolicyStart);
        assert.match(policySql, /owner_pin_change_complete\(\)/);
    }
    // التحميل اتقسم: loadState() بوابة/إعادة محاولة، وloadStateOnce() هي اللي بتحمّل.
    const loadState = client.match(/async function loadStateOnce\(\) \{[\s\S]*?\n\}/)?.[0];
    assert.ok(loadState, 'loadStateOnce must exist');
    assert.ok(
        loadState.indexOf('if (ownerMustChangePin)') < loadState.indexOf(".from('buildings')"),
        'the client must stop before loading building data when PIN change is required'
    );
});

test('first PIN change requires the current PIN and goes through the protected server function', () => {
    assert.match(html, /id="currentOwnerPin"/);
    assert.match(html, /id="currentOwnerPin"[^>]*maxlength="8"/);
    assert.match(client, /functions\.invoke\(['"]complete-owner-pin-change['"]/);
    assert.match(client, /current_pin:\s*currentPin/);
    // Both the forced first-login change and a voluntary change from the owner's settings go
    // through this function; ownership and a usable phone are the gate, not must_change_pin.
    assert.match(edgeFunction, /if \(!profile \|\| !isE164Phone\(profile\.phone\)\)/);
    assert.doesNotMatch(edgeFunction, /pin_change_not_required/);
    assert.match(edgeFunction, /normalizePin\(payload\.current_pin, true\)/);
    assert.match(edgeFunction, /normalizePin\(payload\.new_pin\)/);
    assert.match(edgeFunction, /\.eq\(['"]role['"],\s*['"]owner['"]\)/);
    assert.match(edgeFunction, /currentPin === newPin/);
    assert.match(edgeFunction, /changeOwnerPin\(/);
    assert.match(edgeFunction, /owner_login_rate_limit/);
    assert.match(edgeFunction, /crypto\.subtle\.importKey\([\s\S]*?name: 'HMAC'/i);
    assert.match(edgeFunction, /hashPhone\(profile\.phone, serviceRoleKey\)/);
    assert.match(client, /errorCode === 'rate_limited'/);
    assert.match(client, /showFirstOwnerPinChange\(.*retryMinutes/);
    assert.match(edgeFunction, /p_action: 'attempt'/);
    assert.match(edgeFunction, /p_action: 'success'/);
    // The credential layer (supabase/functions/_shared/owner-credentials.ts) commits the
    // hash change and must_change_pin = false in one RPC, then PUTs the derived Auth
    // password (best-effort; a failed PUT is repaired at the next login).
    assert.match(credentialMigration, /owner_pin_credential_change[\s\S]*?must_change_pin = false/);
    assert.match(credentialLayer, /auth\/v1\/admin\/users/);
    // The PIN itself must never become the Auth password.
    assert.doesNotMatch(edgeFunction, /password:\s*newPin/);
    assert.doesNotMatch(edgeFunction, /updateUserById/);
    // Without a pepper the change fails closed instead of falling back to PIN-as-password.
    assert.match(edgeFunction, /outcome\.kind === 'legacy_no_pepper'[\s\S]*?503/);
    // The client tolerates the legacy uncertain-completion codes from older deployments.
    assert.match(client, /errorCode === 'pin_update_status_unknown'/);
    assert.match(client, /errorCode === 'pin_update_failed'/);
    const retryStart = client.indexOf("if (errorCode === 'pin_updated_retry_required')");
    const retryEnd = client.indexOf("\n        if (errorCode === 'pin_update_status_unknown')", retryStart);
    const retryBranch = client.slice(retryStart, retryEnd);
    assert.ok(retryStart >= 0 && retryEnd > retryStart, 'client must reconcile profile state after an uncertain completion response');
    assert.ok(retryBranch.indexOf('await loadState()') < retryBranch.indexOf('showFirstOwnerPinChange'));
});

const firstLoginGate = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261206141500_owner_first_login_gate.sql'),
    'utf8'
);

test('a legacy owner is forced to choose a new PIN on their first login', () => {
    const createFn = firstLoginGate.match(
        /create or replace function public\.owner_pin_credential_create[\s\S]*?\$function\$;/i
    )?.[0];
    assert.ok(createFn, 'the migration must redefine owner_pin_credential_create');
    assert.match(createFn, /if v_version is null then\s*return null;/i);
    assert.match(createFn, /update public\.profiles set must_change_pin = true where id = p_user_id/i);
    assert.ok(
        createFn.indexOf('if v_version is null') < createFn.indexOf('must_change_pin = true'),
        'a losing racer must not reopen the gate'
    );
    // The legacy branch of the login still writes the hash, so it now closes the gate too.
    assert.match(credentialLayer, /const version = await b\.createCredential\(userId, await hashPin\(pin\)\)/);
});

test('every owner-readable table sits behind the first-login gate', () => {
    for (const policy of ['owner_payment_reports_owner_select', 'owner_payment_report_income_read']) {
        const start = firstLoginGate.indexOf(`alter policy ${policy}`);
        assert.notEqual(start, -1, `migration must update ${policy}`);
        const next = firstLoginGate.indexOf('\nalter policy ', start + 1);
        const sql = firstLoginGate.slice(start, next === -1 ? undefined : next);
        assert.match(sql, /owner_pin_change_complete\(\)/);
    }
    // The manager branch of the income policy must stay open while an owner is gated.
    const incomeSql = firstLoginGate.slice(firstLoginGate.indexOf('alter policy owner_payment_report_income_read'));
    assert.ok(
        incomeSql.indexOf('is_building_manager') < incomeSql.indexOf('owner_pin_change_complete'),
        'the manager read must not depend on the owner gate'
    );
});
