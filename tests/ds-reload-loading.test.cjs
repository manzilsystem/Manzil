const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// إعادة تحميل بيانات العمارة (بعد تبديل العقار أو تعارض نسخة) هي المسار المركزي
// اللي المستخدم بيستنى فيه. الهيكل العظمي بيتحط حوالين الـawait في المكان ده
// بس، عشان الملف ده بيتقاسمه أكتر من وكيل.

test('the shared building reload wraps its await with the loading skeleton', () => {
    const supabase = read('js/supabase.js');
    const start = supabase.indexOf('async function reloadCurrentBuildingState');
    assert.ok(start > -1, 'reloadCurrentBuildingState must exist');
    const end = supabase.indexOf('async function chooseBuildingMembership', start);
    const body = supabase.slice(start, end);
    assert.match(body, /try \{\s*showBootSkeletons\(\);\s*const loaded = await loadState\(\);/, 'the skeleton must be shown right before the reload await');
    assert.match(body, /finally \{\s*clearBootSkeletons\(\);/, 'the skeleton must be cleared in finally so a failed reload never leaves it stuck');
});

test('the shared supabase module carries no skeleton markup of its own', () => {
    const supabase = read('js/supabase.js');
    assert.doesNotMatch(supabase, /ds-skeleton/, 'skeleton markup belongs in js/render.js, not in the data layer');
    assert.doesNotMatch(supabase, /ds-spinner/, 'skeleton markup belongs in js/render.js, not in the data layer');
});
