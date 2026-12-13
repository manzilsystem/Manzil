'use strict';
// تطبيع البحث العام: الأرقام العربية والهمزات وة/ه وى/ي والتشكيل.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadDs() {
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'ds.js'), 'utf8');
    const sandbox = { console, setTimeout, clearTimeout, requestAnimationFrame: null };
    sandbox.globalThis = sandbox;
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: 'js/ds.js' });
    return sandbox.DS;
}

test('البحث العام يطبّع الأرقام العربية واللاتينية لنفس القيمة', () => {
    const DS = loadDs();
    const n = DS.search.normalize;
    assert.strictEqual(n('٢٠٠'), '200');
    assert.strictEqual(n('200'), '200');
    assert.strictEqual(n('شقة ٧'), n('شقه 7'));
    assert.strictEqual(n('۱۲۳'), '123', 'أرقام فارسية');
});

test('البحث العام يطبّع الهمزات وة/ه وى/ي والتشكيل', () => {
    const DS = loadDs();
    const n = DS.search.normalize;
    assert.strictEqual(n('أحمد'), n('احمد'));
    assert.strictEqual(n('إبراهيم'), n('ابراهيم'));
    assert.strictEqual(n('آية'), n('ايه'));
    assert.strictEqual(n('مصطفى'), n('مصطفي'));
    assert.strictEqual(n('فاطمة'), n('فاطمه'));
    assert.strictEqual(n('مُحَمَّد'), 'محمد');
});

test('البحث العام بيرجّع نتايج متساوية للصيغتين', () => {
    const DS = loadDs();
    const a = DS.search.query('٢٠٠');
    const b = DS.search.query('200');
    assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
});

test('«شقة 7» و«٢٠٠» بيلاقوا نفس اللي «7» و«200» بيلاقوه', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'ds.js'), 'utf8');
    const sandbox = { console, setTimeout, clearTimeout, requestAnimationFrame: null };
    sandbox.globalThis = sandbox; sandbox.window = sandbox;
    sandbox.canUseManagerScreens = () => true;
    sandbox.state = {
        residents: [
            { id: 'r7', name: 'أ / أحمد قنديل', apartmentNumber: 7, phone: '+201000000007' },
            { id: 'r17', name: 'أ / محمود زوال', apartmentNumber: 17, phone: '+201000000017' }
        ],
        income: [{ id: 'i1', residentId: 'r7', month: '2026-12', amount: 200, notes: '' }],
        expenses: []
    };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: 'js/ds.js' });
    const DS = sandbox.DS;
    const flat = (groups) => groups.flatMap(g => g.items.map(i => i.title));
    const apt7 = flat(DS.search.query('شقة 7'));
    assert.ok(apt7.some(t => /أحمد/.test(t)), '«شقة 7» لازم ترجّع ساكن شقة 7');
    assert.ok(!apt7.some(t => /محمود/.test(t)), '«شقة 7» مش المفروض ترجّع شقة 17');
    const apt7b = flat(DS.search.query('شقه ٧'));
    assert.deepStrictEqual(apt7b, apt7, 'الصيغة العربية لازم ترجّع نفس النتيجة');
    const ar = flat(DS.search.query('٢٠٠'));
    const en = flat(DS.search.query('200'));
    assert.deepStrictEqual(ar, en);
    assert.ok(ar.length >= 1);
    const noHamza = flat(DS.search.query('احمد'));
    const hamza = flat(DS.search.query('أحمد'));
    assert.deepStrictEqual(noHamza, hamza);
    assert.ok(hamza.length >= 1);
    assert.ok(hamza.some(t => /أحمد/.test(t)));
});
