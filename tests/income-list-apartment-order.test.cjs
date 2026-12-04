const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const render = fs.readFileSync(path.join(__dirname, '..', 'js', 'render.js'), 'utf8');
const start = render.indexOf('const INCOME_APARTMENT_COLLATOR');
const end = render.indexOf('const INCOME_LIST_PAGE_SIZE');
const api = vm.runInNewContext(`${render.slice(start, end)}\n({ sortIncomeListByApartment })`, { Intl });

test('collections list is ordered by natural apartment number, newest date first within an apartment', () => {
    const residents = [
        { id: 'a', apartmentNumber: '10' }, { id: 'b', apartmentNumber: '2' },
        { id: 'c', apartmentNumber: '١١' }, { id: 'd', apartmentNumber: '1' }
    ];
    const income = [
        { id: 1, residentId: 'a', date: '2026-11-06' }, { id: 2, residentId: 'c', date: '2026-11-01' },
        { id: 3, residentId: 'b', date: '2026-11-02' }, { id: 4, residentId: 'a', date: '2026-11-09' },
        { id: 5, residentId: 'gone', date: '2026-11-09' }, { id: 6, residentId: 'd', date: '2026-11-03' }
    ];
    const snapshot = JSON.stringify(income);
    const ids = api.sortIncomeListByApartment(income, residents).map(i => i.id);
    assert.equal(JSON.stringify(ids), JSON.stringify([6, 3, 4, 1, 2, 5]));
    assert.equal(JSON.stringify(income), snapshot, 'input is not mutated');
});
