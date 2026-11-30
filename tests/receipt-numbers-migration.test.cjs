const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261201020000_receipt_numbers.sql'), 'utf8');

test('receipt numbers migration is additive and never rewrites or drops data', () => {
  assert.doesNotMatch(sql, /\b(drop\s+table|drop\s+column|truncate|delete\s+from|update\s+public\.)/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.receipts/);
  assert.match(sql, /PRIMARY KEY \(building_id, receipt_no\)/);
  assert.match(sql, /UNIQUE \(building_id, group_key\)/);
});

test('numbers are assigned inside the snapshot save, under a per-building lock', () => {
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /PERFORM private\.assign_receipt_numbers\(p_building_id\)/);
  assert.match(sql, /private\.persist_building_snapshot\(/);
  assert.match(sql, /resident_lease_details/);
});

test('receipts are readable by managers and by the owner of the paying apartment only', () => {
  assert.match(sql, /REVOKE ALL ON TABLE public\.receipts FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT SELECT ON TABLE public\.receipts TO authenticated/);
  assert.match(sql, /private\.is_building_manager\(building_id\)/);
  assert.match(sql, /private\.owns_resident\(i\.resident_id\)/);
  assert.doesNotMatch(sql, /GRANT (INSERT|UPDATE|DELETE)/);
});

test('a receipt-number failure can never block a save or abort the apply', () => {
  assert.match(sql, /BEGIN\s+PERFORM private\.assign_receipt_numbers\(p_building_id\);\s+EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING/);
  assert.match(sql, /DO \$backfill\$/);
  assert.match(sql, /receipt backfill skipped/);
});

test('references longer than the group_key limit are skipped, not inserted', () => {
  assert.match(sql, /char_length\(groups\.group_key\) <= 64/);
  assert.match(sql, /CHECK \(char_length\(group_key\) BETWEEN 1 AND 64\)/);
});
