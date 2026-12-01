const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Stage 2 batch 2 (assistant): the controls the assistant renders reach the same functions through the
// dispatcher, and the HTML allowlist accepts exactly those and still refuses inline handlers.
test('assistant controls dispatch the right action and the sanitizer keeps refusing handlers', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.buildAssistantMutationPreview === 'function' && typeof window.assistantVoiceNoteHtml === 'function');
    const out = await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.residents = [{ id: 'r1', name: 'عمر سالم', apartmentNumber: '3', floor: 1, monthlyAmount: 150, phone: '01010000001', billingStartMonth: '2024-01-01', createdAt: '2024-01-01T00:00:00.000Z' }];
        state.floorCount = 5; state.apartmentsPerFloor = 4; state.defaultSubscription = 100;
        state.income = []; state.adjustments = [];
        state.expenses = [{ id: 'e1', month: 'نوفمبر 2026', title: 'كهرباء', category: 'كهرباء', amount: 60, date: '2026-11-02T10:00:00.000Z' }];
        const calls = [];
        const names = ['openAssistantResidentEntry', 'cancelAssistantResidentEntry', 'confirmAssistantMutationDelete', 'openAssistantMutationEdit', 'cancelAssistantMutation', 'assistantShareArrearsWhatsApp', 'assistantVoicePlayNote', 'assistantVoiceSpeakLast'];
        const real = {};
        for (const name of names) { real[name] = window[name]; }
        const host = document.createElement('div');
        document.body.appendChild(host);
        const res = { bad: [], seen: {}, built: [] };
        const stub = () => { for (const name of names) window[name] = (...args) => { calls.push({ name, args }); }; };
        const clickAll = html => {
            host.innerHTML = html;
            stub();
            for (const el of host.querySelectorAll('[data-action]')) {
                const action = el.getAttribute('data-action');
                const before = calls.length;
                el.click();
                const got = calls.slice(before);
                if (got.length !== 1 || got[0].name !== action) { res.bad.push({ action, got: got.map(c => c.name) }); continue; }
                res.seen[action] = got[0].args;
            }
            res.built.push(host.querySelectorAll('[onclick]').length);
        };
        const entry = parseAssistantResidentEntryCommand('أضف شقة جديدة باسم عمر سالم، شقة 8، الدور 2، اشتراك 120 جنيه، مؤجرة، اسم المستأجر يوسف', new Date());
        clickAll(buildAssistantResidentEntryPreview(entry).html);
        assistantResidentEntryDraft = null;
        const del = parseAssistantMutationCommand('احذف مصروف نوفمبر 2026 بمبلغ 60 جنيه', new Date());
        clickAll(buildAssistantMutationPreview(del).html);
        assistantMutationDraft = null;
        const edit = parseAssistantMutationCommand('عدل مصروف نوفمبر 2026 بمبلغ 60 جنيه الى 70 جنيه', new Date());
        if (edit && !edit.error) clickAll(buildAssistantMutationPreview(edit).html);
        clickAll(assistantVoiceNoteHtml('نص تجريبي', 3000, 'blob:x'));
        res.safeOnclick = isSafeAssistantHtml('<span onclick="assistantVoiceSpeakLast()">x</span>');
        res.safeOther = isSafeAssistantHtml('<span data-on="click" data-action="deleteIncome">x</span>');
        res.edit = Boolean(edit && !edit.error);
        return res;
    });
    expect(out.bad).toEqual([]);
    for (const action of ['openAssistantResidentEntry', 'cancelAssistantResidentEntry', 'confirmAssistantMutationDelete', 'cancelAssistantMutation', 'assistantVoicePlayNote']) {
        expect(out.seen[action], action + ' must be rendered and clickable').toBeDefined();
    }
    expect(out.seen.assistantVoicePlayNote).toEqual([expect.stringMatching(/^note-\d+$/)]);
    expect(out.built.every(n => n === 0)).toBe(true);
    expect(out.safeOnclick).toBe(false);
    expect(out.safeOther).toBe(false);
});
