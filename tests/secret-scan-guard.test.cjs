'use strict';

// حارس على فحص الأسرار نفسه: لو حد رجّع تقسيم المفتاح العلني، أو وسّع الاستثناءات،
// أو شال خطوة gitleaks من الـCI — التست ده بيفشل قبل ما الفحص يبقى شكلي.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('المفتاح العلني لـSupabase مكتوب literal واحد مش مقسوم', () => {
    const source = read('js/supabase.js');
    const line = source.split('\n').find(row => row.includes('SUPABASE_PUBLISHABLE_KEY ='));
    assert.ok(line, 'js/supabase.js فيه تعريف للمفتاح العلني');
    assert.match(line, /SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_[A-Za-z0-9_-]{20,}';/);
    assert.ok(!line.includes("+ '"), 'المفتاح مش مقسوم على أكتر من literal');
});

test('gitleaks بيمسك صيغ أسرار المشروع الحقيقية', () => {
    const config = read('.gitleaks.toml');
    for (const pattern of ['sb_secret_', 'sbp_', 'gsk_', 'eyJhbGciOi', 'postgres']) {
        assert.ok(config.includes(pattern), 'قاعدة gitleaks بتغطي ' + pattern);
    }
});

test('استثناءات gitleaks ضيّقة: المفتاح العلني والـplaceholder بس', () => {
    const config = read('.gitleaks.toml');
    const allowlist = config.slice(config.indexOf('[allowlist]'), config.indexOf('[[rules]]'));
    assert.ok(allowlist.includes('sb_publishable_'), 'المفتاح العلني مسموح صراحةً');
    assert.ok(allowlist.includes('gh[pousr]_x{8,}'), 'placeholder توكن GitHub مسموح');
    // ممنوع استثناء مسار كود: مسار زي js/ أو src/ بيخفي أي سر جواه.
    const forbidden = ['^js/', '^src/', '^docs/', '^supabase/'];
    // vendor/ مسموح: مكتبات طرف تالت مصغّرة، مش كود المشروع.
    for (const fragment of forbidden) {
        assert.ok(!allowlist.includes(fragment), 'الاستثناءات ما بتشملش مسار كود عام: ' + fragment);
    }
});

test('الـCI بيشغّل gitleaks على التاريخ الكامل', () => {
    const workflow = read('.github/workflows/quality-checks.yml');
    assert.ok(workflow.includes('gitleaks git'), 'خطوة gitleaks موجودة في الشيكات');
    assert.ok(workflow.includes('--config .gitleaks.toml'), 'بتقرا إعدادات المشروع');
    assert.ok(workflow.includes('fetch-depth: 0'), 'بتجيب التاريخ كامل');
});
