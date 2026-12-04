const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const source = fs.readFileSync('js/manager-signup.js', 'utf8');

test('the managers modal never stays stuck on its loading line', () => {
    // كل تحميل محاط بـ try/catch وبيحوّل «جاري التحميل...» لرسالة خطأ واضحة،
    // وفتح المودال بيستخدم allSettled ففشل قسم ما يمنعش التاني.
    assert.match(source, /await Promise\.allSettled\(\[loadBuildingManagers\(\), loadSignupRequests\(\)\]\)/);
    assert.match(source, /تعذر تحميل المديرين\./);
    assert.match(source, /تعذر تحميل الطلبات\./);
    assert.match(source, /if \(!activeBuildingId\) \{ list\.innerHTML = failure; return; \}/);
    assert.equal((source.match(/catch \(error\) \{/g) || []).length >= 2, true);
});
