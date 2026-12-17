const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// سطور الداشبورد المدمجة (المسدد … · التحصيل … · إجمالي كل المصروفات …): القاعدة اللي بتهم المستخدم
// إن الوحدة «ج.م» تفضل ملزوقة برقمها، وإن الفاصل «·» ما يبدأش سطر. البديل القديم كان بيدوّر على `&nbsp;`
// في الماركب؛ هنا بنحسب السطر المرسوم لكل حرف بـRange ونشوف مين على سطر مين.

const LABELS = ['duesSummaryLabel', 'expensePeriodLabel'];
const SEPARATOR_LABELS = ['duesSummaryLabel', 'expensePeriodLabel', 'dashApartmentsSub'];

async function seed(page, width) {
    await loadShell(page);
    await page.setViewportSize({ width, height: 844 });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدى';
        state.managerName = 'مدير';
        state.startingBalance = 1000;
        state.residents = [1, 2, 3].map(i => ({
            id: 'r' + i, name: 'ساكن ' + i, apartmentNumber: String(i), monthlyAmount: 150,
            phone: '0100000000' + i, createdAt: '2024-01-01T00:00:00.000Z',
            subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }]
        }));
        state.income = [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 150, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2024-01-05T00:00:00.000Z' }];
        state.expenses = [{ id: 'e1', title: 'كهرباء', amount: 200, category: 'مرافق', month: 'يناير 2024', cashAccountCode: 'main', date: '2024-01-06T00:00:00.000Z' }];
        renderAll();
        window.switchTab('dashboard');
    });
    await page.waitForTimeout(250);
}

/** لكل حرف: على أي سطر اترسم (top مقرّب). */
function charLines(page, id) {
    return page.evaluate((elementId) => {
        const el = document.getElementById(elementId);
        if (!el) return null;
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const chars = [];
        let node;
        while ((node = walker.nextNode())) {
            const text = node.textContent;
            for (let i = 0; i < text.length; i += 1) {
                const range = document.createRange();
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                const rect = range.getClientRects()[0];
                chars.push({ ch: text[i], line: rect ? Math.round(rect.top) : null });
            }
        }
        return { chars, text: el.textContent.replace(/\u00a0/g, ' ').trim() };
    }, id);
}

function lineStarts(chars) {
    const starts = [];
    let previous = null;
    for (const item of chars) {
        if (item.line !== null && item.line !== previous) starts.push(item.ch);
        if (item.line !== null) previous = item.line;
    }
    return starts;
}

for (const width of [390, 360]) {
    test(`every amount keeps its unit on the same line at ${width}px`, async ({ page }) => {
        await seed(page, width);
        for (const id of LABELS) {
            const data = await charLines(page, id);
            expect(data, `${id} must render`).not.toBeNull();
            const { chars } = data;
            let checked = 0;
            for (let i = 0; i < chars.length; i += 1) {
                const next = chars[i + 1];
                const nextNext = chars[i + 2];
                if (chars[i].ch === 'ج' && next && next.ch === '.' && nextNext && nextNext.ch === 'م') {
                    const unitLine = nextNext.line;
                    let j = i - 1;
                    while (j >= 0 && /[\s\u00a0]/.test(chars[j].ch)) j -= 1;
                    expect(chars[j] && chars[j].line, `${id}: the amount and «ج.م» split across lines`).toBe(unitLine);
                    checked += 1;
                }
            }
            expect(checked, `${id} should carry at least one amount with ج.م`).toBeGreaterThan(0);
        }
    });
}

for (const width of [390, 320]) {
test(`the separator stays glued to the part that follows it at ${width}px`, async ({ page }) => {
    await seed(page, width);
    for (const id of SEPARATOR_LABELS) {
        const data = await charLines(page, id);
        const { chars } = data;
        for (let i = 0; i < chars.length; i += 1) {
            if (chars[i].ch !== '·') continue;
            let j = i + 1;
            while (j < chars.length && /[\s\u00a0]/.test(chars[j].ch)) j += 1;
            expect(chars[j] && chars[j].line, `${id}: «·» broke away from the part after it`).toBe(chars[i].line);
        }
        for (const first of lineStarts(chars)) {
            expect(first, `${id}: a line starts with "${first}"`).not.toBe('·');
        }
    }
});
}

test('every flat count keeps its noun on the same line', async ({ page }) => {
    await seed(page, 320);
    const data = await charLines(page, 'dashApartmentsSub');
    expect(data, 'the apartments line must render').not.toBeNull();
    const { chars } = data;
    let glued = 0;
    for (let i = 0; i < chars.length; i += 1) {
        if (!/[٠-٩0-9]/.test(chars[i].ch)) continue;
        let j = i + 1;
        while (j < chars.length && /[٠-٩0-9\s\u00a0]/.test(chars[j].ch)) j += 1;
        if (j >= chars.length) break;
        expect(chars[j].line, `a count broke away from "${chars[j].ch}"`).toBe(chars[i].line);
        glued += 1;
    }
    expect(glued).toBeGreaterThan(1);
});

test('the joined dashboard lines never take more than three lines on a phone', async ({ page }) => {
    await seed(page, 360);
    for (const id of LABELS) {
        const data = await charLines(page, id);
        const lines = new Set(data.chars.map(item => item.line).filter(line => line !== null));
        expect(lines.size, `${id} took ${lines.size} lines`).toBeLessThanOrEqual(3);
    }
});
