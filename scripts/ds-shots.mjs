import { chromium } from '@playwright/test';
import fs from 'node:fs';

const BASE = process.env.DS_BASE_URL || 'http://127.0.0.1:8123';
const OUT = process.env.DS_SHOTS_DIR || 'ds-shots';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const WIDTHS = [320, 390, 768, 1280, 1440];

const FIXTURE = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    document.getElementById('appSplash')?.remove();
    state.buildingName = 'برج الهدى';
    state.managerName = 'محمد عادل';
    state.residents = [
        { id: 'r1', name: 'أحمد محمد', apartmentNumber: '3', phone: '01000000003', monthlyAmount: 200, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 200 }] },
        { id: 'r2', name: 'سمير عبد الله', apartmentNumber: '4', phone: '01000000004', monthlyAmount: 200, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 200 }] },
        { id: 'r3', name: 'هدى سعيد', apartmentNumber: '5', phone: '01000000005', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }] }
    ];
    state.income = [
        { id: 'i1', residentId: 'r1', amount: 200, month: '2026-11', date: '2026-11-03', cashAccountCode: 'main', purposeCode: 'subscription' },
        { id: 'i2', residentId: 'r2', amount: 60, month: '2026-11', date: '2026-11-05', cashAccountCode: 'main', purposeCode: 'subscription' },
        { id: 'i3', residentId: 'r3', amount: 100, month: '2026-11', date: '2026-11-07', cashAccountCode: 'main', purposeCode: 'subscription' }
    ];
    state.expenses = [
        { id: 'e1', category: 'maintenance', amount: 120, month: '2026-11', date: '2026-11-04', notes: 'صيانة الأسانسير' }
    ];
    window.saveState = async () => true;
    if (typeof renderAll === 'function') renderAll();
};

const browser = await chromium.launch();

async function shot(page, file, options = {}) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${file}`, ...options });
    console.log('shot', file);
}

// 1) صفحة المعاينة المختصرة: الخمس مقاسات × الوضعين
for (const theme of ['dark', 'light']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${BASE}/design-system-preview.html?w=${width}&theme=${theme}`, { waitUntil: 'load' });
        await page.waitForTimeout(500);
        await shot(page, `preview-${theme}-${width}.png`, { fullPage: true });
    }
    await context.close();
}

// 2) صفحة التوثيق: كل قسم لوحده (مقروء على أي مقاس)
for (const theme of ['dark', 'light']) {
    for (const width of [390, 1280]) {
        const context = await browser.newContext({ viewport: { width, height: 900 } });
        const page = await context.newPage();
        await page.goto(`${BASE}/design-system.html?theme=${theme}`, { waitUntil: 'load' });
        await page.waitForTimeout(500);
        const names = ['tokens', 'buttons', 'fields', 'tables', 'amounts', 'badges', 'states', 'alerts', 'modal', 'search', 'a11y', 'sizes'];
        for (let i = 0; i < names.length; i++) {
            if (theme === 'light' && ![1, 3, 6, 9].includes(i)) continue;
            // سكرين شوت للـviewport مش للعنصر: تصوير العنصر نفسه كان بيقصّ أول سطر
            // من غير ما يبان إن الصفحة سليمة. بننسكرول لتحت الهيدر الثابت وبنصوّر الشاشة.
            const top = await page.evaluate(([idx]) => {
                const sec = document.querySelectorAll('.ds-section')[idx];
                const bar = document.querySelector('.ds-docs__bar');
                return Math.max(0, sec.getBoundingClientRect().top + window.scrollY - (bar ? bar.offsetHeight : 0) - 12);
            }, [i]);
            await page.evaluate(y => window.scrollTo(0, y), top);
            await page.waitForTimeout(150);
            await page.screenshot({ path: `${OUT}/docs-${theme}-${width}-${i + 1}-${names[i]}.png` });
            console.log('shot', `docs-${theme}-${width}-${names[i]}`);
        }
        await context.close();
    }
}

// 3) التطبيق: الشاشة الرئيسية زي ما هي (إثبات إن الدفعة دي ماغيّرتش شكل)
for (const theme of ['dark', 'light']) {
    for (const width of [390, 1280]) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(String(e.message)));
        await page.goto(`${BASE}/index.html`, { waitUntil: 'load' });
        await page.waitForSelector('#pinLockModal');
        await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t); }, theme);
        await page.evaluate(FIXTURE);
        await page.waitForTimeout(600);
        await shot(page, `app-home-${theme}-${width}.png`, { fullPage: true });

        if (errors.length) console.log('pageerrors', width, theme, errors.slice(0, 3));
        await context.close();
    }
}

await browser.close();
console.log('done');
