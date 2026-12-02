const { test, expect } = require('@playwright/test');
const { fixtureNow, loadShell } = require('./helpers');

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const arDigits = value => String(value).replace(/\d/g, digit => '٠١٢٣٤٥٦٧٨٩'[digit]);

function monthStartIso(offset) {
    const d = fixtureNow();
    d.setDate(1);
    d.setMonth(d.getMonth() + offset);
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
}

function monthKey(offset) {
    const d = fixtureNow();
    d.setDate(1);
    d.setMonth(d.getMonth() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(offset) {
    const d = fixtureNow();
    d.setDate(1);
    d.setMonth(d.getMonth() + offset);
    return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

const RESIDENT = { id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, phone: '201000000001', createdAt: monthStartIso(-1) };

function report(overrides = {}) {
    return {
        id: 'a1b2c3d4-0000-0000-0000-000000000001',
        building_id: 'building-1',
        resident_id: 'r1',
        month: monthKey(0),
        amount: 100,
        method: 'instapay',
        note: 'تحويل من البنك',
        photo_path: null,
        status: 'pending',
        reported_by: 'owner-user',
        decided_by: null,
        decided_at: null,
        decision_reason: null,
        created_at: new Date(fixtureNow().getTime() - 3600_000).toISOString(),
        ...overrides
    };
}

/**
 * The shell runs offline: the queue reads through a stub client that also keeps the
 * server-side state (status change + link) so the refresh after a decision is real.
 */
async function seed(page, options = {}) {
    await loadShell(page);
    await page.waitForFunction(() => typeof submitIncomePayment === 'function' && typeof refreshOwnerReportsQueue === 'function');
    await page.evaluate(seedOptions => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.saveWithRollback = async () => {
            syncCashboxBalancesAfterSnapshot();
            return true;
        };
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.startingBalance = 500;
        state.paymentAllocationPolicy = 'oldest_first';
        state.residents = seedOptions.residents;
        state.income = seedOptions.income || [];
        state.expenses = [];
        state.notices = [];
        state.auditLogs = [];
        state.cashTransfers = [];
        state.cashAccountBalances = { main: 500, development: 0, emergency: 0 };
        state.managerNotifications = [];
        initializeCashboxAccountingSnapshot();
        renderAll();

        activeBuildingId = 'building-1';
        activeSession = { user: { id: 'manager-1' } };
        window.__rpcCalls = [];
        window.__rpcError = null;
        window.__reports = seedOptions.reports;
        window.__links = seedOptions.links || [];
        supabaseClient.from = table => {
                const rows = table === 'owner_payment_reports'
                    ? window.__reports
                    : (table === 'owner_payment_report_income' ? window.__links : []);
            const result = { data: rows, error: null };
            const chain = {
                select() { return chain; },
                update() { return chain; },
                insert(row) { (window.__logRows = window.__logRows || []).push(row); return Promise.resolve({ data: null, error: null }); },
                is() { return chain; },
                eq() { return chain; },
                in() { return chain; },
                order() { return chain; },
                limit() { return Promise.resolve(result); },
                then(resolve) { return Promise.resolve(result).then(resolve); }
            };
            return chain;
        };
        supabaseClient.auth = { getSession: async () => ({ data: { session: { user: { id: 'manager-1' } } } }) };
        supabaseClient.rpc = (name, params) => {
            window.__rpcCalls.push({ name, params });
            if (window.__rpcError) return Promise.resolve({ data: null, error: window.__rpcError });
            const target = window.__reports.find(item => item.id === params.p_report_id);
            if (target) {
                target.status = name === 'accept_owner_payment_report' ? 'accepted' : 'rejected';
                target.decided_at = new Date().toISOString();
                if (name === 'accept_owner_payment_report') {
                    (params.p_income_ids || []).forEach(incomeId => window.__links.push({ report_id: target.id, income_id: incomeId }));
                }
            }
            return Promise.resolve({ data: target || null, error: null });
        };
    }, { residents: [RESIDENT], ...options });
    await page.evaluate(() => {
        switchTab('reports');
        switchReportTab('arrears');
    });
    await page.waitForFunction(() => document.querySelectorAll('#ownerReportsList .owner-report-card').length > 0);
}

function cashboxMain(page) {
    return page.evaluate(() => getCashAccountBalance('main'));
}

test('accepting a report records the payment through the collection core and links it', async ({ page }) => {
    await seed(page, { reports: [report()] });

    const card = page.locator('#ownerReportsList .owner-report-card').first();
    await expect(card).toContainText('شقة ٣ · أحمد');
    await expect(card).toContainText(arDigits(100) + ' ج.م');
    await expect(card).toContainText('معلّق');
    await expect(page.locator('#ownerReportsQueueCount')).toContainText('بلاغ واحد معلّق');

    await card.locator('[data-action="acceptOwnerPaymentReport"]').click();
    await expect(page.locator('#ownerReportsList .owner-report-card').first()).toContainText('مقبول');
    await expect(page.locator('#ownerReportsList .owner-report-card').first()).toContainText('مربوط بـدفعة واحدة');

    const saved = await page.evaluate(() => ({
        income: state.income.map(item => ({ id: item.id, month: item.month, amount: item.amount, purposeCode: item.purposeCode })),
        rpc: window.__rpcCalls
    }));
    expect(saved.income).toEqual([{ id: saved.income[0].id, month: monthLabel(0), amount: 100, purposeCode: 'subscription' }]);
    expect(saved.rpc).toHaveLength(1);
    expect(saved.rpc[0].name).toBe('accept_owner_payment_report');
    expect(saved.rpc[0].params.p_income_ids).toEqual([saved.income[0].id]);
    expect(await cashboxMain(page)).toBe(600);
    await expect(page.locator('#ownerReportsQueueCount')).toBeHidden();
});

test('rejecting a report asks for an optional reason, writes no money, and only records the decision', async ({ page }) => {
    await seed(page, { reports: [report()] });

    await page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="rejectOwnerPaymentReport"]').click();
    await expect(page.locator('#ownerReportReason')).toBeVisible();
    await page.locator('#ownerReportReason').fill('مفيش تحويل بالمبلغ ده');
    await page.locator('[data-action="confirmOwnerReportReject"]').click();
    await expect(page.locator('#ownerReportsList .owner-report-card').first()).toContainText('مرفوض');

    const after = await page.evaluate(() => ({
        incomeCount: state.income.length,
        rpc: window.__rpcCalls,
        status: window.__reports[0].status
    }));
    expect(after.incomeCount).toBe(0);
    expect(after.status).toBe('rejected');
    expect(after.rpc).toHaveLength(1);
    expect(after.rpc[0].name).toBe('reject_owner_payment_report');
    expect(after.rpc[0].params.p_reason).toBe('مفيش تحويل بالمبلغ ده');
    expect(await cashboxMain(page)).toBe(500);
});

test('cancelling the reject reason leaves the report pending', async ({ page }) => {
    await seed(page, { reports: [report()] });
    await page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="rejectOwnerPaymentReport"]').click();
    await page.locator('[data-action="cancelOwnerReportReject"]').click();
    await expect(page.locator('#ownerReportReason')).toHaveCount(0);
    await expect(page.locator('#ownerReportsList .owner-report-card').first()).toContainText('معلّق');
    expect(await page.evaluate(() => window.__rpcCalls.length)).toBe(0);
});

test('a decided report can be sent to the owner on WhatsApp with the decision and no server send', async ({ page }) => {
    await seed(page, { reports: [report({ status: 'accepted', decided_at: new Date().toISOString() })] });
    await page.evaluate(() => {
        window.__opened = [];
        window.open = (url) => { window.__opened.push(url); return null; };
    });

    await page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="notifyOwnerOfReportDecision"]').click();
    await page.waitForFunction(() => (window.__opened || []).length > 0);

    const out = await page.evaluate(() => ({
        url: window.__opened[0],
        logRows: window.__logRows || [],
        text: decodeURIComponent(String(window.__opened[0]).split('text=')[1] || '')
    }));
    expect(out.url).toContain('https://wa.me/201000000001?text=');
    expect(out.text).toContain('تم قبول بلاغ الدفعة');
    expect(out.text).toContain('عن نوفمبر 2026');
    expect(out.text).toContain('100 ج.م');
    expect(out.logRows).toHaveLength(1);
    expect(out.logRows[0].kind).toBe('report_decision');
    expect(out.logRows[0].phone).toBe('201000000001');
    expect(out.logRows[0].result).toBe('opened');
});

test('an accepted report with no linked payments renders without an error', async ({ page }) => {
    await seed(page, { reports: [report({ status: 'accepted', decided_at: new Date().toISOString() })], links: [] });

    const card = page.locator('#ownerReportsList .owner-report-card').first();
    await expect(card).toContainText('مقبول');
    await expect(card).toContainText('مقبول من غير روابط دفعات');
    await expect(card.locator('[data-action="acceptOwnerPaymentReport"]')).toHaveCount(0);
    await expect(page.locator('#ownerReportsQueueCount')).toBeHidden();
});

test('a report amount that does not match the month asks first, then saves it as an "other" payment', async ({ page }) => {
    // الشقة بدأت محاسبتها من ديسمبر، والبلاغ عن نوفمبر: توزيع الاشتراك مستحيل، فالقرار للمدير.
    await seed(page, { reports: [report({ amount: 250 })], residents: [{ ...RESIDENT, createdAt: monthStartIso(1) }] });
    const dialogs = [];
    page.on('dialog', dialog => { dialogs.push(dialog.message()); dialog.accept(); });

    await page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="acceptOwnerPaymentReport"]').click();
    await expect(page.locator('#ownerReportsList .owner-report-card').first()).toContainText('مقبول');

    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]).toContain('مش مطابق لاشتراك');
    const saved = await page.evaluate(() => state.income.map(item => ({ amount: item.amount, purposeCode: item.purposeCode, month: item.month })));
    expect(saved).toEqual([{ amount: 250, purposeCode: 'other', month: monthLabel(0) }]);
    expect(await cashboxMain(page)).toBe(750);
});

test('a failed link after the payment is saved offers a retry instead of saving a second payment', async ({ page }) => {
    await seed(page, { reports: [report()] });
    await page.evaluate(() => { window.__rpcError = { message: 'amount_mismatch' }; });

    await page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="acceptOwnerPaymentReport"]').click();
    await expect(page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="retryOwnerReportLink"]')).toBeVisible();
    expect(await page.evaluate(() => state.income.length)).toBe(1);

    await page.evaluate(() => { window.__rpcError = null; });
    await page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="retryOwnerReportLink"]').click();
    await expect(page.locator('#ownerReportsList .owner-report-card').first()).toContainText('مقبول');
    const after = await page.evaluate(() => ({ income: state.income.length, calls: window.__rpcCalls.length }));
    expect(after.income).toBe(1);
    expect(after.calls).toBe(2);
});

test('the queue fits the phone, tablet and desktop widths', async ({ page }) => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
        await page.setViewportSize(viewport);
        await seed(page, { reports: [report()] });
        const metrics = await page.evaluate(() => {
            const queue = document.getElementById('ownerReportsQueue');
            const accept = queue.querySelector('[data-action="acceptOwnerPaymentReport"]');
            const rect = accept.getBoundingClientRect();
            return {
                overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                queueOverflow: queue.scrollWidth - queue.clientWidth,
                buttonVisible: rect.width > 0 && rect.height > 0,
                buttonHeight: Math.round(rect.height)
            };
        });
        expect(metrics.overflow, `page overflow at ${viewport.width}px`).toBeLessThanOrEqual(1);
        expect(metrics.queueOverflow, `queue overflow at ${viewport.width}px`).toBeLessThanOrEqual(1);
        expect(metrics.buttonVisible).toBe(true);
        expect(metrics.buttonHeight).toBeGreaterThanOrEqual(40);
    }
});

test('the manager notification for an owner payment report opens the arrears report', async ({ page }) => {
    await seed(page, { reports: [report()] });
    await page.evaluate(() => {
        state.managerNotifications = [{
            id: 'n1',
            title: 'بلاغ دفعة من مالك',
            body: 'شقة 3 أبلغت عن دفعة',
            actionPath: '/?tab=reports&report=arrears',
            readAt: null,
            createdAt: new Date().toISOString()
        }];
        switchTab('dashboard');
        renderManagerNotifications();
        document.getElementById('managerNotificationsMenu').classList.remove('hidden');
    });

    await page.locator('.manager-notification-row').first().click();
    await expect(page.locator('#tab-reports')).toBeVisible();
    await expect(page.locator('#arrearsPanel')).toBeVisible();
    await expect(page.locator('#ownerReportsList .owner-report-card')).toHaveCount(1);
});

test('after a reload with the payment saved but the link failed, accept never records a second payment', async ({ page }) => {
    await seed(page, { reports: [report()] });
    await page.evaluate(() => { window.__rpcError = { message: 'amount_mismatch' }; });
    await page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="acceptOwnerPaymentReport"]').click();
    await expect(page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="retryOwnerReportLink"]')).toBeVisible();
    const saved = await page.evaluate(() => state.income.map(row => ({ id: row.id, notes: row.notes, amount: row.amount, month: row.month, residentId: row.residentId })));
    expect(saved).toHaveLength(1);

    // إعادة تحميل حقيقية: الذاكرة بتضيع، وصف الدفعة بيفضل في الداتا.
    await seed(page, { reports: [report()], income: saved });
    const card = page.locator('#ownerReportsList .owner-report-card').first();
    await expect(card.locator('[data-action="retryOwnerReportLink"]')).toBeVisible();
    await card.locator('[data-action="acceptOwnerPaymentReport"]').click();
    await expect.poll(() => page.evaluate(() => state.income.length)).toBe(1);
    expect(await page.evaluate(() => window.__rpcCalls.length)).toBe(0);

    await card.locator('[data-action="retryOwnerReportLink"]').click();
    await expect(page.locator('#ownerReportsList .owner-report-card').first()).toContainText('مقبول');
    const after = await page.evaluate(() => ({ income: state.income.length, calls: window.__rpcCalls.length }));
    expect(after.income).toBe(1);
    expect(after.calls).toBe(1);
});

test('a 480-character owner note keeps the duplicate guard after a reload', async ({ page }) => {
    const longNote = 'س'.repeat(480);
    await seed(page, { reports: [report({ note: longNote })] });
    await page.evaluate(() => { window.__rpcError = { message: 'amount_mismatch' }; });
    await page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="acceptOwnerPaymentReport"]').click();
    await expect(page.locator('#ownerReportsList .owner-report-card').first()
        .locator('[data-action="retryOwnerReportLink"]')).toBeVisible();
    const saved = await page.evaluate(() => state.income.map(row => ({ id: row.id, notes: row.notes, amount: row.amount, month: row.month, residentId: row.residentId })));
    expect(saved).toHaveLength(1);
    // دفعة الاشتراك بتاخد بادئة «دفعة موزعة ...» قبل الملاحظة، فالبصمة بتبقى بعدها بشوية ومش بتتقطع أبدًا.
    expect(saved[0].notes).toContain('بلاغ a1b2c3d4');
    expect(saved[0].notes.indexOf('بلاغ a1b2c3d4')).toBeLessThan(80);
    // 500 للملاحظة اللي بنكتبها + بادئة الدفعة الموزعة اللي buildIncomePaymentRows بيضيفها.
    expect(saved[0].notes.length).toBeLessThanOrEqual(600);

    await seed(page, { reports: [report({ note: longNote })], income: saved });
    const card = page.locator('#ownerReportsList .owner-report-card').first();
    await expect(card.locator('[data-action="retryOwnerReportLink"]')).toBeVisible();
    await card.locator('[data-action="acceptOwnerPaymentReport"]').click();
    await expect.poll(() => page.evaluate(() => state.income.length)).toBe(1);
    expect(await page.evaluate(() => window.__rpcCalls.length)).toBe(0);
});
