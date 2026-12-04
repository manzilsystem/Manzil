const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261204050000_receipt_payload.sql'), 'utf8');
const access = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');
const supabase = fs.readFileSync(path.join(root, 'js/supabase.js'), 'utf8');

test('receipt payload migration is additive and never rewrites issued numbers', () => {
  assert.match(sql, /ADD COLUMN IF NOT EXISTS payload jsonb/i);
  assert.doesNotMatch(sql, /\b(drop\s+table|drop\s+column|truncate|delete\s+from)/i);
  assert.doesNotMatch(sql, /receipt_no\s*=/i);
});

test('payload is filled when the number is assigned, inside the existing snapshot save', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION private\.assign_receipt_numbers/);
  assert.match(sql, /INSERT INTO public\.receipts \(building_id, receipt_no, group_key, payload\)/);
  assert.match(sql, /resident_name/);
  assert.match(sql, /apartment_number/);
  assert.match(sql, /'lines'/);
  assert.match(sql, /'paid_at'/);
  assert.match(sql, /'payment_method'/);
});

test('an issued payload is never overwritten on a later save', () => {
  // The column is only written when it is still NULL, so renaming a resident or
  // editing a payment cannot change a receipt that was already printed.
  assert.match(sql, /ON CONFLICT DO NOTHING/);
  assert.match(sql, /AND target\.payload IS NULL/);
});

test('the client reads the frozen payload and falls back to live data for old receipts', () => {
  assert.match(supabase, /group_key,receipt_no,payload/);
  assert.match(supabase, /function receiptPayloadFor\(/);
  assert.match(supabase, /receiptPayloadMap/);
  assert.match(access, /typeof receiptPayloadFor === 'function'/);
  assert.match(access, /frozenName/);
  assert.match(access, /frozenApartment/);
});

test('printed receipts show the frozen name and apartment, not the current resident record', () => {
  assert.match(access, /function receiptResidentName\(receipt, resident\)/);
  assert.match(access, /function receiptApartmentText\(receipt, resident\)/);
  const documentBody = access.slice(access.indexOf('function buildReceiptDocumentBody'), access.indexOf('function buildManagerReceiptPreview'));
  assert.match(documentBody, /receiptResidentName\(receipt, resident\)/);
  assert.match(documentBody, /receiptApartmentText\(receipt, resident\)/);
});

test('a missing payload column never blocks loading the app', () => {
  assert.match(supabase, /if \(error && columns\.includes\('payload'\)\)/);
});
