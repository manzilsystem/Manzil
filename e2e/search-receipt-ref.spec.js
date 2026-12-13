const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// البحث العام كان بيلاقي الشقة والاسم والمبلغ، لكن مش رقم الإيصال اللي المالك شافه
// في رسالته. مدير ماسك إيصال برقمه مكانش يعرف يوصل للحركة.
const RECEIPT_REF = 'ABCDEF123456';

const seed = (receiptRef) => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    state.buildingName = 'برج الهدي'; state.managerName = 'محمد عادل';
    state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }];
    state.income = [
        { id: 'aaaaaaaa-1111-4111-8111-111111111111', residentId: 'r1', month: 'نوفمبر 2026', amount: 150, paymentMethod: 'cash', cashAccountCode: 'main', notes: '' },
        { id: 'bbbbbbbb-2222-4222-8222-222222222222', residentId: 'r1', month: 'ديسمبر 2026', amount: 150, paymentMethod: 'instapay', cashAccountCode: 'main', notes: 'دفعة موزعة ' + receiptRef + ' (1/1)' }
    ];
    state.expenses = [];
    state.adjustments = [];
    // رقم الإيصال المطبوع بييجي من جدول receipts؛ بنحطه هنا بنفس القناة اللي الشاشة بتقرا منها.
    if (typeof receiptNumberMap !== 'undefined') receiptNumberMap.set(receiptRef, 7);
    renderAll();
};

async function search(page, query) {
    return page.evaluate(async (q) => {
        DS.search.open();
        await new Promise(r => setTimeout(r, 150));
        const input = document.getElementById('dsSearchInput');
        input.value = q;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 300));
        return [...document.querySelectorAll('#dsSearchResults button, #dsSearchResults [role=option]')]
            .map(el => el.textContent.trim().replace(/\s+/g, ' '));
    }, query);
}

test('searching the receipt number finds that movement and opens its receipt', async ({ page }) => {
    test.setTimeout(90_000);
    await loadShell(page);
    await page.evaluate(seed, RECEIPT_REF);

    // الرقم المطبوع على الإيصال: «0007» — ده اللي المالك ماسكه في إيده.
    const byNumber = await search(page, '0007');
    expect(byNumber.some(text => text.includes('إيصال 0007')), JSON.stringify(byNumber)).toBe(true);

    // مرجع الدفعة الموزعة (اللي في ملاحظات الحركة) بيلاقي نفس الحركة.
    const items = await search(page, RECEIPT_REF);
    const receiptItems = items.filter(text => text.includes('إيصال'));
    expect(receiptItems.length, JSON.stringify(items)).toBe(1);
    expect(receiptItems[0]).toMatch(/ديسمبر/);

    const lower = await search(page, RECEIPT_REF.toLowerCase());
    expect(lower.filter(text => text.includes('إيصال')).length, JSON.stringify(lower)).toBe(1);

    const opened = await page.evaluate(async (ref) => {
        const item = [...document.querySelectorAll('#dsSearchResults button, #dsSearchResults [role=option]')]
            .find(el => el.textContent.includes('إيصال'));
        if (!item) return 'no item';
        item.click();
        await new Promise(r => setTimeout(r, 700));
        const modal = document.getElementById('incomeReceiptModal');
        const subtitle = document.getElementById('incomeReceiptSubtitle');
        return {
            modalClass: modal ? modal.className : 'missing',
            modalText: modal ? modal.innerText.slice(0, 300).replace(/\s+/g, ' ') : '',
            subtitle: subtitle ? subtitle.textContent : '',
            toast: (document.querySelector('.toast, [data-toast]') || {}).textContent || ''
        };
    }, RECEIPT_REF);
    console.log('OPENED ' + JSON.stringify(opened));
    expect(opened.modalClass, 'clicking the result must open the receipt panel').not.toContain('hidden');
    expect(opened.modalText, 'the opened receipt must print the same receipt number').toContain('رقم الإيصال: 0007');
});
