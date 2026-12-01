const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// A voice note's audio is a blob URL that dies with the page, so stored history keeps only the transcript.
// The control is rebuilt from the message record, outside the sanitized HTML, and reads the transcript aloud.
// The label says so, and a restored note never borrows another note's audio or transcript.
const SPEECH_STUB = () => {
    window.__spoken = [];
    // speechSynthesis is a read-only accessor on Window, so a plain assignment is ignored.
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
        getVoices: () => [],
        cancel() {},
        speak(utterance) {
            window.__spoken.push(String(utterance && utterance.text || ''));
            if (typeof utterance.onend === 'function') setTimeout(() => utterance.onend(), 0);
        }
    } });
    window.SpeechSynthesisUtterance = class {
        constructor(text) { this.text = String(text); }
    };
};

test('a restored voice note reads its own transcript and says that is what it does', async ({ page }) => {
    await page.addInitScript(SPEECH_STUB);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.restoreAssistantChat === 'function' && typeof window.assistantVoiceNoteHtml === 'function');
    // What history holds for a voice note: the note markup without its control, plus the record beside it.
    const seeded = await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal')?.classList.add('hidden');
        assistantRemoteHydrated = true;
        // The live note in this session owns note-1; the stored markup also says note-1 and must not take it.
        assistantVoiceNoteHtml('النص بتاع الرسالة الحالية', 3000, 'blob:live');
        const storedHtml = assistantStorableHtml(assistantVoiceNoteHtml('النص بتاع الرسالة الحالية', 3000, 'blob:live'), 'user');
        const chat = [
            { role: 'user', html: storedHtml, voice: { transcript: 'النص بتاع الرسالة الحالية', durationMs: 3000 } },
            { role: 'user', html: formatAssistantUserText('رسالة مكتوبة عادية') }
        ];
        sessionStorage.setItem(assistantStorageKeys().chat, JSON.stringify(chat));
        openAssistantModal();
        return { storedHtml };
    });
    expect(seeded.storedHtml).not.toContain('<button');

    await expect(page.locator('#assistantLog .assistant-msg').first()).toBeVisible();
    const stored = await page.evaluate(() => {
        const notes = [...document.querySelectorAll('#assistantLog .assistant-voice-note')];
        return {
            notes: notes.length,
            ids: notes.map(note => note.getAttribute('data-voice-note')),
            buttons: document.querySelectorAll('#assistantLog .assistant-voice-play').length,
            labels: [...document.querySelectorAll('#assistantLog .assistant-voice-restored-label')].map(node => node.textContent.trim()),
            titles: [...document.querySelectorAll('#assistantLog .assistant-voice-play')].map(node => node.getAttribute('title') || ''),
            aria: [...document.querySelectorAll('#assistantLog .assistant-voice-play')].map(node => node.getAttribute('aria-label') || ''),
            transcripts: [...document.querySelectorAll('#assistantLog .assistant-voice-transcript')].map(node => node.textContent.trim()),
            plainHasControl: [...document.querySelectorAll('#assistantLog .assistant-msg')]
                .filter(message => message.textContent.includes('رسالة مكتوبة عادية'))
                .some(message => message.querySelector('.assistant-voice-play')),
            onclick: document.querySelectorAll('#assistantLog [onclick]').length
        };
    });
    expect(stored.notes).toBe(1);
    expect(stored.buttons).toBe(1);
    expect(stored.ids[0]).toContain('restored');
    expect(stored.labels).toEqual(['تشغيل النص']);
    expect(stored.titles[0]).toContain('النص');
    expect(stored.aria[0]).toContain('النص');
    expect(stored.transcripts).toEqual(['النص بتاع الرسالة الحالية']);
    expect(stored.plainHasControl).toBe(false);
    expect(stored.onclick).toBe(0);

    // Clicking it speaks its own transcript, not the live note's.
    await page.locator('#assistantLog .assistant-voice-play').first().click();
    await page.waitForFunction(() => window.__spoken.length > 0);
    const spoken = await page.evaluate(() => window.__spoken.slice());
    expect(spoken).toEqual(['النص بتاع الرسالة الحالية']);
});

test('the stored record, not the stored HTML, decides whether a note comes back', async ({ page }) => {
    await page.addInitScript(SPEECH_STUB);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.assistantVoiceRestoreNote === 'function');
    const out = await page.evaluate(() => {
        const host = document.createElement('div');
        host.className = 'assistant-bubble';
        host.innerHTML = '<div class="assistant-voice-note" data-voice-note="note-1"><span class="assistant-voice-wave"></span><span class="assistant-voice-duration" dir="ltr">0:03</span></div><p class="assistant-voice-transcript">نص محفوظ</p>';
        // A stored id that points at a live note in this session must not be reused.
        assistantVoiceNotes.set('note-1', { url: 'blob:other', durationMs: 1000, transcript: 'نص تاني خالص' });
        const restoredId = assistantVoiceRestoreNote(host, { transcript: 'نص محفوظ', durationMs: 4200 });
        const other = assistantVoiceNotes.get('note-1');
        const fresh = assistantVoiceNotes.get(restoredId);
        const noRecord = document.createElement('div');
        noRecord.className = 'assistant-bubble';
        return {
            restoredId,
            keptStoredId: restoredId === 'note-1',
            freshTranscript: fresh && fresh.transcript,
            freshUrl: fresh ? fresh.url : 'missing',
            otherTranscript: other && other.transcript,
            duration: fresh && fresh.durationMs,
            label: host.querySelector('.assistant-voice-restored-label')?.textContent.trim(),
            noRecordControl: assistantVoiceRestoreNote(noRecord, null),
            emptyTranscript: assistantVoiceRestoreNote(noRecord, { transcript: '   ', durationMs: 1000 })
        };
    });
    expect(out.keptStoredId).toBe(false);
    expect(out.freshTranscript).toBe('نص محفوظ');
    expect(out.freshUrl).toBe(null);
    expect(out.otherTranscript).toBe('نص تاني خالص');
    expect(out.duration).toBe(4200);
    expect(out.label).toBe('تشغيل النص');
    expect(out.noRecordControl).toBe(null);
    expect(out.emptyTranscript).toBe(null);
});
