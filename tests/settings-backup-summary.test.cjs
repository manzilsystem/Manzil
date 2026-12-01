const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const settings = fs.readFileSync(path.join(__dirname, '..', 'js/settings.js'), 'utf8');

function runSummary(response) {
    const elements = {
        settingsBackupSummaryText: { textContent: '' },
        settingsBackupSummaryMeta: { textContent: '' },
        settingsBackupHealth: { textContent: '' },
        settingsBackupHealthText: { textContent: '' }
    };
    for (const element of Object.values(elements)) {
        element.attrs = {};
        element.setAttribute = (name, value) => { element.attrs[name] = value; };
        element.removeAttribute = name => { delete element.attrs[name]; };
    }
    const sandbox = {
        document: { getElementById: id => elements[id] || null },
        requireManager: () => true,
        callBackupConsole: async () => {
            if (response?.throwError) throw new Error(response.throwError);
            return response;
        },
        console: { error() {} }
    };
    const api = vm.runInNewContext(settings + '\n({ loadSettingsBackupSummary })', sandbox);
    return api.loadSettingsBackupSummary().then(() => elements);
}

test('settings backup summary reads the latest backup from the server', async () => {
    const elements = await runSummary({
        backups: [{ created_at: new Date(Date.now() - 3600000).toISOString() }],
        restoreRequests: [], backupRequests: [], canDownload: true
    });
    assert.match(elements.settingsBackupSummaryText.textContent, /آخر نسخة ناجحة/);
    assert.match(elements.settingsBackupSummaryMeta.textContent, /1 نسخة متاحة/);
    assert.match(elements.settingsBackupSummaryMeta.textContent, /التنزيل الكامل متاح/);
});

test('settings backup summary prioritizes a pending restore operation', async () => {
    const elements = await runSummary({
        backups: [{ created_at: '2026-11-04T10:00:00Z' }],
        restoreRequests: [{ status: 'running' }], backupRequests: [], canDownload: false
    });
    assert.match(elements.settingsBackupSummaryText.textContent, /استعادة قيد التنفيذ/);
});

test('settings backup summary never presents stale data when the server request fails', async () => {
    const elements = await runSummary({ throwError: 'network unavailable' });
    assert.match(elements.settingsBackupSummaryText.textContent, /تعذر جلب حالة النسخ/);
    assert.match(elements.settingsBackupSummaryMeta.textContent, /لم يتم الاعتماد على بيانات محلية قديمة/);
});

test('settings backup summary warns when the newest backup is older than 30 hours', async () => {
    const elements = await runSummary({
        backups: [{ created_at: new Date(Date.now() - 40 * 3600000).toISOString() }],
        restoreRequests: [], backupRequests: [], canDownload: true
    });
    assert.match(elements.settingsBackupSummaryText.textContent, /تحذير: آخر نسخة ناجحة قبل 40 ساعة/);
    assert.equal(elements.settingsBackupSummaryText.attrs['data-state'], 'stale');
    assert.equal(elements.settingsBackupHealth.attrs['data-state'], 'stale');
    assert.match(elements.settingsBackupHealthText.textContent, /متأخر/);
});

test('settings backup summary warns when there is no backup at all', async () => {
    const elements = await runSummary({ backups: [], restoreRequests: [], backupRequests: [], canDownload: true });
    assert.match(elements.settingsBackupSummaryText.textContent, /تحذير: لا توجد أي نسخة/);
    assert.equal(elements.settingsBackupHealth.attrs['data-state'], 'missing');
});

test('settings backup status is healthy only with a recent backup, never from the schedule alone', async () => {
    const elements = await runSummary({
        backups: [{ created_at: new Date(Date.now() - 2 * 3600000).toISOString() }],
        restoreRequests: [], backupRequests: [], canDownload: true
    });
    assert.equal(elements.settingsBackupHealth.attrs['data-state'], 'ok');
    const failed = await runSummary({ throwError: 'network unavailable' });
    assert.equal(failed.settingsBackupHealth.attrs['data-state'], 'unknown');
    const html = fs.readFileSync(path.join(__dirname, '..', 'src/partials/modals.html'), 'utf8');
    assert.doesNotMatch(html, /الجدولة مفعّلة/);
});

test('each backup state tells the manager what to do, and an unknown state is not called broken', async () => {
    const missing = await runSummary({ backups: [], restoreRequests: [], backupRequests: [], canDownload: true });
    assert.match(missing.settingsBackupSummaryText.textContent, /إنشاء نسخة احتياطية الآن/);
    const stale = await runSummary({ backups: [{ created_at: new Date(Date.now() - 50 * 3600000).toISOString() }], restoreRequests: [], backupRequests: [], canDownload: true });
    assert.match(stale.settingsBackupSummaryText.textContent, /إنشاء نسخة احتياطية الآن/);
    const unknown = await runSummary({ throwError: 'x' });
    assert.match(unknown.settingsBackupSummaryText.textContent, /لا يعني أن النسخ متوقف/);
    assert.match(unknown.settingsBackupSummaryText.textContent, /تحديث/);
});
