// النسبة المئوية في التطبيق كله: أرقام عربية و«٪» بعد الرقم، مش «%» لاتينية ولا «٪» قبل الرقم.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'js');
const files = ['render.js', 'reports.js', 'crud.js', 'settings.js', 'cashbox.js', 'notices.js'];

test('no screen builds a percent with the latin sign', () => {
    const offenders = [];
    files.forEach(name => {
        const source = fs.readFileSync(path.join(root, name), 'utf8');
        source.split('\n').forEach((line, index) => {
            if (/\+ '%'/.test(line)) offenders.push(`${name}:${index + 1}`);
        });
    });
    assert.deepEqual(offenders, [], 'use + \'٪\' instead of + \'%\'');
});

test('no screen puts the arabic percent sign before the number', () => {
    const offenders = [];
    files.forEach(name => {
        const source = fs.readFileSync(path.join(root, name), 'utf8');
        source.split('\n').forEach((line, index) => {
            if (/٪\$\{/.test(line)) offenders.push(`${name}:${index + 1}`);
        });
    });
    assert.deepEqual(offenders, [], 'the sign goes after the number');
});

test('the dashboard collection rate is rendered with the arabic percent sign', () => {
    const source = fs.readFileSync(path.join(root, 'render.js'), 'utf8');
    assert.match(source, /setFigure\(rateEl, collectionRate, '٪'\)/);
});
