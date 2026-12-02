const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const digitHelpers = require('./helpers/digits.cjs');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');
const menuSource = fs.readFileSync(path.join(root, 'js', 'action-menu.js'), 'utf8');
const crudSource = fs.readFileSync(path.join(root, 'js', 'crud.js'), 'utf8');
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
        id: 'resident-1', name: 'أحمد', apartmentNumber: '3', floor: '2',
        phone: options.phone === undefined ? '01012345678' : options.phone, monthlyAmount: 100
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
const hiddenPart = html => {
    const open = html.indexOf('<div class="resident-card-sources"');
    return open < 0 ? '' : html.slice(open, html.indexOf('data-menu-label="حذف"', open) + 200);
};

test('every apartment card carries one menu trigger instead of a row of icons', () => {
    const html = renderCard();
    assert.equal((html.match(/data-action="openResidentActionMenu"/g) || []).length, 1);
    assert.match(html, /aria-haspopup="menu" aria-expanded="false"/);
    assert.match(html, /data-resident-card="resident-1"/);
    assert.doesNotMatch(html, /class="flex gap-1 shrink-0 mr-auto"/);
});

test('the card footer shows two controls: تسجيل دفع and ملف الشقة', () => {
    const html = renderCard();
    const visible = visiblePart(html);
    assert.match(visible, /<div class="resident-card-actions">/);
    assert.match(visible, /data-action="quickPayResident"[\s\S]*?تسجيل دفع/);
    assert.match(visible, /data-action="openResidentProfile"[^>]*title="ملف الشقة"[\s\S]*?ملف الشقة/);
    assert.equal((visible.match(/class="resident-card-action /g) || []).length, 2);
    // Calling moved into the apartment's تفاصيل page; the original link stays in the DOM.
    assert.doesNotMatch(visible, /href="tel:/);
    assert.match(hiddenPart(html), /href="tel:01012345678"/);
    assert.doesNotMatch(visible, /data-action="sendWhatsAppReminder"/);
    assert.doesNotMatch(visible, /data-action="sendIncomeReceiptOnWhatsApp"/);
    assert.doesNotMatch(visible, /data-action="deleteResident"/);
    assert.doesNotMatch(visible, /data-action="editResident"/);
});

test('تسجيل دفع stays on the card even when the month is settled', () => {
    const html = renderCard({ paid: true });
    assert.match(visiblePart(html), /data-action="quickPayResident"[\s\S]*?تسجيل دفع/);
    assert.doesNotMatch(visiblePart(html), /مدفوع بالكامل/);
});

test('the status stays a badge on the card, not a control', () => {
    const html = renderCard();
    assert.match(html, /class="resident-card-status[^"]*">[^<]+<\/span>/);
    assert.doesNotMatch(html, /resident-card-status[^>]*data-action/);
});

test('the menu holds the card own controls, in order, with their labels', () => {
    const hidden = hiddenPart(renderCard());
    const labels = [...hidden.matchAll(/data-menu-label="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(labels, ['تعديل', 'تعليق', 'حذف']);
    for (const action of ['editResident', 'openResidentSuspendModal', 'deleteResident']) {
        assert.match(hidden, new RegExp('data-action="' + action + '"'), action + ' must stay in the DOM');
    }
    assert.match(hidden, /data-action="deleteResident"[^>]*data-menu-danger="1"/);
    assert.match(hidden, /data-args='\["resident-1"\]'/);
});

test('an apartment without a phone keeps the same two controls and its menu', () => {
    const html = renderCard({ phone: '' });
    const visible = visiblePart(html);
    assert.equal((visible.match(/class="resident-card-action /g) || []).length, 2);
    assert.doesNotMatch(html, /href="tel:/);
    assert.match(hiddenPart(html), /data-menu-label="تعديل"/);
});

test('تفاصيل carries the WhatsApp actions the card used to show', () => {
    const profileStart = crudSource.indexOf('function buildResidentProfileHtml(');
    const profile = crudSource.slice(profileStart, crudSource.indexOf('function openResidentProfile(', profileStart));
    assert.match(profile, /data-action="sendWhatsAppReminderFromProfile"/);
    assert.match(profile, /data-action="sendIncomeReceiptOnWhatsApp"/);
    assert.match(profile, /href="tel:\$\{esc\(phone\)\}"/);
});

test('the three items sit in one horizontal row, each an icon over a small label', () => {
    assert.match(menuSource, /action-menu--row/);
    assert.match(menuSource, /options\.layout === 'row'/);
    assert.match(source, /layout: 'row'/);
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    assert.match(css, /\.action-menu--row \{\s*display: flex;/);
    assert.match(css, /\.action-menu--row \.action-menu-option \{[^}]*flex-direction: column;/);
    assert.match(css, /\.action-menu--row \.action-menu-option \{[^}]*min-height: 3\.25rem;/);
    // A row is narrow enough for a 360px phone, and never wider than the screen.
    assert.match(css, /\.action-menu--row \{[^}]*max-width: calc\(100vw - 1rem\);/);
    assert.match(css, /\.action-menu--row \.action-menu-divider \{[^}]*width: 1px;/);
});

test('the menu is a popover: no cancel row, Escape and an outside click close it, focus returns', () => {
    assert.doesNotMatch(menuSource, /action-menu-cancel|إلغاء/);
    assert.match(menuSource, /event\.key !== 'Escape'/);
    assert.match(menuSource, /document\.addEventListener\('pointerdown', onPointerDown, true\)/);
    assert.match(menuSource, /trigger\.focus\(\)/);
    assert.match(menuSource, /placeActionMenu\(menu, trigger\)/);
    assert.match(menuSource, /menu\.style\.top = /);
});

test('a menu item clicks the card control it stands for, after a divider before حذف', () => {
    assert.match(menuSource, /if \(item\.danger && !dividerDrawn\)/);
    assert.match(menuSource, /action-menu-divider/);
    assert.match(menuSource, /close\(\);[\s\S]{0,80}item\.onSelect/);
    assert.match(source, /onSelect: \(\) => \{ source\.click\(\); \}/);
});
