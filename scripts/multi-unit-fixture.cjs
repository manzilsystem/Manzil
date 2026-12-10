'use strict';
// Creates and removes the throwaway manager for the multi-unit end-to-end test.
// Runs against the local Supabase stack only (the URL comes from `supabase status`).
// The owner and the two apartments are created through the app UI by the test itself,
// so this script only supplies the manager and reports row counts before and after.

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
const MANAGER_PASSWORD = 'MultiUnit!2026';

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
        body: JSON.stringify({ full_name: 'مدير فحص الوحدتين', phone: '+201500000001' }),
    });
    if (!patch.ok) throw new Error(`PATCH profiles -> ${patch.status} ${(await patch.text()).slice(0, 300)}`);

    const building = await api('/rest/v1/buildings', {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({
            name: 'عمارة فحص الوحدتين',
            manager_name: 'مدير فحص الوحدتين',
            manager_phone: '+201500000001',
            default_subscription: 500,
            primary_manager_id: managerId,
        }),
    });

    await api('/rest/v1/building_members', {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({ building_id: building[0].id, user_id: managerId, role: 'manager' }),
    });

    const out = {
        url,
        pub: process.env.SUPA_PUB_KEY,
        managerEmail: MANAGER_EMAIL,
        managerPassword: MANAGER_PASSWORD,
        managerId,
        buildingId: building[0].id,
        before: await counts(),
    };
    process.stdout.write(JSON.stringify(out));
}

async function cleanup() {
    const residents = await api(`/rest/v1/residents?select=id,user_id&building_id=eq.${process.env.BUILDING_ID}`);
    for (const resident of residents) {
        if (resident.user_id) {
            await api(`/auth/v1/admin/users/${resident.user_id}`, { method: 'DELETE' });
        }
    }
    await api(`/rest/v1/residents?building_id=eq.${process.env.BUILDING_ID}`, { method: 'DELETE' });
    await api(`/rest/v1/building_members?building_id=eq.${process.env.BUILDING_ID}`, { method: 'DELETE' });
    await api(`/rest/v1/notifications?building_id=eq.${process.env.BUILDING_ID}`, { method: 'DELETE' });
    await api(`/rest/v1/buildings?id=eq.${process.env.BUILDING_ID}`, { method: 'DELETE' });
    await api(`/auth/v1/admin/users/${process.env.MANAGER_ID}`, { method: 'DELETE' });
    const after = await counts();
    process.stdout.write(JSON.stringify({ after, expected: JSON.parse(process.env.BEFORE_COUNTS || '{}') }));
}

const mode = process.argv[2];
(mode === 'cleanup' ? cleanup() : create()).catch(error => {
    console.error(error.message);
    process.exit(1);
});
