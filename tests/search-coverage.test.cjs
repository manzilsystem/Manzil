'use strict';
// تغطية البحث العام: الإعلانات، بلاغات الملاك، التسويات، الصناديق، أقسام الإعدادات،
// أسماء التقارير، و«عرض كل النتائج» بدل السقف الصامت.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// الكتالوجات الحقيقية من نفس الـpartials اللي الصفحة بتبنيها (مش قايمة مكتوبة في التست).
const textOf = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const tagText = (html, tag) => textOf((String(html || '').match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>')) || [])[1]);

// الاسم المعروض هو <b> جوه الزر، والوصف <small> — نفس اللي البحث بيعرضه ويطابق عليه.
function realCatalogs() {
    const modals = read('src/partials/modals.html');
    const tabs = read('src/partials/main-tabs.html');
    const settings = [...modals.matchAll(/data-settings-nav="([^"]+)"[^>]*>([\s\S]*?)<\/(?:button|a)>/g)]
        .map(([, key, body]) => ({ key, label: tagText(body, 'b'), desc: tagText(body, 'small') }));
    const reports = [...tabs.matchAll(/class="report-index-item[^"]*"[^>]*data-report-nav="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g)]
        .map(([, key, body]) => ({ key, label: tagText(body, 'b'), desc: tagText(body, 'small') }));
    return { settings, reports };
}

function fakeDocument(settings, reports) {
    // زي المتصفح بالظبط: textContent بيجمع الاسم والوصف ملزوقين، والـ<b>/<small> منفصلين.
    const make = (list, attr) => list.map(item => ({
        getAttribute: (name) => (name === attr ? item.key : null),
        textContent: item.label + item.desc,
        querySelector: (sel) => (sel === 'b'
            ? { textContent: item.label }
            : sel === 'small' ? { textContent: item.desc } : null)
    }));
    return {
        readyState: 'complete',
        getElementById() { return null; },
        addEventListener() {},
        querySelectorAll(selector) {
            if (selector === '[data-settings-nav]') return make(settings, 'data-settings-nav');
            if (selector === '.report-index-item[data-report-nav]') return make(reports, 'data-report-nav');
            return [];
        }
    };
}

function loadDs(state) {
    const src = read('js/ds.js');
    const { settings, reports } = realCatalogs();
    const sandbox = { console, setTimeout, clearTimeout, requestAnimationFrame: null };
    sandbox.globalThis = sandbox;
    sandbox.window = sandbox;
    sandbox.canUseManagerScreens = () => true;
    // نفس دوال الشاشة الحقيقية: مفتاح الشهر «2026-11» → «نوفمبر 2026» → «نوفمبر ٢٠٢٦».
    const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    sandbox.monthKeyToLabel = (key) => {
        const m = /^(\d{4})-(\d{2})$/.exec(String(key || ''));
        return m ? MONTHS[Number(m[2]) - 1] + ' ' + m[1] : '';
    };
    sandbox.displayMonth = (label) => String(label == null ? '' : label)
        .replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    sandbox.state = state;
    sandbox.document = fakeDocument(settings, reports);
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: 'js/ds.js' });
    return { DS: sandbox.DS, settings, reports };
}

const STATE = {
    residents: [{ id: 'r1', name: 'أ / أحمد قنديل', apartmentNumber: 7, phone: '01000000007' }],
    income: [],
    expenses: [],
    notices: [
        { id: 'n1', text: 'صيانة الأسانسير يوم الأحد', date: '2026-12-10' },
        { id: 'n2', text: 'حملة نظافة للسلالم', date: '2026-12-01' }
    ],
    ownerPaymentReports: [{ id: 'p1', residentId: 'r1', amount: 200, status: 'pending', note: 'تحويل انستاباي' }],
    adjustments: [{ id: 'a1', residentId: 'r1', amount: 140, effectiveMonth: '2026-11', kind: 'settlement' }]
};

const flat = (groups) => groups.flatMap(g => g.items.map(i => i.title));
const titles = (groups) => groups.map(g => g.title).join('|');

test('البحث بيغطي الإعلانات وبلاغات الملاك والتسويات والصناديق', () => {
    const { DS } = loadDs(STATE);
    assert.strictEqual(titles(DS.search.query('إعلان')), 'الإعلانات');
    assert.strictEqual(titles(DS.search.query('بلاغ')), 'بلاغات الملاك');
    assert.strictEqual(titles(DS.search.query('تسوية')), 'التسويات');
    assert.strictEqual(titles(DS.search.query('تطوير')), 'الصناديق');
    assert.strictEqual(titles(DS.search.query('طارئة')), 'الصناديق');
    assert.match(flat(DS.search.query('الأسانسير')).join('|'), /الأسانسير/);
    assert.match(flat(DS.search.query('انستاباي')).join('|'), /أحمد/);
});

test('البحث بيغطي أقسام الإعدادات وأسماء التقارير من نفس كتالوج الشاشة', () => {
    const { DS, settings, reports } = loadDs(STATE);
    assert.ok(settings.length >= 10, 'كتالوج أقسام الإعدادات اتقرا من الـpartial');
    assert.ok(reports.length >= 10, 'كتالوج التقارير اتقرا من الـpartial');
    assert.strictEqual(titles(DS.search.query('احتياطي')), 'أقسام الإعدادات');
    assert.strictEqual(titles(DS.search.query('كشف حساب')), 'التقارير');
    const every = DS.search.query('', true);
    assert.ok(flat(every).join('|').includes(settings[0].label));
    assert.ok(flat(every).join('|').includes(reports[0].label));
});

test('«عرض كل النتائج» بيظهر لما مجموعة تتقص، وبيعرض الكل بعد كده', () => {
    const many = { ...STATE, notices: Array.from({ length: 12 }, (_, i) => ({ id: 'n' + i, text: 'إعلان رقم ' + (i + 1), date: '2026-12-0' + ((i % 9) + 1) })) };
    const { DS } = loadDs(many);
    const capped = DS.search.query('إعلان');
    const noticesGroup = capped.find(g => g.title === 'الإعلانات');
    assert.strictEqual(noticesGroup.items.length, 5, 'السقف 5');
    const more = capped.find(g => g.title === 'المزيد');
    assert.ok(more, 'لازم يظهر «عرض كل النتائج»');
    assert.match(more.items[0].sub, /[٧7] نتيجة كمان/);
    const all = DS.search.query('اعلان', true);
    assert.strictEqual(all.find(g => g.title === 'الإعلانات').items.length, 12);
    assert.ok(!all.find(g => g.title === 'المزيد'), 'مفيش «المزيد» بعد عرض الكل');
});

test('«إعدادات» و«إعداد» بيوصلوا لمدخل الإعدادات نفسه، مش لأقسامه بس', () => {
    const { DS } = loadDs(STATE);
    for (const q of ['إعدادات', 'اعدادات', 'إعداد']) {
        const group = DS.search.query(q).find(g => g.title === 'أقسام الإعدادات');
        assert.ok(group, 'مفيش مجموعة إعدادات لكلمة ' + q);
        assert.strictEqual(group.items[0].title, 'الإعدادات', q);
        assert.strictEqual(group.items.length, 1, q);
    }
    // القسم الداخلي لسه بيتلاقي باسمه، والمدخل الجديد مابيزحمش نتيجة تانية.
    const section = DS.search.query('احتياطي').find(g => g.title === 'أقسام الإعدادات');
    assert.ok(section);
    assert.ok(!section.items.some(item => item.title === 'الإعدادات'));
});

test('اسم القسم أو التقرير في البحث منفصل عن وصفه — مفيش لزق زي «الإيصالاترسالة الشكر»', () => {
    const { DS, settings, reports } = loadDs(STATE);
    const labels = flat(DS.search.query('', true));
    for (const item of [...settings, ...reports]) {
        assert.ok(item.label, 'الاسم فاضي');
        assert.ok(labels.includes(item.label), 'الاسم مش موجود في نتائج البحث: ' + item.label);
        if (item.desc) assert.ok(!item.label.includes(item.desc), 'الوصف ملزوق بالاسم: ' + item.label);
    }
    // الوصف لسه بيتطابق زي الأول، عشان البحث مايخسرش تغطية.
    assert.strictEqual(titles(DS.search.query('رسالة الشكر')), 'أقسام الإعدادات');
});

test('عدّاد الفوتر بيعرض إجمالي النتائج، مش عدد الصفوف المرسومة', () => {
    const many = { ...STATE, notices: Array.from({ length: 12 }, (_, i) => ({ id: 'n' + i, text: 'إعلان رقم ' + (i + 1), date: '2026-12-0' + ((i % 9) + 1) })) };
    const { DS } = loadDs(many);
    const capped = DS.search.query('إعلان');
    const rendered = capped.reduce((count, group) => count + group.items.length, 0);
    assert.ok(rendered < 12, 'لازم يكون فيه قص');
    assert.strictEqual(DS.search.total(capped), 12, 'الإجمالي لازم يعد المخفي كمان');
    assert.match(DS.search.countLabel(DS.search.total(capped)), /12\s+نتيجة/);
    // نفس الرقم بعد «عرض كل النتائج» — الرقم مايتغيرش لما المستخدم يوسّع.
    assert.strictEqual(DS.search.total(DS.search.query('اعلان', true)), 12);
    // نتيجة واحدة وصفر نتائج — على الحالة الأصلية اللي فيها إعلانين.
    const { DS: base } = loadDs(STATE);
    assert.strictEqual(base.search.total(base.search.query('حملة نظافة')), 1);
    assert.strictEqual(base.search.countLabel(1), 'نتيجة واحدة');
    assert.strictEqual(base.search.total(base.search.query('حاجة مش موجودة خالص')), 0);
    assert.strictEqual(base.search.countLabel(0), 'لا نتائج');
});

test('«إيصال» و«تحصيل» بيوصلوا لحركات التحصيل لأن الكلمة مطبوعة في الصف نفسه', () => {
    const withIncome = {
        ...STATE,
        income: [
            { id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 200, notes: '' },
            { id: 'i2', residentId: 'r1', month: 'ديسمبر 2026', amount: 200, notes: '' }
        ]
    };
    const { DS } = loadDs(withIncome);
    for (const q of ['إيصال', 'ايصال', 'إيصالات', 'تحصيل']) {
        const group = DS.search.query(q).find(g => g.title === 'التحصيلات');
        assert.ok(group, 'مفيش مجموعة تحصيلات لكلمة ' + q);
        assert.strictEqual(group.items.length, 2, q);
        assert.match(group.items[0].sub, /إيصال/, q);
    }
    // الكلمات المعروضة مابتوسّعش المطابقة على أي كلمة تانية.
    assert.ok(!DS.search.query('كهرباء').find(g => g.title === 'التحصيلات'));
});

test('شهر الحركة في نتائج البحث عربي-هندي زي باقي الشاشات، ورقم الإيصال لاتيني', () => {
    const withIncome = {
        ...STATE,
        income: [
            { id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 200, notes: '' },
            { id: 'i2', residentId: 'r1', month: '2026-12', amount: 200, notes: '' }
        ]
    };
    const { DS } = loadDs(withIncome);
    const group = DS.search.query('أحمد').find(g => g.title === 'التحصيلات');
    assert.ok(group, 'مفيش مجموعة تحصيلات');
    const subs = group.items.map(item => item.sub).join(' | ');
    assert.match(subs, /نوفمبر ٢٠٢٦/, 'الشهر لازم يطلع عربي-هندي: ' + subs);
    assert.match(subs, /ديسمبر ٢٠٢٦/, 'مفتاح الشهر كمان لازم يطلع عربي-هندي: ' + subs);
    assert.ok(!/20\d\d/.test(subs), 'مفيش سنة لاتينية في الصف: ' + subs);
});
