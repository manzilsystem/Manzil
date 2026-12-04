const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const migration = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261204020000_snapshot_payload_whitelist.sql'),
    'utf8'
);

test('the snapshot RPC rejects unknown payload keys at every level', () => {
    assert.match(migration, /jsonb_object_keys\(p_payload\)/);
    assert.match(migration, /jsonb_object_keys\(p_payload->'building'\)/);
    for (const section of ['residents', 'income', 'expenses', 'notices', 'audit_logs']) {
        assert.match(
            migration,
            new RegExp(`jsonb_array_elements\\(p_payload->'${section}'\\)`),
            `whitelist must cover ${section}`
        );
    }
    for (const section of ['subscription_rates', 'resident_adjustments']) {
        assert.match(
            migration,
            new RegExp(`jsonb_array_elements\\(COALESCE\\(p_payload->'${section}'`),
            `whitelist must cover ${section} (optional section)`
        );
    }
    // Unknown keys fail closed with the same payload error the client already handles.
    assert.match(migration, /RAISE EXCEPTION 'invalid_snapshot_payload' USING ERRCODE = '22023'/);
});
