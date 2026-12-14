const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

// حارس على سكريبتات الريبو: أي .cjs أو .mjs في الجذر أو في scripts/ لازم يكون
// مذكور هنا بالاسم. السكريبت اللي بيتكتب لقياس أو تجربة مرة واحدة مكانه بره
// الريبو، ومكانهش في main (دخلوا مرتين: audit.cjs و m22/m23.cjs).
// لو محتاج سكريبت جديد بجد، ضيفه للقايمة في نفس الـPR عشان القرار يبان في الريفью.

// سكريبتات scripts/ الحقيقية اللي بيتنادى عليها من package.json أو من الـworkflows.
const SCRIPTS_DIR = [
    'backup-freshness.cjs',
    'build-critical-css.mjs',
    'build-css.mjs',
    'build-index.mjs',
    'build-vendor.mjs',
    'check-conflict-markers.cjs',
    'check-dark-contrast.mjs',
    'check-migration-drift.cjs',
    'check-production-state.cjs',
    'check-secrets.cjs',
    'check-supabase.cjs',
    'ds-shots.mjs',
    'generate-inventory.mjs',
    'groq-dev-server.mjs',
    'multi-unit-fixture.cjs',
];

// سكريبتات تجربة قديمة في جذر الريبو، موجودة قبل الحارس ده. القايمة دي بتقصر
// بس ومبتطولش: أي ملف جديد في الجذر بيفشل التست. تنظيفها بند بعد التسليم.
const LEGACY_ROOT_SCRIPTS = [
    'blocktest.cjs',
    'blocktest2.cjs',
    'classify.cjs',
    'cmp2.cjs',
    'cmp3.cjs',
    'cmpall.cjs',
    'cmpblock.cjs',
    'compare.cjs',
    'compare2.cjs',
    'csscov.cjs',
    'cssmatch.cjs',
    'diffonly.cjs',
    'diffprops.cjs',
    'ffcompare.cjs',
    'gen2.cjs',
    'gen_critical.cjs',
    'iconscan.cjs',
    'interactive.cjs',
    'lcpdiag.cjs',
    'lcpwho.cjs',
    'lowtest.cjs',
    'matched.cjs',
    'modalshot.cjs',
    'netcheck.cjs',
    'perfshot.cjs',
    'printshot.cjs',
    'probe-bar-internals.cjs',
    'probe-clean-shot.cjs',
    'probe-filter-autopen.cjs',
    'probe-filter-bar-states.cjs',
    'probe-mc5.cjs',
    'probe-p6.cjs',
    'probe-reports-bar.cjs',
    'probe-settings-cases.cjs',
    'probe-title-1440.cjs',
    'probe-toggle-pos.cjs',
    'probe-toggle-style.cjs',
    'proofall.cjs',
    's1.cjs',
    's2.cjs',
    'shotblocked.cjs',
    'shotreport.cjs',
    'shots.cjs',
    'shots8.cjs',
    'svgshot.cjs',
    'timeline.cjs',
    'vischeck.cjs',
];

const jsFiles = dir => fs.readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(cjs|mjs)$/.test(entry.name))
    .map(entry => entry.name)
    .sort();

const unexpected = (found, allowed) => found.filter(name => !allowed.includes(name));

test('no stray .cjs or .mjs script at the repo root', () => {
    const extra = unexpected(jsFiles(root), LEGACY_ROOT_SCRIPTS);
    assert.deepEqual(extra, [], 'سكريبتات مش في القايمة المسموحة في جذر الريبو: ' + extra.join(', '));
});

test('no stray .cjs or .mjs script inside scripts/', () => {
    const extra = unexpected(jsFiles(path.join(root, 'scripts')), SCRIPTS_DIR);
    assert.deepEqual(extra, [], 'سكريبتات مش في القايمة المسموحة في scripts/: ' + extra.join(', '));
});
