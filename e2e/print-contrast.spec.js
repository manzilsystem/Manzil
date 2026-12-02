const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const fixture = fs.readFileSync(path.join(__dirname, 'zz-fixture.js'), 'utf8');

/** WCAG contrast helpers, run in the page. */
function collectContrast() {
    const parse = value => {
        const match = String(value || '').match(/rgba?\(([^)]+)\)/);
        if (!match) return null;
        const parts = match[1].split(',').map(part => parseFloat(part));
        return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
    };
    const luminance = ({ r, g, b }) => {
        const channel = c => {
            const v = c / 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a, b) => {
        const l1 = luminance(a);
        const l2 = luminance(b);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const backgroundOf = el => {
        let node = el;
        while (node && node !== document.documentElement) {
            const bg = parse(getComputedStyle(node).backgroundColor);
            if (bg && bg.a > 0.5) return bg;
            node = node.parentElement;
        }
        return { r: 255, g: 255, b: 255, a: 1 };
    };
    const root = document.querySelector('[data-print-target]');
    if (!root) return [{ text: 'no printed report', ratio: 0 }];
    const bad = [];
    root.querySelectorAll('*').forEach(el => {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return;
        const ownText = Array.from(el.childNodes)
            .filter(node => node.nodeType === 3)
            .map(node => node.textContent.trim())
            .join(' ')
            .trim();
        if (!ownText) return;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const fg = parse(style.color);
        if (!fg) return;
        const value = ratio(fg, backgroundOf(el));
        if (value < 4.5) bad.push({ text: ownText.slice(0, 40), ratio: Number(value.toFixed(2)), color: style.color });
    });
    return bad;
}

test('every line inside the printed report is readable on paper', async ({ page }) => {
    test.setTimeout(120000);
    await page.goto('/index.html');
    await page.waitForFunction(() => typeof renderAll === 'function');
    await page.evaluate(fixture);
    await page.evaluate(() => { switchTab('reports'); renderAll(); });
    await page.waitForTimeout(300);
    await page.evaluate(async () => {
        const month = document.getElementById('reportMonthSelect');
        if (month && month.options.length) month.value = month.options[month.options.length - 1].value;
        await generateLandlordReport();
    });
    await page.waitForTimeout(400);
    await page.emulateMedia({ media: 'print' });
    await page.waitForTimeout(200);
    const bad = await page.evaluate(collectContrast);
    expect(bad, 'text below 4.5:1 on paper: ' + JSON.stringify(bad)).toEqual([]);
});
