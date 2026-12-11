#!/usr/bin/env node
/* فحص التباين (WCAG) للوضعين — الغامق والفاتح.
   ١) شرائح الحالة: نص بلون الحالة فوق خلفية --p-<theme>-<name>-soft.
   ٢) كارت شاشة الدخول: حبر كل نص فوق أسوأ خلفية مركبة مقيسة للكارت الزجاجي
      (زجاج + صورة الخلفية). الخلفيات المقيسة تحت متسجلة بتاريخ القياس.
   بيفشل لو أي زوج < 4.5:1 (AA للنص العادي). */
import fs from 'node:fs';
import path from 'node:path';

const MIN = 4.5;
const css = fs.readFileSync(path.join(path.resolve(import.meta.dirname, '..'), 'css', 'style.css'), 'utf8');

const tokensFor = (theme) => {
    const map = new Map();
    const re = new RegExp(`--p-${theme}-([a-z0-9-]+)\\s*:\\s*([^;]+);`, 'g');
    for (const m of css.matchAll(re)) if (!map.has(m[1])) map.set(m[1], m[2].trim());
    return map;
};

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
// خلفية soft: إما hex، أو color-mix(in srgb, var(--p-<theme>-X) N%, var(--p-<theme>-surface))
const softBg = (name, surface, theme) => {
    const tokens = tokensFor(theme);
    const raw = tokens.get(`${name}-soft`);
    if (!raw) return null;
    const flat = hex(raw);
    if (flat) return flat;
    const mix = raw.match(new RegExp(`color-mix\\(in srgb,\\s*var\\(--p-${theme}-([a-z0-9-]+)\\)\\s+([\\d.]+)%,\\s*var\\(--p-${theme}-([a-z0-9-]+)\\)`));
    if (!mix) return null;
    const a = hex(tokens.get(mix[1]) || ''), b = hex(tokens.get(mix[3]) || '');
    if (!a || !b) return null;
    const p = Number(mix[2]) / 100;
    return [0, 1, 2].map((i) => Math.round(a[i] * p + b[i] * (1 - p)));
};



const families = ['danger', 'due', 'money', 'info', 'gold', 'primary'];
let failed = 0;
const checkTheme = (theme) => {
    const tokens = tokensFor(theme);
    const surface = hex(tokens.get('surface') || '');
    if (!surface) { console.error(`cannot read --p-${theme}-surface`); failed++; return; }
    console.log(`\n${theme}-mode state chips (text on --p-${theme}-*-soft)`);
    for (const fam of families) {
        const bg = softBg(fam, surface, theme);
        if (!bg) continue;
        // نص الشريحة هو توكن الـink لو موجود (ده المعرّف للنص فوق الخلفية الناعمة)، وإلا اللون الأساسي
        const keys = tokens.has(`${fam}-ink`) ? [`${fam}-ink`] : [fam];
        for (const key of keys) {
            const fg = hex(tokens.get(key) || '');
            if (!fg) continue;
            const r = ratio(fg, bg);
            const ok = r >= MIN;
            if (!ok) failed++;
            console.log(`${ok ? 'ok  ' : 'FAIL'} ${fam.padEnd(8)} --p-${theme}-${key.padEnd(14)} ${r.toFixed(2)}:1`);
        }
    }
};
checkTheme('dark');
checkTheme('light');

/* ---- Sign-in card (glass) ------------------------------------------------
   The card is translucent, so the ink sits on the photo seen through it. The
   backgrounds below are the least favourable measured composites (sampled from
   the rendered page on 2026-12-10 at 390x844 and 1440x900, both themes); the
   card must clear AA on the worst one. */
const loginCss = fs.readFileSync(path.join(path.resolve(import.meta.dirname, '..'), 'css', 'login.css'), 'utf8');
const authInks = {
    dark: { bg: [0x18, 0x2c, 0x5b], names: ['ink-title', 'ink-hint', 'ink-label', 'ink-muted', 'accent-ink', 'error-ink', 'success-ink'] },
    light: { bg: [0xea, 0xec, 0xeb], names: ['ink-title', 'ink-hint', 'ink-label', 'ink-muted', 'accent-ink', 'error-ink', 'success-ink'] }
};
const darkBlock = loginCss.slice(loginCss.indexOf('#pinLockModal {'), loginCss.indexOf('#pinLockModal > *'));
const lightBlock = loginCss.slice(loginCss.indexOf('html[data-theme="light"] #pinLockModal {'));
const tokenIn = (block, name) => {
    const m = block.match(new RegExp(`--auth-${name}\\s*:\\s*(#[0-9a-f]{6})`, 'i'));
    return m ? m[1] : null;
};
for (const theme of ['dark', 'light']) {
    const block = theme === 'dark' ? darkBlock : lightBlock;
    console.log(`\n${theme}-mode sign-in card (ink on measured glass ${'#' + authInks[theme].bg.map(v => v.toString(16).padStart(2, '0')).join('')})`);
    for (const name of authInks[theme].names) {
        const fg = hex(tokenIn(block, name) || '');
        if (!fg) { console.log(`skip --auth-${name} (not a hex token in this theme)`); continue; }
        const r = ratio(fg, authInks[theme].bg);
        const ok = r >= MIN;
        if (!ok) failed++;
        console.log(`${ok ? 'ok  ' : 'FAIL'} --auth-${name.padEnd(14)} ${r.toFixed(2)}:1`);
    }
}

if (failed) {
    console.error(`\n${failed} pair(s) below ${MIN}:1`);
    process.exit(1);
}
console.log('\nall checked pairs clear 4.5:1 (both themes)');
