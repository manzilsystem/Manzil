const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const backupUi = fs.readFileSync(path.join(__dirname, '..', 'js/backup.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('cached backup console data never enables backup or restore actions', () => {
    assert.match(backupUi, /const restoreAllowed = !cached && data\.canRestore !== false/);
    assert.match(backupUi, /restoreButton\.disabled = !restoreAllowed \|\| !backups\.length \|\| restorePending \|\| backupPending/);
    assert.match(backupUi, /createButton\.disabled = cached \|\| backupPending \|\| restorePending/);
});

test('backup console explains stale local data instead of silently showing it', () => {
    assert.match(html, /id="backupStaleNotice"/);
    assert.match(backupUi, /staleNotice\.classList\.toggle\('hidden', !cached\)/);
    assert.match(html, /لا يمكن إنشاء نسخة أو استعادة حتى يتم التحقق من الحالة من الخادم/);
});

test('selected backup details expose the checksum and restore history', () => {
    assert.match(html, /id="backupDetailSha"/);
    assert.match(html, /id="backupDetailRestored"/);
    assert.match(backupUi, /formatBackupSha\(backup\.sha256\)/);
    assert.match(backupUi, /item\.backup_tag === backup\.tag && item\.status === 'succeeded'/);
});

test('JSON export carries versioned metadata and import still accepts older plain files', () => {
    assert.match(backupUi, /format: 'manzil-state-json'/);
    assert.match(backupUi, /exportedAt: exportedAt\.toISOString\(\)/);
    assert.match(backupUi, /counts: \{/);
    assert.match(backupUi, /raw\.format === 'manzil-state-json' \? raw\.data : raw/);
    assert.match(html, /لا يستبدل قاعدة البيانات الكاملة/);
});

test('backup actions remain disabled until a fresh server response is received', () => {
    assert.match(backupUi, /if \(restoreButton\) restoreButton\.disabled = true/);
    assert.match(backupUi, /if \(createButton\) createButton\.disabled = true/);
    assert.match(backupUi, /renderBackupConsole\(data, false\)/);
});

test('backup console exposes manual refresh and reports stale-cache/network failures', () => {
    assert.match(html, /data-on="click" data-action="loadBackupConsole"/);
    assert.match(html, /id="backupRefreshNotice"/);
    // الرسالة بقت من مكوّن الخطأ المشترك: سطر واحد هادي + «حاول تاني» + تفاصيل مطوية،
    // ومفيش كلمة «فشل» ولا تكرار لنفس الرسالة في مكانين.
    assert.match(backupUi, /showBackupErrorState\(error, hasCache\)/);
    assert.match(backupUi, /ds\.errorState\(\{/);
    assert.match(backupUi, /details: technical/);
    assert.match(backupUi, /المعروض سجل محفوظ على جهازك وممكن ما يعكسش الحالة الحالية/);
    assert.doesNotMatch(backupUi, /فشل الاتصال بالخادم/);
    assert.doesNotMatch(backupUi, /تعذر تحميل النسخ/);
});

test('backup console prevents overlapping list requests and retries failed refreshes', () => {
    assert.match(backupUi, /if \(backupConsoleLoadPromise\) return backupConsoleLoadPromise/);
    assert.match(backupUi, /scheduleBackupConsoleRefresh\(true\)/);
});


test('restore session refresh is required after successful database replacement', () => {
    assert.match(backupUi, /lockCurrentSession/);
    assert.match(backupUi, /اكتملت استعادة قاعدة البيانات/);
});


test('restore request tracking survives cached renders until a fresh terminal result arrives', () => {
    assert.match(backupUi, /if \(pendingRestore\?\.id\) activeRestoreRequestId = pendingRestore\.id/);
    assert.match(backupUi, /else if \(!cached\) activeRestoreRequestId = null/);
    assert.match(backupUi, /const trackedRestoreRequestId = activeRestoreRequestId/);
    assert.match(backupUi, /find\(item => item\.id === trackedRestoreRequestId\)/);
});


test('uncertain restore outcome after worker interruption forces a fresh authenticated session', () => {
    assert.match(backupUi, /const uncertainRestore = trackedRestore\?\.status === 'failed'/);
    assert.match(backupUi, /RESTORE_OUTCOME_UNCERTAIN/);
    assert.match(backupUi, /تعذر تأكيد نتيجة الاستعادة بعد انقطاع المهمة/);
    assert.match(backupUi, /if \(\(completedRestore \|\| uncertainRestore\) && typeof lockCurrentSession === 'function'\)/);
});


test('backup schedule copy matches the four workflow runs in Cairo time', () => {
    // الـworkflow فيه ٤ crons: 23 2/8/14/20 UTC. الساعات دي ثابتة على UTC، ومصر عندها توقيت صيفي،
    // فالساعات المحلية بتتزح ساعة نص السنة — علشان كده النص بيقول «على مدار الساعة» من غير ساعات محددة.
    assert.match(html, /النسخ بتتعمل ٤ مرات في اليوم على مدار الساعة/);
    assert.doesNotMatch(html, /[٠-٩]{1,2}:[٠-٩]{2} (ص|م)/, 'الشاشة مبقتش تعرض ساعات جدولة ثابتة');
    assert.doesNotMatch(html, /٠٢:٢٣ UTC/);
    assert.doesNotMatch(html, /نسخة يومية 04:23 صباحًا بتوقيت مصر/);
});

test('backup modal separates protection, creation, restore and JSON actions into ordered cards', () => {
    const modal = html.slice(html.indexOf('id="backupModal"'), html.indexOf('id="restoreConfirmModal"'));
    const titles = ['حماية البيانات', 'إنشاء نسخة احتياطية', 'استعادة قاعدة البيانات', 'نسخة التطبيق المحلية (JSON)'];
    const positions = titles.map(title => modal.indexOf(title));
    positions.forEach((position, index) => assert.ok(position > -1, `missing backup card: ${titles[index]}`));
    assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'backup cards must appear in order');
    // Each action owns its own status region inside its card; creation must not
    // share the destructive restore card's status.
    const [protectionStart, createStart, restoreStart] = positions;
    const between = (id, from, to) => {
        const at = modal.indexOf(`id="${id}"`);
        return at > from && at < to;
    };
    assert.equal((modal.match(/<section/g) || []).length, 4, 'the backup modal must expose exactly four cards');
    assert.ok(between('backupCreateButton', createStart, restoreStart) && between('backupCreateStatus', createStart, restoreStart),
        'manual creation button and status live in their own card');
    assert.ok(modal.indexOf('id="backupRestoreButton"') > restoreStart && modal.indexOf('id="backupRestoreStatus"') > restoreStart,
        'restore button and status live in the restore card');
    assert.ok(protectionStart < createStart, 'the protection card comes first');
});
