#!/usr/bin/env node
'use strict';
// يشيل تفاصيل الإنتاج من لقطة الحالة قبل ما تتحفظ كـartifact في ريبو عام.
//
// اللقطة الخام (scripts/ops-production-state.sql) فيها أعداد الصفوف وبصمات محتوى
// الجداول وصفوف الـledger. الـartifacts والـlogs بتاعت ريبو عام يقدر يقراها أي حساب
// GitHub، فاللي بيتحفظ هنا هو بس اللي يكفي للمقارنة قبل/بعد: القيم بتتحوّل
// لبصمة HMAC-SHA256 بمفتاح سري ما بيتنشرش (نفس secret الاتصال اللي الـworkflow بيستعمله
// أصلاً، فمفيش secret جديد). المقارنة بتبقى «اتغيّر / ما اتغيّرش» بالظبط زي الأول.
//
//   count|<table>|<n>      → count|<table>|h:<hmac>
//   digest|<table>|<md5>   → digest|<table>|h:<hmac>
//   ledger|<version>       → ledger|h:<hmac>
//   object|…  trigger|…  invariant|…  → زي ما هي (أسماء بتتعرّف في migrations العامة، والـinvariant لازم يبقى صفر)
//
// الاستخدام: STATE_REDACTION_KEY=... node scripts/redact-production-state.cjs < raw.txt > state.txt

const crypto = require('node:crypto');

const HASHED = new Set(['count', 'digest', 'ledger']);

function hashValue(key, kind, value) {
    return `h:${crypto.createHmac('sha256', key).update(`${kind}|${value}`).digest('hex').slice(0, 24)}`;
}

function redactState(text, key) {
    if (!key) throw new Error('STATE_REDACTION_KEY is required');
    return String(text || '').split('\n').map(raw => {
        const line = raw.trim();
        if (!line || line.startsWith('#')) return line;
        const parts = line.split('|');
        const kind = parts[0];
        if (!HASHED.has(kind)) return line;
        // idempotent: a line that is already redacted stays as it is (an older pre-merge snapshot may be raw).
        if (kind === 'ledger' && (parts[1] || '').startsWith('h:')) return line;
        if (kind !== 'ledger' && (parts[2] || '').startsWith('h:')) return line;
        if (kind === 'ledger') return `ledger|${hashValue(key, 'ledger', parts[1] || '')}`;
        if (parts.length < 3) throw new Error(`unexpected ${kind} line shape`);
        return `${kind}|${parts[1]}|${hashValue(key, `${kind}|${parts[1]}`, parts.slice(2).join('|'))}`;
    }).join('\n');
}

module.exports = { redactState, hashValue };

if (require.main === module) {
    const chunks = [];
    process.stdin.on('data', chunk => chunks.push(chunk));
    process.stdin.on('end', () => {
        try {
            process.stdout.write(`${redactState(Buffer.concat(chunks).toString('utf8'), process.env.STATE_REDACTION_KEY)}\n`);
        } catch (error) {
            console.error(`redaction failed: ${error.message}`);
            process.exitCode = 1;
        }
    });
}
