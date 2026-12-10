#!/usr/bin/env node
'use strict';
// مقارنة حالة الإنتاج «قبل/بعد» هجرة: بتفصل الفرق المتوقع عن غير المتوقع.
//
// المشكلة اللي بتحلها: هجرة بتتطبّق على الإنتاج لحظة الدمج، ومحدش شايف إيه اللي
// اتغيّر غير صف الـledger. المقارنة هنا بتجاوب سؤال واحد: هل التطبيق عمل حاجة
// زيادة عن اللي الهجرة بتقولها؟
//
// السطور شكلها: key|value|... (نفس scripts/ops-production-state.sql)
//   object|<schema.name> · trigger|<table.name> · ledger|<version>
//   count|<table>|<n> · digest|<table>|<md5> · invariant|<name>|<n>
//
// القواعد:
//   - أوبجكت أو تريجر اختفى  → غير متوقع.
//   - صف ledger اختفى         → غير متوقع.
//   - نسخة هجرة في الريبو ومش في الـledger → غير متوقع (drift).
//   - عدّاد أو بصمة اتغيّرت لجدول مش في digest_may_change → غير متوقع.
//   - invariant مش صفر        → غير متوقع.
//   - أي إضافة (أوبجكت/تريجر/صف ledger جديد) → متوقع.
//
// الاستخدام:
//   node scripts/check-production-state.cjs before.txt after.txt [expectations.json] [migrationsDir]
// exit: 0 = مفيش غير المتوقع · 1 = فيه · 2 = استخدام/ملف غلط

const fs = require('node:fs');
const path = require('node:path');

function parseState(text) {
    const rows = new Map();
    for (const raw of String(text || '').split('\n')) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const parts = line.split('|');
        const key = parts[0];
        if (!key) continue;
        const value = parts.length > 2 ? parts.slice(2).join('|') : (parts[1] || '');
        const id = parts.length > 2 ? `${key}|${parts[1]}` : `${key}|${value}`;
        rows.set(id, { key, id, value, parts });
    }
    return rows;
}

function migrationVersionsFromDir(dir) {
    if (!dir || !fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
        .filter(name => name.endsWith('.sql'))
        .map(name => name.split('_')[0])
        .filter(version => /^\d{14}$/.test(version));
}

function compareState(beforeText, afterText, expectations = {}, migrationsDir) {
    const before = parseState(beforeText);
    const after = parseState(afterText);
    const mayChange = new Set(expectations.digest_may_change || []);
    const expected = [];
    const unexpected = [];

    for (const [id, row] of after) {
        const previous = before.get(id);
        if (!previous) {
            expected.push({ id, reason: 'اتضاف' });
            continue;
        }
        if (row.value === previous.value) continue;
        // الـinvariant ليه قاعدة واحدة بس (لازم يبقى صفر) وبيلف على نفسه في آخر المقارنة.
        if (row.key === 'invariant') continue;
        if (row.key === 'count' || row.key === 'digest') {
            const table = row.parts[1];
            const entry = { id, reason: `اتغيّر: ${previous.value} → ${row.value}` };
            if (mayChange.has(table)) expected.push(entry);
            else unexpected.push(entry);
            continue;
        }
        unexpected.push({ id, reason: `اتغيّر: ${previous.value} → ${row.value}` });
    }

    for (const [id, row] of before) {
        if (after.has(id)) continue;
        if (row.key === 'count' || row.key === 'digest') {
            const table = row.parts[1];
            const entry = { id, reason: 'اتشال' };
            if (mayChange.has(table)) expected.push(entry);
            else unexpected.push(entry);
            continue;
        }
        unexpected.push({ id, reason: 'اتشال' });
    }

    for (const [id, row] of after) {
        if (row.key !== 'invariant') continue;
        if (String(row.value).trim() !== '0') {
            unexpected.push({ id, reason: `لازم يبقى صفر، طلع ${row.value}` });
        }
    }

    const ledger = new Set([...after.values()].filter(row => row.key === 'ledger').map(row => row.parts[1]));
    for (const version of migrationVersionsFromDir(migrationsDir)) {
        if (!ledger.has(version)) {
            unexpected.push({ id: `ledger|${version}`, reason: 'ملف الهجرة على main ومفيش صف في الـledger' });
        }
    }

    return { expected, unexpected };
}

function formatSection(title, rows) {
    if (!rows.length) return `${title}: (فاضي)`;
    return `${title} (${rows.length}):\n` + rows.map(row => `  ${row.id} — ${row.reason}`).join('\n');
}

function main(argv) {
    const [beforePath, afterPath, expectationsPath, migrationsDir] = argv;
    if (!beforePath || !afterPath) {
        console.error('usage: check-production-state.cjs before.txt after.txt [expectations.json] [migrationsDir]');
        return 2;
    }
    for (const file of [beforePath, afterPath]) {
        if (!fs.existsSync(file) || fs.statSync(file).size === 0) {
            console.error(`state file is missing or empty: ${file}`);
            return 2;
        }
    }
    let expectations = {};
    if (expectationsPath && fs.existsSync(expectationsPath)) {
        expectations = JSON.parse(fs.readFileSync(expectationsPath, 'utf8'));
    }
    const result = compareState(
        fs.readFileSync(beforePath, 'utf8'),
        fs.readFileSync(afterPath, 'utf8'),
        expectations,
        migrationsDir || 'supabase/migrations'
    );
    console.log(formatSection('الفرق المتوقع', result.expected));
    console.log(formatSection('الفرق غير المتوقع', result.unexpected));
    return result.unexpected.length ? 1 : 0;
}

module.exports = { compareState, parseState, migrationVersionsFromDir };

if (require.main === module) {
    process.exitCode = main(process.argv.slice(2));
}
