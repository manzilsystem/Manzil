const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const accessSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'access.js'), 'utf8');

test('access.js loads without legacy session-handler ReferenceErrors', () => {
    const registeredEvents = [];
    const sandbox = {
        document: {
            addEventListener: (eventName) => registeredEvents.push(eventName),
        },
        updateAccessSwitchButton: () => {},
    };

    assert.doesNotThrow(() => vm.runInNewContext(accessSource, sandbox, { filename: 'js/access.js' }));
    assert.deepEqual(registeredEvents, ['DOMContentLoaded']);
});

test('access.js defers updateAccessSwitchButton until supabase.js defines it', () => {
    let readyHandler = null;
    const sandbox = {
        document: {
            addEventListener: (eventName, handler) => {
                if (eventName === 'DOMContentLoaded') readyHandler = handler;
            },
        },
    };

    assert.doesNotThrow(() => vm.runInNewContext(accessSource, sandbox, { filename: 'js/access.js' }));
    assert.equal(typeof readyHandler, 'function');

    let calls = 0;
    sandbox.updateAccessSwitchButton = () => { calls += 1; };

    assert.doesNotThrow(() => readyHandler());
    assert.equal(calls, 1);
});

test('a missing resident error shown in the owner portal is not aria-hidden', () => {
    const attributes = { 'aria-hidden': 'true' };
    const classes = new Set(['hidden']);
    const portal = {
        innerHTML: '',
        classList: {
            add: name => classes.add(name),
            remove: name => classes.delete(name),
        },
        setAttribute: (name, value) => { attributes[name] = value; },
        getAttribute: name => attributes[name] ?? null,
    };
    const sandbox = {
        document: {
            addEventListener() {},
            getElementById: id => id === 'ownerPortal' ? portal : null,
        },
        state: { residents: [] },
        currentResidentId: 'missing-resident',
        updateAccessSwitchButton() {},
    };
    const renderOwnerPortal = vm.runInNewContext(`${accessSource}\nrenderOwnerPortal`, sandbox, {
        filename: 'js/access.js',
    });

    renderOwnerPortal();

    assert.match(portal.innerHTML, /تعذر العثور على حساب الشقة/);
    assert.equal(classes.has('hidden'), false);
    assert.equal(portal.getAttribute('aria-hidden'), 'false');
});

test('owner portal uses the effective subscription rate for the current month', () => {
    const resident = {
        id: 'resident-1',
        name: 'Test Owner',
        apartmentNumber: '12',
        monthlyAmount: 100,
    };
    const portal = {
        innerHTML: '',
        classList: { remove() {} },
        setAttribute() {},
    };
    const headerBuildingTitle = { textContent: '' };
    const syncStatus = { textContent: '' };
    let requestedRate = null;
    const sandbox = {
        document: {
            addEventListener() {},
            getElementById: id => ({
                ownerPortal: portal,
                headerBuildingTitle,
                syncStatus,
            })[id] || null,
        },
        state: {
            residents: [resident],
            income: [],
            notices: [],
            ownerNotifications: [],
            buildingName: 'Test Building',
            defaultSubscription: 90,
        },
        currentResidentId: 'resident-1',
        getCurrentMonth: () => 'نوفمبر 2026',
        getPaidAmountForMonth: () => 25,
        getMonthlyDuePaidAmount: () => 25,
        getSubscriptionAmountForMonth: (item, month) => {
            requestedRate = { item, month };
            return 125;
        },
        getMonthOutstanding: () => 100,
        getMonthOutstanding: () => 100,
        calculateCumulativeDebt: () => ({ count: 0, totalDebt: 0, unpaidMonths: [] }),
        esc: value => String(value ?? ''),
        ...digitHelpers, fmtNum: value => String(value),
        formatDate: () => '',
        normalizeThemeName: value => ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise'].includes(value) ? value : null,
        MANZIL_THEME_LIST: ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise'],
        MANZIL_THEME_NAMES: { dark: 'ليلي', light: 'نهاري', emerald: 'زمردي', ocean: 'محيطي', sand: 'رملي', turquoise: 'فيروزي' },
        updateAccessSwitchButton() {},
    };
    const renderOwnerPortal = vm.runInNewContext(`${accessSource}\nrenderOwnerPortal`, sandbox, {
        filename: 'js/access.js',
    });

    renderOwnerPortal();

    assert.equal(requestedRate.item, resident);
    assert.equal(requestedRate.month, 'نوفمبر 2026');
    assert.match(portal.innerHTML, /اشتراك الشهر[\s\S]{0,80}?125 <small>ج\.م<\/small>/);
    assert.match(portal.innerHTML, /المطلوب سداده الآن[\s\S]{0,120}?>100<\/strong>/);
});

function renderPortalFixture({ outstanding, arrearsMonths }) {
    const resident = { id: 'resident-1', name: 'Test Owner', apartmentNumber: '12', monthlyAmount: 100 };
    const portal = { innerHTML: '', classList: { remove() {} }, setAttribute() {} };
    const sandbox = {
        document: {
            addEventListener() {},
            getElementById: id => ({
                ownerPortal: portal,
                headerBuildingTitle: { textContent: '' },
                syncStatus: { textContent: '' }
            })[id] || null,
        },
        state: {
            residents: [resident],
            income: [],
            notices: [],
            ownerNotifications: [],
            buildingName: 'Test Building',
            defaultSubscription: 90,
            managerPhone: '01000000000'
        },
        currentResidentId: 'resident-1',
        getCurrentMonth: () => 'نوفمبر 2026',
        getPaidAmountForMonth: () => 0,
        getMonthlyDuePaidAmount: () => 0,
        getSubscriptionAmountForMonth: () => 100,
        getMonthOutstanding: () => outstanding,
        getSubscriptionOverdueDays: () => 0,
        monthLabelToKey: month => {
            const names = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
            const [name, year] = String(month || '').split(' ');
            const index = names.indexOf(name);
            return index < 0 ? '' : `${year}-${String(index + 1).padStart(2, '0')}-01`;
        },
        calculateCumulativeDebt: () => ({
            count: arrearsMonths.length,
            totalDebt: arrearsMonths.reduce((sum, month) => sum + outstanding, 0),
            unpaidMonths: arrearsMonths
        }),
        esc: value => String(value ?? ''),
        ...digitHelpers, fmtNum: value => String(value),
        formatDate: () => '',
        normalizeThemeName: value => ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise'].includes(value) ? value : null,
        MANZIL_THEME_LIST: ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise'],
        MANZIL_THEME_NAMES: { dark: 'ليلي', light: 'نهاري', emerald: 'زمردي', ocean: 'محيطي', sand: 'رملي', turquoise: 'فيروزي' },
        updateAccessSwitchButton() {},
    };
    vm.runInNewContext(`${accessSource}\nrenderOwnerPortal`, sandbox, { filename: 'js/access.js' })();
    return portal.innerHTML;
}

test('the owner portal hides the payment report when nothing is due and says why', () => {
    const html = renderPortalFixture({ outstanding: 0, arrearsMonths: [] });
    assert.ok(!/reportOwnerPaymentFromButton/.test(html), 'no report button when nothing is due');
    assert.match(html, /مفيش مبلغ مستحق عليك دلوقتي/);
});

test('the owner portal keeps the payment report when a month is still owed', () => {
    const html = renderPortalFixture({ outstanding: 100, arrearsMonths: ['أكتوبر 2026'] });
    assert.match(html, /reportOwnerPaymentFromButton/);
    assert.match(html, /data-amount="200"/);
    assert.ok(!/مفيش مبلغ مستحق عليك دلوقتي/.test(html));
});
