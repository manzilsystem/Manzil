const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const settings = fs.readFileSync(path.join(__dirname, '..', 'js', 'settings.js'), 'utf8');
const state = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');

function loadLabel() {
    const start = settings.indexOf('function subscriptionOverdueStartLabel');
    const end = settings.indexOf('function renderSubscriptionRulePreview');
    assert.ok(start > 0 && end > start, 'label helper found in js/settings.js');
    return vm.runInNewContext(`${settings.slice(start, end)}\n({ subscriptionOverdueStartLabel })`).subscriptionOverdueStartLabel;
}

// The real engine: the same code the app uses to decide a month is overdue.
function loadEngine() {
    const start = state.indexOf('function getSubscriptionDueDeadline');
    const end = state.indexOf('function formatOverdueDuration');
    assert.ok(start > 0 && end > start, 'overdue helpers found in js/state.js');
    const sandbox = {
        state: { subscriptionDueDay: 28, subscriptionGraceDays: 2 },
        appNow: () => new Date('2026-03-01T00:00:00'),
        monthLabelToKey: month => {
            const names = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
            const match = String(month || '').match(/(\d{4})\D+(\d{1,2})/) || String(month || '').match(/(\d{1,2})\D+(\d{4})/);
            if (match) {
                const year = Number(match[1]) > 12 ? Number(match[1]) : Number(match[2]);
                const index = Number(match[1]) > 12 ? Number(match[2]) : Number(match[1]);
                return `${year}-${String(index).padStart(2, '0')}`;
            }
            const index = names.findIndex(name => String(month || '').includes(name));
            return index === -1 ? null : `2026-${String(index + 1).padStart(2, '0')}`;
        }
    };
    return vm.runInNewContext(`${state.slice(start, end)}\n({ getSubscriptionDueDeadline, isSubscriptionMonthOverdue })`, sandbox);
}

test('the overdue wording never calls day 31 of the same month the start of the next month', () => {
    const label = loadLabel();
    assert.equal(label(0), '—');
    assert.equal(label(28), 'من يوم 28 من الشهر');
    // 29 و30 كمان مش موجودين في فبراير، فبياخدوا نفس التحفّظ
    assert.match(label(29), /من يوم 29 من الشهر \(أو من مطلع الشهر التالي في الشهور الأقصر\)/);
    assert.match(label(30), /من يوم 30 من الشهر \(أو من مطلع الشهر التالي في الشهور الأقصر\)/);
    // يوم 31 موجود في نفس الشهر (مارس/مايو/يوليو/أغسطس/أكتوبر/ديسمبر)
    const day31 = label(31);
    assert.match(day31, /من يوم 31 من الشهر/);
    assert.match(day31, /مطلع الشهر التالي في الشهور الأقصر/);
    assert.doesNotMatch(day31, /^من مطلع الشهر التالي$/);
    // فوق 31 فعلاً بيتدحرج لبره الشهر
    assert.match(label(32), /من مطلع الشهر التالي/);
    assert.match(label(60), /من مطلع الشهر التالي/);
});

test('the engine starts overdue on day 31 of a 31-day month and on the 1st of the next month in a 30-day one', () => {
    const engine = loadEngine();
    // يوم الاستحقاق 28 + سماح 2 = التأخير يبدأ يوم 31
    assert.equal(engine.isSubscriptionMonthOverdue('مارس 2026', new Date('2026-03-30T12:00:00')), false);
    assert.equal(engine.isSubscriptionMonthOverdue('مارس 2026', new Date('2026-03-31T00:00:00')), true);
    // أبريل 30 يوم: يوم 31 مش موجود، فالتأخير يبدأ أول مايو
    assert.equal(engine.isSubscriptionMonthOverdue('أبريل 2026', new Date('2026-04-30T23:59:00')), false);
    assert.equal(engine.isSubscriptionMonthOverdue('أبريل 2026', new Date('2026-05-01T00:00:00')), true);
});

test('the settings preview shows the corrected wording for due 28 + grace 2', () => {
    const start = settings.indexOf('function subscriptionOverdueStartLabel');
    const end = settings.indexOf('const BACKUP_MAX_AGE_HOURS');
    assert.ok(start > 0 && end > start);
    const nodes = {};
    const node = (id, value) => (nodes[id] = { id, value, textContent: '' });
    node('settingsSubscriptionDueDay', '28');
    node('settingsSubscriptionGraceDays', '2');
    node('settingsPaymentAllocationPolicy', 'oldest_first');
    node('settingsSubscriptionRulePreview');
    node('settingsRuleDueValue');
    node('settingsRuleGraceValue');
    node('settingsRuleOverdueValue');
    node('settingsRuleExample');
    const sandbox = { document: { getElementById: id => nodes[id] || null } };
    vm.runInNewContext(`${settings.slice(start, end)}\nrenderSubscriptionRulePreview();`, sandbox);
    assert.equal(nodes.settingsRuleOverdueValue.textContent, 'من يوم 31 من الشهر (أو من مطلع الشهر التالي في الشهور الأقصر)');
    assert.match(nodes.settingsRuleExample.textContent, /من يوم 31 من الشهر/);
    assert.doesNotMatch(nodes.settingsRuleExample.textContent, /يُحتسب من مطلع الشهر التالي\./);
});
