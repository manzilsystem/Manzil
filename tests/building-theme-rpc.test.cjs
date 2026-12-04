const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const state = read('js/state.js');
const migration = read('supabase/migrations/20261203190000_building_theme_rpc.sql');
const sql = migration.slice(migration.indexOf('create or replace'));

test('the manager theme is saved by a small additive RPC, not the building snapshot', () => {
    assert.match(migration, /create or replace function public\.set_building_theme\(p_building_id uuid, p_theme text\)/);
    assert.match(migration, /update public\.buildings\s+set current_theme = p_theme\s+where id = p_building_id;/);
    assert.doesNotMatch(sql, /state_version/);
    assert.match(migration, /and role = 'manager'/);
    assert.match(migration, /revoke all on function public\.set_building_theme\(uuid, text\) from public, anon;/);
    assert.match(migration, /grant execute on function public\.set_building_theme\(uuid, text\) to authenticated;/);
});

test('setTheme applies the theme locally and persists it through the RPC', () => {
    const start = state.indexOf('async function setTheme(theme)');
    const body = state.slice(start, start + 1400);
    assert.match(body, /supabaseClient\.rpc\('set_building_theme', \{/);
    assert.match(body, /p_theme: next/);
    assert.doesNotMatch(body, /saveWithRollback/);
    assert.doesNotMatch(body, /cloneStateSnapshot/);
    assert.match(body, /rememberLocalTheme\(next\)/);
    // القرار: local-first — فشل المزامنة مايرجّعش الثيم، التفضيل بيفضل على الجهاز.
    assert.doesNotMatch(body, /state\.currentTheme = previous;/);
});

test('the RPC accepts only values the buildings column can store, and stays additive', () => {
    assert.match(migration, /p_theme not in \('dark', 'light', 'emerald', 'ocean', 'sand'\)/);
    assert.doesNotMatch(sql, /turquoise/);
    assert.doesNotMatch(migration, /drop |delete from|truncate|alter table/i);
    assert.match(migration, /raise exception 'not_allowed' using errcode = '42501'/);
    assert.match(migration, /raise exception 'not_authenticated' using errcode = '28000'/);
});
