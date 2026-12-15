// خانات إحصاءات النسخ الاحتياطي: القيمة الطويلة ما تخرجش بره الخانة على الموبايل.
// على ٣٩٠ «لحد ٤ مرات يوميًا» كانت أوسع من الخانة (97px نص في 98px) وبتطلع فوق اللي جنبها.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const css = read('css/style.css');
const html = read('index.html');

const allRules = selector => {
    const out = [];
    const needle = `${selector} {`;
    let from = 0;
    for (;;) {
        const at = css.indexOf(needle, from);
        if (at === -1) break;
        const end = css.indexOf('}', at);
        out.push(css.slice(at + needle.length, end));
        from = end;
    }
    return out;
};

test('backup stat tiles let their value wrap instead of spilling over the next tile', () => {
    const tileRules = allRules('#settingsModal .settings-backup-stats > div');
    assert.ok(tileRules.some(rule => /min-width: 0;/.test(rule)), 'الخانة لازم تقدر تقلّ عن عرض نصّها');
    const valueRules = allRules('#settingsModal .settings-backup-stats b');
    assert.ok(valueRules.some(rule => /white-space: normal;/.test(rule)), 'القيمة لازم تلفّ جوه الخانة على الموبايل');
    assert.ok(valueRules.some(rule => /overflow-wrap: anywhere;/.test(rule)), 'ولو الكلمة أطول من الخانة تتقطع مش تطلع بره');
});

test('the backup hero keeps the three tiles inside a 390 viewport', () => {
    assert.match(html, /class="settings-backup-stats"/);
    const statRules = allRules('#settingsModal .settings-backup-stats');
    assert.ok(statRules.some(rule => /flex-wrap: wrap;/.test(rule)), 'الخانات بتلفّ على الموبايل');
});
