const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// على شاشة ٣٦٠: عناصر الإعدادات ما تتقلّصش ولا تتقص، صف تحديث النسخ الاحتياطي يفضل جوّه الكارت،
// وتلميح المساعد بيلفّ بدل ما يتقص بنقط. البديل القديم كان بيقفل كلاسات Tailwind نصية.

async function seed(page) {
    await loadShell(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدى';
        state.managerName = 'مدير';
        state.startingBalance = 1000;
        state.residents = [{ id: 'r1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }] }];
        state.income = [];
        state.expenses = [];
        renderAll();
        window.openSettingsModal();
    });
    await page.waitForSelector('#settingsModal:not(.hidden)', { timeout: 10_000 });
    await page.waitForTimeout(250);
}

test('settings overview children keep their full height instead of shrinking', async ({ page }) => {
    await seed(page);
    const children = await page.evaluate(() => {
        const overview = document.querySelector('#settingsModal .settings-overview');
        return Array.from(overview.children).map(child => {
            const box = child.getBoundingClientRect();
            return {
                cls: String(child.className).slice(0, 40),
                height: Math.round(box.height),
                scroll: child.scrollHeight,
                client: child.clientHeight
            };
        });
    });
    expect(children.length).toBeGreaterThan(1);
    for (const child of children) {
        expect(child.height, `${child.cls} collapsed`).toBeGreaterThan(30);
        expect(child.height, `${child.cls} is clipped (${child.height} < ${child.scroll})`).toBeGreaterThanOrEqual(child.scroll - 4);
    }
});

test('the backup refresh row stays inside its card at 360px', async ({ page }) => {
    // رد وهمي على نداء النسخ الاحتياطي: بنختبر العرض الحقيقي من غير سيرفر ومن غير ما نلمس كود التطبيق.
    const fixture = {
        backups: [{ tag: 'backup-2026-12-17T04-00-00', created_at: '2026-12-17T04:00:00.000Z', size_bytes: 5_242_880 }],
        restoreRequests: [],
        backupRequests: [],
        canDownload: true,
        canRestore: true
    };
    await page.route('**/functions/v1/backup-console', route => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(fixture)
    }));
    await seed(page);
    await page.evaluate(() => window.openModal('backupModal'));
    await page.waitForSelector('#backupRefreshNotice', { state: 'visible', timeout: 10_000 });
    await page.waitForTimeout(400);
    const row = await page.evaluate(() => {
        const notice = document.getElementById('backupRefreshNotice');
        const button = document.querySelector('[data-action="loadBackupConsole"]');
        const panel = document.getElementById('backupModal');
        if (!notice || !button) return null;
        const buttonBox = button.getBoundingClientRect();
        const panelBox = panel.getBoundingClientRect();
        return {
            visible: buttonBox.width > 0 && buttonBox.height > 0,
            insideRight: Math.round(buttonBox.right) <= Math.round(panelBox.right) + 1,
            insideLeft: Math.round(buttonBox.left) >= Math.round(panelBox.left) - 1,
            height: Math.round(buttonBox.height),
            noticeText: notice.textContent.trim(),
            noticeW: Math.round(notice.getBoundingClientRect().width),
            sameRow: Math.abs(Math.round(buttonBox.top) - Math.round(notice.getBoundingClientRect().top)) < 4,
            panelOverflow: Math.round(panel.scrollWidth - panel.clientWidth)
        };
    });
    expect(row, 'the backup refresh row must render').not.toBeNull();
    expect(row.visible).toBe(true);
    expect(row.insideRight, 'the refresh button spills past its card on the right').toBe(true);
    expect(row.insideLeft, 'the refresh button spills past its card on the left').toBe(true);
    expect(row.height).toBeGreaterThanOrEqual(44);
    expect(row.noticeW, 'the notice got squeezed below its basis instead of pushing the button to a new line').toBeGreaterThanOrEqual(150);
    expect(row.sameRow, 'the button stayed on the notice line instead of wrapping below it').toBe(false);
    expect(row.panelOverflow, 'the backup panel scrolls sideways').toBeLessThanOrEqual(1);
    expect(row.noticeText.length).toBeGreaterThan(5);
});

test('the assistant composer hint wraps instead of cutting the sentence', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => {
        const dialog = document.getElementById('assistantModal');
        dialog.classList.remove('hidden');
        dialog.style.display = 'flex';
        dialog.removeAttribute('inert');
    });
    await page.waitForTimeout(300);
    const hint = await page.evaluate(() => {
        const el = document.getElementById('assistantInputHint');
        if (!el) return null;
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return {
            visible: box.width > 0,
            whiteSpace: style.whiteSpace,
            textOverflow: style.textOverflow,
            overflowX: style.overflow,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            lines: Math.round(box.height / (parseFloat(style.lineHeight) || parseFloat(style.fontSize)))
        };
    });
    expect(hint, 'the composer hint must exist').not.toBeNull();
    expect(hint.visible).toBe(true);
    expect(hint.whiteSpace).toBe('normal');
    expect(hint.textOverflow).not.toBe('ellipsis');
    expect(hint.scrollWidth, 'the hint is cut horizontally').toBeLessThanOrEqual(hint.clientWidth + 1);
});
