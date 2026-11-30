const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const norm = text => text.replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
const reference = fs.readFileSync(path.join(root, 'supabase/reference/persist_building_snapshot.sql'), 'utf8');

function lastMigrationDefining(signature) {
  const dir = path.join(root, 'supabase/migrations');
  const files = fs.readdirSync(dir).filter(name => name.endsWith('.sql')).sort();
  const hits = files.filter(name => fs.readFileSync(path.join(dir, name), 'utf8').includes(signature));
  return hits.length ? path.join(dir, hits[hits.length - 1]) : null;
}

function functionBody(sql, signature) {
  const start = sql.indexOf(signature);
  assert.ok(start >= 0, signature);
  const open = sql.indexOf('$function$', start);
  const close = sql.indexOf('$function$', open + 10);
  assert.ok(open > 0 && close > open, 'dollar-quoted body');
  return norm(sql.slice(open, close + 10));
}

test('the reference file holds both functions, as definitions and not as a migration', () => {
  assert.match(reference, /REFERENCE COPY, NOT A MIGRATION/);
  assert.match(reference, /CREATE OR REPLACE FUNCTION private\.persist_building_snapshot\(/);
  assert.match(reference, /CREATE OR REPLACE FUNCTION public\.persist_building_snapshot\(/);
  assert.match(reference, /cannot_delete_resident_with_income_history/);
  assert.match(reference, /assign_receipt_numbers/);
});

test('the public wrapper in the reference equals the last migration that defines it', () => {
  const file = lastMigrationDefining('CREATE OR REPLACE FUNCTION public.persist_building_snapshot');
  assert.ok(file, 'a migration defines the wrapper');
  const migration = fs.readFileSync(file, 'utf8');
  const wrapperRef = reference.slice(reference.indexOf('CREATE OR REPLACE FUNCTION public.persist_building_snapshot'));
  assert.equal(
    functionBody(wrapperRef, 'CREATE OR REPLACE FUNCTION public.persist_building_snapshot'),
    functionBody(migration, 'CREATE OR REPLACE FUNCTION public.persist_building_snapshot'),
    path.basename(file)
  );
});
