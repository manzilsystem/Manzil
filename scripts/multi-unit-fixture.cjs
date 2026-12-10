'use strict';
// Creates and removes the throwaway manager for the multi-unit end-to-end test.
// Runs against the local Supabase stack only (the URL comes from `supabase status`).
// The owner and the two apartments are created through the app UI by the test itself,
// so this script only supplies the manager and reports row counts before and after.

const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const path = require('node:path');

const url = process.env.SUPA_URL;
const serviceKey = process.env.SUPA_SERVICE_KEY;
if (!url || !serviceKey) {
    console.error('SUPA_URL and SUPA_SERVICE_KEY are required');
    process.exit(1);
}

const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
};

const MANAGER_EMAIL = 'multi-unit-manager@manzil.invalid';
const MANAGER_PASSWORD = '246813';
const PEPPER = process.env.OWNER_AUTH_PEPPER || '';

async function api(path, init = {}) {
    const response = await fetch(`${url}${path}`, { headers, ...init });
    const text = await response.text();
    if (!response.ok) throw new Error(`${init.method || 'GET'} ${path} -> ${response.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
}

async function counts() {
    const [residents, buildings, members, notifications] = await Promise.all([
        api('/rest/v1/residents?select=id'),
        api('/rest/v1/buildings?select=id'),
        api('/rest/v1/building_members?select=user_id'),
        api('/rest/v1/notifications?select=id'),
    ]);
    return {
        residents: residents.length,
        buildings: buildings.length,
        members: members.length,
        notifications: notifications.length,
    };
}

async function create() {
    const baseline = await counts();
    // The auth trigger already writes the profile row, so this only fills in the
    // name and phone and never inserts a duplicate.
    const users = await api('/auth/v1/admin/users?per_page=200');
    const existing = (users.users || users).find(user => user.email === MANAGER_EMAIL);
    const user = existing || await api('/auth/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify({
            email: MANAGER_EMAIL,
            password: MANAGER_PASSWORD,
            email_confirm: true,
            user_metadata: { full_name: 'مدير فحص الوحدتين', phone: '+201500000001' },
        }),
    });
    const managerId = user.id;

    const patch = await fetch(`${url}/rest/v1/profiles?id=eq.${managerId}`, {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=representation' },
        // status: الحساب الجديد بيتولد 'frozen' من handle_new_user، ودوال العضوية
        // (is_building_manager/is_building_member) بترفض الحساب المجمّد، فالواجهة
        // بتقرا صفر صفوف من buildings وبتفضل على شاشة الدخول. المدير التجريبي لازم
        // يتفعّل هنا، وإلا الفحص بيقعد دقيقة وينتهي برسالة مالهاش علاقة بالسبب.
        body: JSON.stringify({ full_name: 'مدير فحص الوحدتين', phone: '+201500000001', email: MANAGER_EMAIL, status: 'active' }),
    });
    if (!patch.ok) throw new Error(`PATCH profiles -> ${patch.status} ${(await patch.text()).slice(0, 300)}`);
    const patched = (await patch.json())?.[0] || {};
    if (patched.status !== 'active') {
        throw new Error(`manager profile is not active (status=${patched.status || 'missing'}) — membership helpers will return false`);
    }

    // اعتماد المدير: دالة manager-login بتتحقق من PIN مخزّن (PBKDF2-SHA256) مش من Auth،
    // فبنكتب الاعتماد بنفس الخوارزمية عبر RPC الخدمة.
    if (PEPPER.length < 32) throw new Error('OWNER_AUTH_PEPPER (32+ chars) is required for the local functions');
    const salt = crypto.randomBytes(16);
    const pinHash = crypto.pbkdf2Sync(MANAGER_PASSWORD, salt, 150000, 32, 'sha256').toString('hex');
    const version = await api('/rest/v1/rpc/owner_pin_credential_create', {
        method: 'POST',
        body: JSON.stringify({
            p_user_id: managerId,
            p_pin_hash: pinHash,
            p_salt: salt.toString('hex'),
            p_iterations: 150000,
        }),
    });

    // الاعتماد اللي اتكتب فوق بيخلّي must_change_pin = true، والتطبيق بيعرض مودال
    // تغيير الرقم وبيخفي كل الشاشات لحد ما يتغيّر. المدير ده تجريبي وبيتبني كل تشغيل،
    // فبنقفل الطلب ده صراحة — وإلا الفحص بيقعد مستني تاب مالهوش وجود.
    const pinPatch = await fetch(`${url}/rest/v1/profiles?id=eq.${managerId}`, {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({ must_change_pin: false }),
    });
    if (!pinPatch.ok) throw new Error(`PATCH profiles (must_change_pin) -> ${pinPatch.status} ${(await pinPatch.text()).slice(0, 300)}`);
    const pinPatched = (await pinPatch.json())?.[0] || {};
    if (pinPatched.must_change_pin !== false) {
        throw new Error(`manager still has to change the PIN (must_change_pin=${pinPatched.must_change_pin}) — the UI will hide every screen`);
    }

    // البناية وعضوية المدير في ترانزاكشن واحد عبر psql: قيد primary_manager مؤجّل
    // ومستحيل يتحقق عبر طلبين REST منفصلين.
    const buildingId = execFileSync('psql', [
        process.env.DB_URL, '-t', '-A', '-v', 'ON_ERROR_STOP=1',
        '-v', `manager_id=${managerId}`,
        '-v', 'building_name=عمارة فحص الوحدتين',
        '-v', 'manager_name=مدير فحص الوحدتين',
        '-v', 'manager_phone=+201500000001',
        '-f', path.join(__dirname, 'multi-unit-building.sql'),
    ], { encoding: 'utf8' }).trim().split('\n').pop();

    // تحقق من RLS بعين المدير: نفس الطلب اللي الواجهة بتعمله، بالتوكن بتاعه.
    const login = await fetch(`${url}/functions/v1/manager-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: process.env.SUPA_PUB_KEY, Authorization: `Bearer ${process.env.SUPA_PUB_KEY}` },
        body: JSON.stringify({ email: MANAGER_EMAIL, password: MANAGER_PASSWORD }),
    });
    const loginBody = await login.json().catch(() => ({}));
    const token = loginBody?.session?.access_token || '';
    const asManager = await fetch(`${url}/rest/v1/buildings?select=id,name,arrears_reminders_enabled&id=eq.${buildingId}`, {
        headers: { apikey: process.env.SUPA_PUB_KEY, Authorization: `Bearer ${token}` },
    });
    const asManagerBody = await asManager.text();
    // نفس الطلب اللي الواجهة بتعمله: لو ده رجع صفر صفوف، الفحص في المتصفح هيفضل
    // مستني شاشة مالهاش وجود. بنفشل هنا برسالة واضحة بدل دقيقة timeout.
    if (asManager.status !== 200 || !Array.isArray(JSON.parse(asManagerBody)) || JSON.parse(asManagerBody).length !== 1) {
        throw new Error(`manager cannot read its own building as the app does: ${asManager.status} ${asManagerBody.slice(0, 300)}`);
    }

    const out = {
        managerLogin: { status: login.status, hasSession: Boolean(token) },
        asManager: { status: asManager.status, body: asManagerBody.slice(0, 300) },
        url,
        pub: process.env.SUPA_PUB_KEY,
        managerEmail: MANAGER_EMAIL,
        managerPassword: MANAGER_PASSWORD,
        managerId,
        buildingId,
        pinVersion: version,
        before: baseline,
    };
    process.stdout.write(JSON.stringify(out));
}

async function deleteUserIfPresent(userId) {
    if (!userId) return;
    try {
        await api(`/auth/v1/admin/users/${userId}`, { method: 'DELETE' });
    } catch (error) {
        // نفس الحساب على أكتر من وحدة، أو حساب اتحذف في جولة سابقة: 404 مش فشل تنضيف.
        if (!/404|user_not_found/.test(error.message)) throw error;
    }
}

async function cleanup() {
    const residents = await api(`/rest/v1/residents?select=id,user_id&building_id=eq.${process.env.BUILDING_ID}`);
    // مالك بوحدتين = نفس user_id في صفين، فبنحذفه مرة واحدة.
    const ownerIds = new Set(residents.map(resident => resident.user_id).filter(Boolean));
    for (const userId of ownerIds) {
        await deleteUserIfPresent(userId);
    }
    execFileSync('psql', [
        process.env.DB_URL, '-t', '-A', '-v', 'ON_ERROR_STOP=1',
        '-v', `building_id=${process.env.BUILDING_ID}`,
        '-f', path.join(__dirname, 'multi-unit-cleanup.sql'),
    ], { encoding: 'utf8' });
    await deleteUserIfPresent(process.env.MANAGER_ID);
    const after = await counts();
    process.stdout.write(JSON.stringify({ after, expected: JSON.parse(process.env.BEFORE_COUNTS || '{}') }));
}

const mode = process.argv[2];
(mode === 'cleanup' ? cleanup() : create()).catch(error => {
    console.error(error.message);
    process.exit(1);
});
