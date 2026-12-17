// حارس: مودال لوحة المنصة بيتصرف زي أي مودال في التطبيق.
// (١) مقفول عليه .hidden — عشان ما يتحسبش مفتوح وهو مقفول (ده اللي كان بيقفل تمرير التطبيق).
// (٢) لما يتفتح، التطبيق بيحسبه مفتوح وبيحط body.modal-open زي باقي المودالات.
// (٣) كل مسارات القفل بتشيل .hidden وتضيف .is-open، والقفل بيرجّعها.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('مودال المنصة مقفول عليه .hidden زي باقي مودالات التطبيق', () => {
    const partial = read('src/partials/platform.html');
    assert.match(partial, /id="pfNewBuilding" class="ds-modal hidden" role="dialog"/);
    const pages = read('js/platform/platform-pages.js');
    assert.match(pages, /modal\.classList\.remove\('hidden'\)/, 'الفتح بيشيل .hidden');
    assert.match(pages, /modal\.classList\.add\('hidden'\)/, 'القفل بيرجّع .hidden');
});

test('getOpenModals بتحسب مودالات المنصة زي غيرها (مافيش استثناء)', () => {
    const app = read('js/app.js');
    const block = app.slice(app.indexOf('function getOpenModals()'), app.indexOf('function getTopmostOpenModal()'));
    assert.match(block, /!modal\.classList\.contains\('hidden'\)/);
    assert.ok(!/platformApp/.test(block), 'مفيش استثناء لمساحة المنصة — القاعدة واحدة للكل');
});

test('كل مسارات قفل مودال عقار جديد: زر، إلغاء، خلفية، Escape', () => {
    const pages = read('js/platform/platform-pages.js');
    assert.match(pages, /data-pf-new-building-close/, 'زر الإلغاء/X');
    assert.match(pages, /event\.target === event\.currentTarget\) closeNewBuilding\(\)/, 'الضغط على الخلفية');
    assert.match(pages, /if \(isNewBuildingOpen\(\)\) \{ closeNewBuilding\(\); return; \}/, 'Escape');
});
