const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const ownerLogin = read('supabase/functions/owner-login/index.ts');
const pinChange = read('supabase/functions/complete-owner-pin-change/index.ts');
const manageAccess = read('supabase/functions/manage-owner-access/index.ts');

test('owner-login stays public but rate-limits every syntactically valid probe', () => {
    assert.doesNotMatch(ownerLogin, /request\.headers\.get\('Authorization'\)/);
    assert.doesNotMatch(ownerLogin, /auth\.getUser/);
    assert.match(ownerLogin, /callRateLimit\(supabaseUrl, serviceRoleKey,[\s\S]*?p_phone_hash: phoneHash,[\s\S]*?p_action: 'attempt'/);
    assert.match(ownerLogin, /hashPhone\(phone, serviceRoleKey\)/);
    assert.match(ownerLogin, /crypto\.subtle\.importKey[\s\S]*?'HMAC', hash: 'SHA-256'/);
    assert.match(ownerLogin, /rateLimit\?\.allowed !== true[\s\S]*?429, \{ error: 'rate_limited'/);
    assert.match(ownerLogin, /'Retry-After': String\(retryAfter\)/);
    // Attempts are counted before the profile lookup so unknown numbers cannot bypass lockout.
    const attemptIndex = ownerLogin.indexOf("p_action: 'attempt'");
    const profileIndex = ownerLogin.indexOf('profiles?select=id');
    assert.ok(attemptIndex > 0 && profileIndex > attemptIndex, 'rate limit must run before the profile lookup');
});

test('owner-login never reveals whether a phone or account exists', () => {
    const invalidCredentialResponses = ownerLogin.match(/error: 'invalid_credentials'/g) || [];
    assert.ok(invalidCredentialResponses.length >= 3, 'unknown phone, missing membership, and bad PIN share one error');
    assert.doesNotMatch(ownerLogin, /user_not_found|account_not_found|phone_not_registered/);
});

test('owner-login releases attempts on infrastructure failures and resets on success', () => {
    assert.match(ownerLogin, /p_action: 'release'/);
    assert.match(ownerLogin, /p_action: 'success'/);
});

test('owner-login does not log credentials or PIN material', () => {
    assert.doesNotMatch(ownerLogin, /console\.(?:log|error|warn)\([^)]*\bpin\b/i);
    assert.doesNotMatch(ownerLogin, /console\.(?:log|error|warn)\([^)]*payload/i);
});

test('complete-owner-pin-change requires a verified owner session and an owner profile', () => {
    const unauthorizedIndex = pinChange.indexOf("return json(401, { error: 'unauthorized' })");
    const getUserIndex = pinChange.indexOf('auth.getUser(token)');
    assert.ok(unauthorizedIndex > 0 && getUserIndex > unauthorizedIndex, 'Bearer token must be verified before use');
    // The gate is ownership plus a usable phone: the forced first-login change and a voluntary
    // change from the owner's own settings both come through here, and both must prove the
    // current PIN. The must_change_pin flag no longer decides access.
    assert.match(pinChange, /if \(!profile \|\| !isE164Phone\(profile\.phone\)\)[\s\S]*?owner_only/);
    assert.doesNotMatch(pinChange, /pin_change_not_required/);
    assert.match(pinChange, /\.eq\('role', 'owner'\)/);
    assert.match(pinChange, /owner_login_rate_limit/);
    assert.match(pinChange, /changeOwnerPin\(/);
    assert.match(fs.readFileSync(path.join(root, 'supabase/functions/_shared/owner-credentials.ts'), 'utf8'), /check\.userId !== undefined && check\.userId !== userId/);
});

test('complete-owner-pin-change commits the credential change atomically and never stores the PIN as the Auth password', () => {
    // The shared credential layer commits hash + gate in one RPC, then PUTs the derived password.
    assert.match(pinChange, /changeOwnerPin\(/);
    assert.doesNotMatch(pinChange, /password:\s*newPin/);
    assert.doesNotMatch(pinChange, /updateUserById/);
    // Without a pepper the change fails closed (503) instead of storing the PIN as password.
    assert.match(pinChange, /outcome\.kind === 'legacy_no_pepper'[\s\S]*?503/);
    assert.match(pinChange, /owner_pin_change_refused_without_pepper/);
});

test('manage-owner-access is manager-only and scoped to the caller building', () => {
    const unauthorizedIndex = manageAccess.indexOf("return json(401, { error: 'unauthorized' })");
    const membershipIndex = manageAccess.indexOf(".eq('role', 'manager')");
    const residentIndex = manageAccess.indexOf(".from('residents')");
    assert.ok(unauthorizedIndex > 0 && membershipIndex > unauthorizedIndex && residentIndex > membershipIndex,
        'caller verification and manager membership must precede resident access');
    assert.match(manageAccess, /\.eq\('building_id', membership\.building_id\)/);
    assert.match(manageAccess, /must_change_pin: true/);
    assert.match(manageAccess, /temporary_pin: temporaryPin/);
    assert.match(manageAccess, /first_login_pin_change_required: true/);
});

test('manage-owner-access compensates failed provisioning instead of leaving partial links', () => {
    assert.match(manageAccess, /async function compensateProvisioning/);
    assert.match(manageAccess, /failWithCompensation\('profile_save_failed'\)/);
    assert.match(manageAccess, /failWithCompensation\('membership_save_failed'\)/);
    assert.match(manageAccess, /failWithCompensation\('resident_link_failed'\)/);
    assert.match(manageAccess, /provisioning_compensation_failed/);
});
