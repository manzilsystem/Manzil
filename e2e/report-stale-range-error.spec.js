const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// «معاينة» من غير شهر بداية/نهاية كانت بتطلع توست بس وتسيب التقرير زي ما هو، فأي
// رسالة قديمة أو ماركر «جارٍ تحديث التقرير…» بيفضل مكتوب على شاشة مافيهاش تقرير.
// المطلوب: النص الظاهر النهائي يقول للمستخدم يعمل إيه، وأول رسمة سليمة تمسحه.
const seed = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
    state.residents = ['أحمد سمير', 'سعيد علي', 'منى حسن'].map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
    const months = ['يناير 2024', 'فبراير 2024', 'مارس 2024'];
    state.income = []; let k = 0;
    state.residents.forEach((r, i) => months.forEach((m, j) => { if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150, paymentMethod: j % 2 ? 'cash' : 'instapay' }); }));
    state.expenses = [{ id: 'e1', month: 'يناير 2024', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' }];
    state.adjustments = [];
    renderAll();
};

test('an empty period selection says what to do, and a good render clears it', async ({ page }) => {
    test.setTimeout(90_000);
    await loadShell(page);
    await page.evaluate(seed);
    await page.evaluate(() => { switchTab('reports'); switchReportTab('period'); });
    await page.waitForTimeout(500);

    const out = await page.evaluate(async () => {
        const preview = () => document.getElementById('periodReportPreview').innerText.trim();
        const from = document.getElementById('periodReportFrom');
        const to = document.getElementById('periodReportTo');
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

        // ١) اختيار ناقص: «من شهر» متملي و«إلى شهر» فاضي.
        const opts = [...from.options].map(o => o.value).filter(Boolean);
        from.value = opts[0];
        to.value = '';
        generatePeriodReport();
        await wait(800);
        const emptyText = preview().slice(0, 120);

        // ٢) فترة سليمة: التقرير يرسم، والنص القديم يختفي.
        to.value = opts[opts.length - 1];
        generatePeriodReport();
        await wait(900);
        const filledText = preview().slice(0, 160);
        return { emptyText, filledText, opts: opts.length };
    });

    expect(out.emptyText, JSON.stringify(out)).toContain('اختر شهر البداية والنهاية');
    expect(out.emptyText, JSON.stringify(out)).not.toContain('جارٍ تحديث التقرير');
    expect(out.filledText, JSON.stringify(out)).not.toContain('اختر شهر البداية والنهاية');
    expect(out.filledText, JSON.stringify(out)).not.toContain('جارٍ تحديث التقرير');
});
