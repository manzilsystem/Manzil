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
//   - نسخة هجرة في الريبو ومش في الـledger → غير متوقع (drift)، إلا لو مسجّلة
//     استثناء صريح في not_applied_on_purpose بسبب وتاريخ — ساعتها بتتطبع في
//     تقرير لوحدها ومش بتخفّض النتيجة.
//   - عدّاد أو بصمة اتغيّرت لجدول مش في digest_may_change → غير متوقع.
//   - invariant مش صفر        → غير متوقع.
//   - أي إضافة (أوبجكت/تريجر/صف ledger جديد) → متوقع.
//
// الاستخدام:
//   node scripts/check-production-state.cjs before.txt after.txt [expectations.json] [migrationsDir]
//   node scripts/check-production-state.cjs --after-only after.txt [expectations.json] [migrationsDir]
// القيم مابتتطبعش أبدًا: بس أسماء العناصر وفئة الفرق (اتغيّر/اتشال/اتضاف).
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

const EXCEPTION_FIELDS = ['version', 'reason_ar', 'reason_en', 'decided_on'];

/** الاستثناءات المسجّلة: كل واحد لازم نسخة صحيحة وسبب بالعربي وسبب بالإنجليزي وتاريخ قرار. */
function readExceptions(expectations = {}) {
    const list = Array.isArray(expectations.not_applied_on_purpose) ? expectations.not_applied_on_purpose : [];
    const valid = new Map();
    const malformed = [];
    for (const entry of list) {
        const missing = EXCEPTION_FIELDS.filter(field => !String(entry?.[field] ?? '').trim());
        const badVersion = !/^\d{14}$/.test(String(entry?.version ?? ''));
        const badDate = !/^\d{4}-\d{2}-\d{2}$/.test(String(entry?.decided_on ?? ''));
        if (missing.length || badVersion || badDate) {
            malformed.push({ version: String(entry?.version ?? ''), missing, badVersion, badDate });
            continue;
        }
        valid.set(String(entry.version), entry);
    }
    return { valid, malformed };
}

function migrationVersionsFromDir(dir) {
    if (!dir || !fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
        .filter(name => name.endsWith('.sql'))
        .map(name => name.split('_')[0])
        .filter(version => /^\d{14}$/.test(version));
}

function compareState(beforeText, afterText, expectations = {}, migrationsDir, options = {}) {
    // afterOnly: مفيش لقطة «قبل» (مابتتحفظش في ريبو عام). بنعمل بس الفحوص اللي ملهاش لازمة بيها،
    // وبنقول بالنص إن مقارنة قبل/بعد ما اتنفذتش.
    const before = options.afterOnly ? parseState(afterText) : parseState(beforeText);
    const after = parseState(afterText);
    const mayChange = new Set(expectations.digest_may_change || []);
    const exceptions = readExceptions(expectations);
    const expected = [];
    const unexpected = [];
    const notApplied = [];
    for (const broken of exceptions.malformed) {
        unexpected.push({
            id: `exception|${broken.version || '؟'}`,
            reason: 'استثناء غير مكتمل: لازم نسخة ١٤ رقم وسبب بالعربي وسبب بالإنجليزي وتاريخ قرار yyyy-mm-dd'
        });
    }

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
            const entry = { id, reason: 'اتغيّر' };
            if (mayChange.has(table)) expected.push(entry);
            else unexpected.push(entry);
            continue;
        }
        unexpected.push({ id, reason: 'اتغيّر' });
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
            unexpected.push({ id, reason: 'لازم يبقى صفر (القيمة مش بتتطبع)' });
        }
    }

    const ledger = new Set([...after.values()].filter(row => row.key === 'ledger').map(row => row.parts[1]));
    for (const version of migrationVersionsFromDir(migrationsDir)) {
        if (ledger.has(version)) continue;
        const exception = exceptions.valid.get(version);
        if (exception) {
            notApplied.push({
                id: `ledger|${version}`,
                reason: `مش مطبقة عن قصد (قرار ${exception.decided_on}): ${exception.reason_ar}`
            });
            continue;
        }
        unexpected.push({ id: `ledger|${version}`, reason: 'ملف الهجرة على main ومفيش صف في الـledger' });
    }

    return { expected, unexpected, notApplied, afterOnly: Boolean(options.afterOnly) };
}

function formatSection(title, rows) {
    if (!rows.length) return `${title}: (فاضي)`;
    return `${title} (${rows.length}):\n` + rows.map(row => `  ${row.id} — ${row.reason}`).join('\n');
}

function main(argv) {
    const afterOnly = argv.includes('--after-only');
    const args = argv.filter(arg => arg !== '--after-only');
    const [beforePath, afterPath, expectationsPath, migrationsDir] = afterOnly ? [args[0], args[0], args[1], args[2]] : args;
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
        migrationsDir || 'supabase/migrations',
        { afterOnly }
    );
    console.log(formatSection('الفرق المتوقع', result.expected));
    console.log(formatSection('استثناءات مسجّلة (هجرة على main ومش مطبقة عن قصد)', result.notApplied));
    console.log(formatSection('الفرق غير المتوقع', result.unexpected));
    if (result.unexpected.length) {
        console.log('النتيجة: فشل');
        return 1;
    }
    if (result.afterOnly) {
        // مش «نجاح»: المقارنة مع حالة ما قبل الدمج (الأعداد والبصمات واختفاء أوبجكت) ما اتنفذتش.
        console.log('النتيجة: جزئي. فحوص الـledger والـinvariants عدّت، ومقارنة قبل/بعد غير منفّذة.');
        return 0;
    }
    console.log('النتيجة: نجاح');
    return 0;
}

module.exports = { compareState, parseState, migrationVersionsFromDir };

if (require.main === module) {
    process.exitCode = main(process.argv.slice(2));
}
