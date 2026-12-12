const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// أرضية اللمس ٤٤×٤٤ (قاعدة الـ DS). النوافذ اللي اتظبطت بتتسجل هنا، والتست بيفتحها
// على ٣٩٠ وبيقيس كل زر ظاهر جواها.
// pinLockModal مستثنى: فيه أزرار ٤٠×٤٤ و٢٤ طولها جوه ملفات الدخول اللي مش بنلمسها.
const DIALOGS = ['ownerReportPhotoModal', 'incomeModal', 'expenseModal', 'residentModal', 'settingsModal'];

test('every button in the tuned dialogs is at least 44 by 44', async ({ page }) => {
    test.setTimeout(120_000);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function');
    await page.setViewportSize({ width: 390, height: 844 });
    for (const id of DIALOGS) {
        const small = await page.evaluate(async (id) => {
            const dialog = document.getElementById(id);
            if (!dialog) return [{ error: 'missing dialog ' + id }];
            const wasHidden = dialog.classList.contains('hidden');
            dialog.classList.remove('hidden');
            dialog.style.display = 'flex';
            await new Promise(resolve => setTimeout(resolve, 250));
            const rows = [...dialog.querySelectorAll('button')]
                .map(btn => { const r = btn.getBoundingClientRect(); return { btn, r }; })
                .filter(x => x.r.width > 0 && x.r.height > 0)
                .filter(x => x.r.width < 44 || x.r.height < 44)
                .map(x => ({ text: (x.btn.textContent || '').trim().slice(0, 24), w: Math.round(x.r.width), h: Math.round(x.r.height), cls: String(x.btn.className).slice(0, 40) }));
            if (wasHidden) dialog.classList.add('hidden');
            dialog.style.display = '';
            return rows;
        }, id);
        expect(small, id + ' فيه زر أصغر من 44×44: ' + JSON.stringify(small)).toEqual([]);
    }
});
