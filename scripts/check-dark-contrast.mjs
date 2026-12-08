#!/usr/bin/env node
/* فحص تباين شرائح الحالة في الوضع الغامق.
   كل شرائح الحالة = نص بلون الحالة فوق خلفية --p-dark-<name>-soft.
   الفحص بيقرأ التوكنز من css/style.css ويحسب WCAG ratio، وبيفشل لو أي واحدة < 4.5:1. */
import fs from 'node:fs';
import path from 'node:path';

const MIN = 4.5;
const css = fs.readFileSync(path.join(path.resolve(import.meta.dirname, '..'), 'css', 'style.css'), 'utf8');

const tokens = new Map();
for (const m of css.matchAll(/--p-dark-([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    if (!tokens.has(m[1])) tokens.set(m[1], m[2].trim());
}

const hex = (v) => {
    const m = v.match(/^#([0-9a-f]{6})$/i);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const ratio = (a, b) => {
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
// خلفية soft: إما hex، أو color-mix(in srgb, var(--p-dark-X) N%, var(--p-dark-surface))
const softBg = (name, surface) => {
    const raw = tokens.get(`${name}-soft`);
    if (!raw) return null;
    const flat = hex(raw);
    if (flat) return flat;
    const mix = raw.match(/color-mix\(in srgb,\s*var\(--p-dark-([a-z0-9-]+)\)\s+([\d.]+)%,\s*var\(--p-dark-([a-z0-9-]+)\)/);
    if (!mix) return null;
    const a = hex(tokens.get(mix[1]) || ''), b = hex(tokens.get(mix[3]) || '');
    if (!a || !b) return null;
    const p = Number(mix[2]) / 100;
    return [0, 1, 2].map((i) => Math.round(a[i] * p + b[i] * (1 - p)));
};

const surface = hex(tokens.get('surface') || '');
if (!surface) { console.error('cannot read --p-dark-surface'); process.exit(1); }

const families = ['danger', 'due', 'money', 'info', 'gold', 'primary'];
let failed = 0;
console.log('dark-mode state chip contrast (text on --p-dark-*-soft)');
for (const fam of families) {
    const bg = softBg(fam, surface);
    if (!bg) continue;
    // نص الشريحة هو توكن الـink لو موجود (ده المعرّف للنص فوق الخلفية الناعمة)، وإلا اللون الأساسي
    const keys = tokens.has(`${fam}-ink`) ? [`${fam}-ink`] : [fam];
    for (const key of keys) {
        const fg = hex(tokens.get(key) || '');
        if (!fg) continue;
        const r = ratio(fg, bg);
        const ok = r >= MIN;
        if (!ok) failed++;
        console.log(`${ok ? 'ok  ' : 'FAIL'} ${fam.padEnd(8)} --p-dark-${key.padEnd(14)} ${r.toFixed(2)}:1`);
    }
}
if (failed) {
    console.error(`\n${failed} pair(s) below ${MIN}:1`);
    process.exit(1);
}
console.log('\nall state chips clear 4.5:1');
