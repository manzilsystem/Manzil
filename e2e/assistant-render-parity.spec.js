const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Stage 2 batch 2e, rendering parity: converting the assistant controls to the dispatcher and tightening the
// stored-HTML allowlist must not cost the assistant any of its formatting. Every sample below is real
// assistant output; the stored-history round trip must keep the same elements, text and attributes.
const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal')?.classList.add('hidden');
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.managerPhone = '0102767039';
    state.floorCount = 5;
    state.apartmentsPerFloor = 4;
    state.defaultSubscription = 300;
    state.residents = [
        { id: 'r1', name: 'عمر سالم', apartmentNumber: '3', floor: 1, monthlyAmount: 300, phone: '01010000001', billingStartMonth: '2024-01-01', createdAt: '2024-01-01T00:00:00.000Z' },
        { id: 'r2', name: 'يوسف عبد الله', apartmentNumber: '7', floor: 2, monthlyAmount: 350, phone: '01010000002', billingStartMonth: '2024-03-01', createdAt: '2024-03-01T00:00:00.000Z' }
    ];
    state.income = [
        { id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 300, date: '2026-11-03T10:00:00.000Z', purposeCode: 'subscription', paymentMethod: 'cash' }
    ];
    state.expenses = [
        { id: 'e1', month: 'نوفمبر 2026', title: 'كهرباء', category: 'كهرباء', amount: 120, date: '2026-11-02T10:00:00.000Z' },
        { id: 'e2', month: 'نوفمبر 2026', title: 'نظافة', category: 'نظافة', amount: 80, date: '2026-11-04T10:00:00.000Z' }
    ];
    state.adjustments = [];
    state.cashAccountBalances = { main: 2400, development: 600, emergency: 900 };
};

// One structural fingerprint per sample: every element with the attributes and text that carry meaning.
const SIGNATURE = () => {
    window.__paritySig = (html) => {
        const template = document.createElement('template');
        template.innerHTML = html;
        return [...template.content.querySelectorAll('*')].map(element => [
            element.localName,
            element.getAttribute('class') || '',
            element.getAttribute('href') || '',
            element.getAttribute('src') || '',
            element.getAttribute('data-action') || '',
            element.getAttribute('data-args') || '',
            (element.textContent || '').trim()
        ].join('|'));
    };
    window.__parityFormatting = (html) => {
        const template = document.createElement('template');
        template.innerHTML = html;
        const count = selector => template.content.querySelectorAll(selector).length;
        return {
            headings: count('h4'),
            bold: count('strong, b'),
            italic: count('em, i'),
            lists: count('ul, ol'),
            items: count('li'),
            tables: count('table'),
            rows: count('tr'),
            cells: count('th, td'),
            links: count('a[href]'),
            breaks: count('br'),
            sections: count('section'),
            images: count('img'),
            paragraphs: count('p')
        };
    };
};

test('assistant formatting survives the stored-history round trip', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.assistantStorableHtml === 'function' && typeof window.answerAssistantQuery === 'function');
    const out = await page.evaluate(([seedSource, signatureSource]) => {
        eval('(' + seedSource + ')')();
        eval('(' + signatureSource + ')')();
        const now = new Date(2026, 10, 10, 12, 0, 0);
        const samples = [];
        const add = (label, html) => samples.push({ label, html });
        add('greeting', buildAssistantGreetingHtml());
        add('arrears', assistantAnswerHtml(answerAssistantQuery('المتأخرات', now)));
        add('expenses', assistantAnswerHtml(answerAssistantQuery('مصروفات نوفمبر', now)));
        add('compound', assistantAnswerHtml(answerAssistantQuery('المتأخرات والمصروفات', now)));
        add('voice-note', assistantVoiceNoteHtml('الكهرباء 120 جنيه والنظافة 80 جنيه.', 7400, 'blob:demo'));
        const mutation = parseAssistantMutationCommand('احذف مصروف نوفمبر 2026 بمبلغ 80 جنيه', now);
        if (mutation && !mutation.error) add('mutation-preview', buildAssistantMutationPreview(mutation).html);
        const entry = parseAssistantResidentEntryCommand('أضف شقة باسم عمر سالم، شقة 8، الدور 2، اشتراك 120 جنيه', now);
        if (entry && !entry.error) add('resident-entry-preview', buildAssistantResidentEntryPreview(entry).html);
        // The allowlist also carries formatting the manager answers do not emit today (tables, ordered lists,
        // headings with content, tel links). Keep them rendering so a later answer can use them.
        add('allowlisted-formatting', '<section class="assistant-compound-section"><h4>نوفمبر 2026</h4>'
            + '<p><strong>عريض</strong> و<em>مائل</em> و<b>عريض تاني</b> و<i>مائل تاني</i></p>'
            + '<ul><li>بند أول</li><li>بند تاني</li></ul><ol><li>أول</li><li>تاني</li></ol>'
            + '<table><thead><tr><th>الشهر</th><th>المبلغ</th></tr></thead><tbody><tr><td>نوفمبر</td><td>300</td></tr></tbody></table>'
            + '<p><a href="tel:0102767039" class="assistant-link">0102767039</a></p>'
            + '<p>سطر أول<br>سطر تاني</p>'
            + '<img class="assistant-hero" src="./icons/assistant-abbah.webp" alt="" width="74" height="74"></section>');
        const BUTTON = /<\s*button\b[^>]*>[\s\S]*?<\s*\/\s*button\s*>/gi;
        const EXPIRY_NOTE = /<p class="assistant-note">صلاحية أزرار المراجعة انتهت[^<]*<\/p>/g;
        const results = samples.map(sample => {
            const stored = assistantStorableHtml(sample.html, 'bot');
            // Buttons never enter stored history: their handlers point at in-memory drafts or blob URLs, so the
            // readable part is kept and the control is dropped. Review buttons leave a note behind. Everything
            // else must be identical, so the comparison removes exactly those two documented parts.
            const compareFrom = sample.html.replace(BUTTON, '');
            const compareTo = stored.replace(EXPIRY_NOTE, '');
            const formattingBefore = window.__parityFormatting(compareFrom);
            const formattingAfter = window.__parityFormatting(compareTo);
            return {
                label: sample.label,
                sameSignature: JSON.stringify(window.__paritySig(compareFrom)) === JSON.stringify(window.__paritySig(compareTo)),
                formattingBefore,
                formattingAfter,
                lost: Object.keys(formattingBefore).filter(key => formattingAfter[key] !== formattingBefore[key]),
                hadReviewButtons: /assistant-action-(?:confirm|cancel)/.test(sample.html),
                expiryNote: /صلاحية أزرار المراجعة انتهت/.test(stored),
                storedButtons: (stored.match(/<button/gi) || []).length,
                hadText: (sample.html.replace(BUTTON, '').match(/[\u0600-\u06FF]+/g) || []).length,
                storedText: (compareTo.match(/[\u0600-\u06FF]+/g) || []).length
            };
        });
        const corpus = results.reduce((totals, item) => {
            for (const [key, value] of Object.entries(item.formattingAfter)) totals[key] = (totals[key] || 0) + value;
            return totals;
        }, {});
        return { results, corpus };
    }, [SEED.toString(), SIGNATURE.toString()]);
    for (const result of out.results) {
        expect(result.lost, result.label + ' lost formatting through the stored-history round trip').toEqual([]);
        expect(result.sameSignature, result.label + ' changed structure through the stored-history round trip').toBe(true);
        if (result.hadReviewButtons) expect(result.expiryNote, result.label + ' dropped its review buttons without saying so').toBe(true);
        expect(result.storedButtons, result.label + ' must not keep a live control in stored history').toBe(0);
        expect(result.storedText, result.label + ' kept its readable text').toBe(result.hadText);
    }
    // The corpus really does exercise each formatting feature, so a green run means something.
    for (const key of ['headings', 'bold', 'italic', 'lists', 'items', 'tables', 'rows', 'cells', 'links', 'breaks', 'sections', 'images']) {
        expect(out.corpus[key], 'the corpus must contain ' + key).toBeGreaterThan(0);
    }
    expect(out.corpus.headings).toBeGreaterThan(1);
    expect(out.corpus.bold).toBeGreaterThan(3);
    expect(out.corpus.tables).toBe(1);
    expect(out.corpus.items).toBeGreaterThan(3);
});

test('an over-tightened allowlist makes the parity assertions fail', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.assistantStorableHtml === 'function');
    const out = await page.evaluate(() => {
        const html = '<section><h4>نوفمبر 2026</h4><p><strong>عريض</strong> و<em>مائل</em></p>'
            + '<ul><li>بند</li></ul><table><tbody><tr><td>قيمة</td></tr></tbody></table>'
            + '<p><a href="tel:0102767039">اتصال</a></p><p>سطر<br>تاني</p>'
            + '<img src="./icons/assistant-abbah.webp" alt=""></section>';
        const fingerprint = (value) => {
            const template = document.createElement('template');
            template.innerHTML = value;
            return [...template.content.querySelectorAll('*')].map(element => element.localName + '|' + (element.textContent || '').trim()).join(',');
        };
        const baseline = fingerprint(assistantStorableHtml(html, 'bot'));
        const control = {};
        for (const tag of ['h4', 'strong', 'em', 'ul', 'li', 'table', 'tbody', 'tr', 'td', 'a', 'br', 'p', 'section', 'img']) {
            const had = ASSISTANT_ALLOWED_HTML_TAGS.has(tag);
            ASSISTANT_ALLOWED_HTML_TAGS.delete(tag);
            const tightened = fingerprint(assistantStorableHtml(html, 'bot'));
            ASSISTANT_ALLOWED_HTML_TAGS.add(tag);
            control[tag] = { had, detected: tightened !== baseline, restored: fingerprint(assistantStorableHtml(html, 'bot')) === baseline };
        }
        // The dispatcher attributes are exact, so a near-miss action name is refused rather than accepted loosely.
        const nearMiss = isSafeAssistantHtml('<div data-on="click" data-action="assistantVoicePlayNoteX">x</div>');
        const wrongArgs = isSafeAssistantHtml('<div data-on="click" data-action="assistantVoicePlayNote" data-args=\'["note-1","note-2"]\'>x</div>');
        return { control, nearMiss, wrongArgs };
    });
    for (const [tag, result] of Object.entries(out.control)) {
        expect(result.had, tag + ' must be on the allowlist before the control runs').toBe(true);
        expect(result.detected, 'removing ' + tag + ' from the allowlist must be caught by the parity fingerprint').toBe(true);
        expect(result.restored, 'restoring ' + tag + ' must restore the baseline').toBe(true);
    }
    expect(out.nearMiss).toBe(false);
    expect(out.wrongArgs).toBe(false);
});

test('the note buttons and voice controls render in the panel and click through the dispatcher', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.appendAssistantMessage === 'function');
    await page.evaluate((seedSource) => {
        eval('(' + seedSource + ')')();
        assistantRemoteHydrated = true;
        const now = new Date(2026, 10, 10, 12, 0, 0);
        const log = document.getElementById('assistantLog');
        log.replaceChildren();
        openModal('assistantModal');
        window.__calls = [];
        for (const name of ['assistantVoicePlayNote', 'assistantVoiceSpeakLast', 'assistantShareArrearsWhatsApp', 'confirmAssistantMutationDelete', 'cancelAssistantMutation']) {
            window[name] = (...args) => window.__calls.push({ name, args });
        }
        // Build the review preview first: a second preview in the same session is refused while a draft is open.
        const mutation = parseAssistantMutationCommand('احذف مصروف نوفمبر 2026 بمبلغ 80 جنيه', now);
        window.__reviewHtml = buildAssistantMutationPreview(mutation).html;
        appendAssistantMessage('bot', assistantAnswerHtml(answerAssistantQuery('المتأخرات', now)));
        appendAssistantMessage('bot', assistantVoiceNoteHtml('نص تجريبي', 3000, 'blob:x'));
        appendAssistantMessage('bot', window.__reviewHtml);
    }, SEED.toString());

    // Every control is a real button in the panel, reachable by a real click.
    const playButton = page.locator('#assistantLog [data-action="assistantVoicePlayNote"]').first();
    await expect(playButton).toBeVisible();
    await expect(playButton).toHaveAttribute('data-args', /^\["note-\d+"\]$/);
    await playButton.click();
    await expect(page.locator('#assistantLog [data-action="assistantShareArrearsWhatsApp"]').first()).toBeVisible();
    await page.locator('#assistantLog [data-action="assistantShareArrearsWhatsApp"]').first().click();
    await expect(page.locator('#assistantLog [data-action="confirmAssistantMutationDelete"]').first()).toBeVisible();
    await page.locator('#assistantLog [data-action="confirmAssistantMutationDelete"]').first().click();
    await expect(page.locator('#assistantLog [data-action="cancelAssistantMutation"]').first()).toBeVisible();
    await page.locator('#assistantLog [data-action="cancelAssistantMutation"]').first().click();
    const calls = await page.evaluate(() => window.__calls.map(call => call.name));
    expect(calls).toEqual(['assistantVoicePlayNote', 'assistantShareArrearsWhatsApp', 'confirmAssistantMutationDelete', 'cancelAssistantMutation']);
    const noteArgs = await page.evaluate(() => window.__calls[0].args);
    expect(noteArgs).toEqual([expect.stringMatching(/^note-\d+$/)]);
    // No inline handler was needed to get there.
    expect(await page.evaluate(() => document.querySelectorAll('#assistantLog [onclick]').length)).toBe(0);

    // Stored history keeps the voice control and replaces the review buttons with an explanation, not silence.
    // Saved history is text and formatting only: controls live on the page, never in the record.
    const stored = await page.evaluate(() => {
        const voice = assistantStorableHtml(assistantVoiceNoteHtml('نص تجريبي', 3000, 'blob:y'), 'bot');
        const review = assistantStorableHtml(window.__reviewHtml, 'bot');
        const host = document.createElement('div');
        host.innerHTML = voice + review;
        return {
            buttons: host.querySelectorAll('button').length,
            expiryText: host.textContent.includes('صلاحية أزرار المراجعة انتهت'),
            transcript: host.textContent.includes('نص تجريبي'),
            onclick: host.querySelectorAll('[onclick]').length
        };
    });
    expect(stored.buttons).toBe(0);
    expect(stored.transcript).toBe(true);
    expect(stored.expiryText).toBe(true);
    expect(stored.onclick).toBe(0);
});
