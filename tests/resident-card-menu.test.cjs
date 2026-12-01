const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const digitHelpers = require('./helpers/digits.cjs');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');
const sheetSource = fs.readFileSync(path.join(root, 'js', 'action-sheet.js'), 'utf8');
const start = source.indexOf('function renderResidentsGrid(');
const end = source.indexOf(String.fromCharCode(10) + 'function openResidentActionMenu(', start);
assert.ok(start >= 0 && end > start, 'renderResidentsGrid source must exist');
const renderResidentsGridSource = source.slice(start, end);

function renderCard(options = {}) {
    const elements = {
        residentsGrid: { innerHTML: '' },
        searchResidentsInput: { value: '' },
        residentStatusFilter: { value: 'all' },
        residentSort: { value: 'apartment' }
    };
    const resident = {
        id: 'resident-1', name: 'أحمد', apartmentNumber: '3', floor: '2', phone: '01012345678', monthlyAmount: 100
    };
    const sandbox = {
        state: { residents: [resident], income: [], defaultSubscription: 100 },
        document: { getElementById: id => elements[id] || null },
        getMonthOutstanding: () => (options.paid ? 0 : 100),
        getMonthlyDuePaidAmount: () => (options.paid ? 100 : 0),
        calculateCumulativeDebt: () => ({ totalDebt: 0, count: 0 }),
        getCurrentMonth: () => 'نوفمبر 2026',
        isSubscriptionMonthOverdue: () => true,
        esc: value => String(value ?? ''),
        ...digitHelpers,
        fmtNum: value => String(value ?? 0)
    };
    vm.runInNewContext(
        'const RESIDENT_LIST_PAGE_SIZE = 6; let residentListVisibleItems = RESIDENT_LIST_PAGE_SIZE;' +
        String.fromCharCode(10) + renderResidentsGridSource + String.fromCharCode(10) + 'renderResidentsGrid();',
        sandbox,
        { filename: 'js/render.js' }
    );
    return elements.residentsGrid.innerHTML;
}

const visiblePart = html => html.replace(/<div class="resident-card-sources"[\s\S]*?<\/div>/, '');

test('every apartment card carries one menu trigger instead of a row of icons', () => {
    const html = renderCard();
    assert.equal((html.match(/data-action="openResidentActionMenu"/g) || []).length, 1);
    assert.match(html, /aria-haspopup="dialog" aria-expanded="false"/);
    assert.match(html, /data-resident-card="resident-1"/);
    assert.doesNotMatch(html, /class="flex gap-1 shrink-0 mr-auto"/);
    assert.doesNotMatch(html, /fa-circle-info text-xs/);
});

test('the card shows two controls: its main action and تفاصيل', () => {
    const html = renderCard();
    assert.match(html, /<div class="resident-card-actions">/);
    assert.match(visiblePart(html), /data-action="quickPayResident"[\s\S]*?تسجيل دفع/);
    assert.match(visiblePart(html), /data-action="openResidentProfile"[\s\S]*?تفاصيل/);
    assert.doesNotMatch(visiblePart(html), /data-action="sendWhatsAppReminder"/);
    assert.doesNotMatch(visiblePart(html), /data-action="deleteResident"/);
    assert.doesNotMatch(visiblePart(html), /data-action="editResident"/);
});

test('the status stays a badge on the card, not a control', () => {
    const html = renderCard();
    assert.match(html, /class="resident-card-status[^"]*">[^<]+<\/span>/);
    assert.doesNotMatch(html, /resident-card-status[^>]*data-action/);
});

test('the menu keeps the original controls in the DOM, in order, with their labels', () => {
    const html = renderCard();
    const hidden = html.slice(html.indexOf('<div class="resident-card-sources"'), html.indexOf('</div>', html.indexOf('data-menu-label="حذف"')));
    const labels = [...hidden.matchAll(/data-menu-label="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(labels, ['اتصال', 'تذكير', 'تعديل', 'تعليق', 'حذف']);
    for (const action of ['editResident', 'openResidentSuspendModal', 'deleteResident', 'sendWhatsAppReminder']) {
        assert.match(hidden, new RegExp('data-action="' + action + '"'), action + ' must stay in the DOM');
    }
    assert.match(hidden, /href="tel:01012345678"/);
    assert.match(hidden, /data-menu-danger="1"[^>]*data-action="deleteResident"|data-action="deleteResident"[^>]*data-menu-danger="1"/);
    assert.match(hidden, /data-args='\["resident-1"\]'/);
});

test('a paid card without a receipt offers no WhatsApp action at all', () => {
    const html = renderCard({ paid: true });
    assert.doesNotMatch(html, /sendWhatsAppReminder|sendIncomeReceiptOnWhatsApp/);
    assert.match(visiblePart(html), /resident-card-action-state[\s\S]*?مدفوع بالكامل/);
});

test('the sheet closes on Escape, on the backdrop and on إلغاء, and returns focus to the trigger', () => {
    assert.match(sheetSource, /event\.key !== 'Escape'/);
    assert.match(sheetSource, /data-action-sheet-close/);
    assert.match(sheetSource, /class="action-sheet-backdrop" data-action-sheet-close/);
    assert.match(sheetSource, /class="action-sheet-cancel" data-action-sheet-close/);
    assert.match(sheetSource, /trigger\.focus\(\)/);
});

test('a menu item clicks the card control it stands for', () => {
    assert.match(sheetSource, /close\(\);[\s\S]{0,80}item\.onSelect/);
    assert.match(source, /onSelect: \(\) => \{ source\.click\(\); \}/);
    assert.match(sheetSource, /if \(item\.danger && !dividerDrawn\)/);
    assert.match(sheetSource, /action-sheet-divider/);
});
