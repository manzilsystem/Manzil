const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// كارت الداشبورد بقى على مكوّن الديزاين سيستم (.ds-card) بدل app-card + rounded-3xl.
// التست ده بيمنع رجوع الاستدارة المحلية أو خروج الكارت عن التوكنز.

const root = path.join(__dirname, '..');
const components = fs.readFileSync(path.join(root, 'css/ds-components.css'), 'utf8');
const partials = fs.readFileSync(path.join(root, 'src/partials/main-tabs.html'), 'utf8');

test('مكوّن .ds-card معرّف وبالاستدارة الثابتة بتاعة الديزاين سيستم', () => {
    const block = components.split('.ds-card {')[1];
    assert.ok(block, 'مفيش .ds-card في ds-components.css');
    const rule = block.slice(0, block.indexOf('}'));
    assert.match(rule, /border-radius:\s*var\(--ds-radius-card-fixed\)/, '.ds-card لازم يستخدم --ds-radius-card-fixed');
    assert.match(rule, /background:\s*var\(--ds-surface\)/, '.ds-card لازم ياخد سطحه من التوكن');
    assert.match(rule, /border:\s*1px solid var\(--ds-line\)/, '.ds-card لازم ياخد حدوده من التوكن');
    assert.doesNotMatch(rule, /#[0-9a-fA-F]{3,6}|rgb\(/, '.ds-card ما فيهوش لون خام');
});

test('كروت الداشبورد بقت على ds-card ومن غير استدارة محلية', () => {
    for (const selector of ['dashboardStarterCard', 'dash-answers', 'dashboard-quick']) {
        const chunk = partials.split(selector)[1] || '';
        const tag = chunk.slice(0, chunk.indexOf('>'));
        assert.match(tag, /\bds-card\b/, `${selector}: مش على ds-card`);
        assert.doesNotMatch(tag, /rounded-3xl/, `${selector}: لسه فيه rounded-3xl`);
    }
});

test('كارت الرصيد النقدي ما اتغيّرش', () => {
    const chunk = partials.split('id="dashBalanceCard"')[1] || '';
    const tag = chunk.slice(0, chunk.indexOf('>'));
    assert.match(tag, /app-card rounded-3xl border/, 'كارت الرصيد النقدي المفروض يفضل زي ما هو');
    assert.doesNotMatch(tag, /\bds-card\b/, 'كارت الرصيد النقدي مش داخل التغيير ده');
});
