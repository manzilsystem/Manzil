const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const migrationsDir = path.join(__dirname, '..', 'supabase', 'migrations');
const files = fs.readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort();
const redefiners = files.filter(file => fs.readFileSync(path.join(migrationsDir, file), 'utf8')
    .includes('CREATE OR REPLACE FUNCTION private.persist_building_snapshot'));
const newest = redefiners[redefiners.length - 1];
const body = fs.readFileSync(path.join(migrationsDir, newest), 'utf8');

test('audit F1: the newest snapshot body never replaces an existing resident account link', () => {
    assert.match(body, /user_id = COALESCE\(current_resident\.user_id, EXCLUDED\.user_id\)/,
        `${newest} must keep an existing residents.user_id on conflict`);
});

test('audit F1: the newest snapshot body only accepts phone-login owner accounts', () => {
    assert.match(body, /invalid_resident_user_link/);
    assert.match(body, /@phone-login\.manzil\.invalid/);
    assert.match(body, /auth\.users/);
});
