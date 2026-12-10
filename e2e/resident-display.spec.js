const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

test('resident card and owner profile show Arabic digits without empty separators', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderResidentsGrid === 'function' && typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.currentUserRole = 'manager';
        state.buildingName = 'برج الاختبار';
        state.defaultSubscription = 100;
        state.floorCount = 2;
        state.apartmentsPerFloor = 10;
        state.residents = [
            { id: 'with-phone', name: 'مالك برقم', apartmentNumber: '7', floor: '2', phone: '01012345678', monthlyAmount: 100, subscriptionRates: [], billingStartMonth: '2026-11-01', createdAt: '2025-01-01T00:00:00Z' },
            { id: 'no-phone', name: 'مالك بدون رقم', apartmentNumber: '8', floor: '2', phone: '', monthlyAmount: 100, subscriptionRates: [], billingStartMonth: '2026-11-01', createdAt: '2025-01-01T00:00:00Z' },
        ];
        state.income = [{ id: 'paid-no-phone', residentId: 'no-phone', month: 'نوفمبر 2026', amount: 100, paymentMethod: 'cash', date: '2026-11-02T00:00:00Z' }];
        state.expenses = []; state.adjustments = []; state.notices = []; state.ownerNotifications = [];
        renderAll();
        switchTab('residents');
        renderResidentsGrid();
    });
    const tile = page.locator('#residentsGrid .apt-tile').filter({ hasText: 'مالك بدون رقم' });
    // Floor bands start closed on a phone; open floor 2 the way a manager would.
    if (!(await tile.isVisible())) {
        await page.locator('.floor-band[data-floor="2"] .floor-band-head').click();
    }
    await expect(tile).toBeVisible();
    await expect(tile.locator('.apt-tile-num')).toHaveText('٨');
    await expect(tile).toContainText('مسدد');
    await expect(tile).not.toContainText('·');
    await expect(tile.locator('.apt-tile-amount i')).toHaveCount(1);

    // The apartment's own figures live in its sheet, not on the tile.
    await tile.click();
    const sheet = page.locator('#apartmentSheet');
    await expect(sheet).toBeVisible();
    const meta = page.locator('#apartmentSheetMeta');
    await expect(meta).toContainText('الدور الثاني');
    await expect(meta).not.toContainText('٢ ·');
    // نفس سعر الاشتراك الساري اللي في الترويسة، وبـ«ج.م» زي باقي الأرقام.
    await expect(sheet.locator('.sheet-figure').filter({ hasText: 'الاشتراك' }).locator('strong')).toHaveText('١٠٠ ج.م');
    await expect(sheet.locator('.sheet-figure').filter({ hasText: 'المتأخرات' }).locator('strong')).toHaveText('٠ ج.م');
    await sheet.screenshot({ path: test.info().outputPath('manzil-apartment-sheet-after.png') });
    await page.evaluate(() => closeModal('apartmentSheet'));
    await expect(sheet).toBeHidden();

    await page.evaluate(() => {
        // البوابة بتقرأ قائمة شقق المالك نفسه — في الإنتاج الـRLS بيرجّع شققه بس،
        // فهنا بنعمل نفس الحاجة بدل ما نسيب قائمة المدير (شقتين) في الحالة.
        state.residents = state.residents.filter(unit => unit.id === 'no-phone');
        window.currentUserRole = 'owner';
        window.currentResidentId = 'no-phone';
        document.body.classList.add('owner-mode');
        window.renderOwnerPortal();
    });
    const ownerPortal = page.locator('#ownerPortal');
    await expect(ownerPortal).toContainText('الشقة ٨ • برج الاختبار');
    await expect(ownerPortal).toContainText('اشتراك الشهر');
    await expect(ownerPortal).toContainText('١٠٠');
    await expect(ownerPortal).toContainText('٠ ج.م');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(4500);
    await page.screenshot({ path: test.info().outputPath('manzil-owner-after.png'), fullPage: true });
});

test('floors run from the first floor up, are named in order, and the label sits in the middle of the card', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.currentUserRole = 'manager';
        state.buildingName = 'برج الاختبار';
        state.defaultSubscription = 300;
        state.floorCount = 5;
        state.apartmentsPerFloor = 3;
        // Stored in reverse on purpose: the map orders the bands itself.
        state.residents = [
            { id: 'f4', name: 'مالك 41', apartmentNumber: '41', floor: '4', monthlyAmount: 300, subscriptionRates: [], billingStartMonth: '2026-01-01', createdAt: '2025-01-01T00:00:00Z' },
            { id: 'f3', name: 'مالك 31', apartmentNumber: '31', floor: '3', monthlyAmount: 300, subscriptionRates: [], billingStartMonth: '2026-01-01', createdAt: '2025-01-01T00:00:00Z' },
            { id: 'f2', name: 'مالك 21', apartmentNumber: '21', floor: '2', monthlyAmount: 300, subscriptionRates: [], billingStartMonth: '2026-01-01', createdAt: '2025-01-01T00:00:00Z' },
            { id: 'f1', name: 'مالك 11', apartmentNumber: '11', floor: '1', monthlyAmount: 300, subscriptionRates: [], billingStartMonth: '2026-01-01', createdAt: '2025-01-01T00:00:00Z' },
            { id: 'none', name: 'مالك بدون دور', apartmentNumber: '99', floor: '', monthlyAmount: 300, subscriptionRates: [], billingStartMonth: '2026-01-01', createdAt: '2025-01-01T00:00:00Z' }
        ];
        state.income = []; state.expenses = []; state.adjustments = []; state.notices = []; state.ownerNotifications = [];
        renderAll();
        switchTab('residents');
        renderResidentsGrid();
    });

    const bands = page.locator('#residentsGrid .floor-band');
    await expect(bands).toHaveCount(5);
    // Floor 1 first and then upwards; the apartments with no floor come last.
    expect(await bands.evaluateAll(nodes => nodes.map(node => node.dataset.floor))).toEqual(['1', '2', '3', '4', '']);
    expect(await page.locator('#residentsGrid .floor-band-label').evaluateAll(nodes => nodes.map(node => node.textContent.trim())))
        .toEqual(['الدور الأول', 'الدور الثاني', 'الدور الثالث', 'الدور الرابع', 'بدون دور']);

    // The counter and the arrears flag stay on one edge, the chevron on the other, and the label is centred.
    const geometry = await page.locator('.floor-band[data-floor="2"] .floor-band-head').evaluate(head => {
        const card = head.getBoundingClientRect();
        const label = head.querySelector('.floor-band-label').getBoundingClientRect();
        const side = head.querySelector('.floor-band-side').getBoundingClientRect();
        const chevron = head.querySelector('.floor-band-chevron').getBoundingClientRect();
        return {
            offset: Math.abs((label.left + label.width / 2) - (card.left + card.width / 2)),
            sideOnStart: Math.round(card.right - side.right),
            chevronOnEnd: Math.round(chevron.left - card.left),
            flagHeight: Math.round(head.querySelector('.floor-band-flag').getBoundingClientRect().height)
        };
    });
    // The label sits on the card's own centre line, not on the space the edges leave over.
    expect(geometry.offset).toBeLessThanOrEqual(1);
    expect(geometry.sideOnStart).toBeLessThanOrEqual(2);
    expect(geometry.chevronOnEnd).toBeLessThanOrEqual(2);
    // The arrears flag stays on one line, so it never grows into the label.
    expect(geometry.flagHeight).toBeLessThanOrEqual(20);
});

test('the residents summary explains a waiver and a prior balance in one small line', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderResidentsGrid === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.currentUserRole = 'manager';
        state.buildingName = 'برج الاختبار';
        state.defaultSubscription = 200;
        state.floorCount = 1;
        state.apartmentsPerFloor = 2;
        state.residents = [
            { id: 'waived', name: 'شقة معفاة جزئيًا', apartmentNumber: '1', floor: '1', monthlyAmount: 200, subscriptionRates: [], billingStartMonth: '2026-11-01', createdAt: '2025-01-01T00:00:00Z' },
            { id: 'prior', name: 'شقة برصيد سابق', apartmentNumber: '2', floor: '1', monthlyAmount: 200, subscriptionRates: [], billingStartMonth: '2026-11-01', createdAt: '2025-01-01T00:00:00Z' }
        ];
        state.income = [];
        state.expenses = [];
        state.adjustments = [
            { id: 'w1', residentId: 'waived', kind: 'waiver', effectiveMonth: '2026-11-01', amount: 50, reason: 'إعفاء' },
            { id: 'p1', residentId: 'prior', kind: 'prior_balance', effectiveMonth: '2026-11-01', amount: 40, reason: 'رصيد' }
        ];
        state.priorBalanceEnabled = true;
        state.notices = []; state.ownerNotifications = [];
        renderAll();
        switchTab('residents');
        renderResidentsGrid();
    });
    const note = page.locator('#residentsSummaryNote');
    await expect(note).toBeVisible();
    // الفرق بين «الاشتراك الشهري» ٤٠٠ في الترويسة و«المستحق» هنا بقى مكتوب تحته.
    await expect(note).toContainText('المستحق بعد إعفاء/تخفيض/تسوية');
    await expect(note).toContainText('المسدد شامل رصيد سابق');
    await expect(page.locator('#residentsMonthlyTotal')).toContainText('٤٠٠');
});
