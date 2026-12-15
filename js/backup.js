// @ts-check
let backupConsoleRefreshTimer = null;
let backupConsoleLoadPromise = null;
let activeRestoreRequestId = null;
let backupDownloadAllowed = false;
let backupDownloadInProgress = false;
let backupConsoleData = null;
let pendingRestoreTag = null;
function backupCacheKey() { return 'manzil.backup-console.v1.' + (activeBuildingId || 'none'); }

function formatBackupBytes(bytes) {
    const value = Number(bytes) || 0;
    return value >= 1024 * 1024 ? (value / 1024 / 1024).toFixed(2) + ' MB' : Math.ceil(value / 1024) + ' KB';
}

function backupStatusLabel(status) {
    return ({
        queued: 'في انتظار التنفيذ',
        dispatched: 'تم إرسال المهمة',
        running: 'جاري التنفيذ',
        succeeded: 'اكتملت العملية',
        failed: 'فشلت العملية'
    })[status] || status || 'غير معروف';
}

// One tested source of truth for the UTC release tag format `backup-YYYYMMDDTHHMMSSZ`,
// shared by download, restore and filename derivation so the pattern never drifts.
const BACKUP_TAG_PATTERN = /^backup-\d{8}T\d{6}Z$/;

function isValidBackupTag(tag) {
    return typeof tag === 'string' && BACKUP_TAG_PATTERN.test(tag);
}

function backupTimestampFromTag(tag) {
    return isValidBackupTag(tag) ? tag.slice('backup-'.length) : '';
}

async function callBackupConsole(body) {
    const { data, error } = await supabaseClient.functions.invoke('backup-console', { body });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return data;
}

function renderBackupConsole(data, cached = false) {
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('backupRestoreSelect'));
    const last = document.getElementById('backupLastStatus');
    const history = document.getElementById('backupRestoreHistory');
    const backupHistory = document.getElementById('backupRequestHistory');
    const restoreButton = /** @type {HTMLButtonElement} */ (document.getElementById('backupRestoreButton'));
    const createButton = /** @type {HTMLButtonElement} */ (document.getElementById('backupCreateButton'));
    const downloadButton = /** @type {HTMLButtonElement} */ (document.getElementById('backupDownloadButton'));
    if (!select || !last || !history || !restoreButton || !createButton || !downloadButton) return;

    const backups = Array.isArray(data.backups) ? data.backups : [];
    backupConsoleData = data;
    backupDownloadAllowed = !cached && data.canDownload === true;
    const restoreAllowed = !cached && data.canRestore !== false;
    const restoreRequests = Array.isArray(data.restoreRequests) ? data.restoreRequests : (Array.isArray(data.requests) ? data.requests : []);
    const backupRequests = Array.isArray(data.backupRequests) ? data.backupRequests : [];
    const selected = select.value;
    select.innerHTML = '<option value="">اختر نسخة احتياطية</option>' + backups.map(item => {
        const date = new Date(item.created_at).toLocaleString('ar-EG');
        return '<option value="' + esc(item.tag) + '">' + esc(date) + ' — ' + esc(formatBackupBytes(item.size_bytes)) + '</option>';
    }).join('');
    if (backups.some(item => item.tag === selected)) select.value = selected;
    else if (backups.length === 1) select.value = backups[0].tag;

    const restorePending = restoreRequests.some(item => ['queued', 'running'].includes(item.status));
    const backupPending = backupRequests.some(item => ['queued', 'dispatched'].includes(item.status));
    // Cached state is display-only; destructive/financial actions require a fresh server read.
    restoreButton.disabled = !restoreAllowed || !backups.length || restorePending || backupPending;
    createButton.disabled = cached || backupPending || restorePending;
    updateBackupDownloadButton();

    const staleNotice = document.getElementById('backupStaleNotice');
    if (staleNotice) staleNotice.classList.toggle('hidden', !cached);

    last.textContent = backups.length
        ? (cached ? 'نسخة محفوظة محليًا — ' : '') + 'آخر نسخة: ' + new Date(backups[0].created_at).toLocaleString('ar-EG') + ' — ' + formatBackupBytes(backups[0].size_bytes)
        : 'لا توجد نسخ مسجلة بعد.';
    const freshness = typeof backupFreshness === 'function' ? backupFreshness(backups, new Date()) : null;
    const lateWarning = !cached && freshness && freshness.state === 'stale'
        ? 'تحذير: النسخة متأخرة، آخر نسخة ناجحة ' + describeBackupAge(freshness.hours) + '. اضغط «إنشاء نسخة احتياطية الآن». '
        : (!cached && freshness && freshness.state === 'missing' ? 'تحذير: لا توجد أي نسخة ناجحة. اضغط «إنشاء نسخة احتياطية الآن». ' : '');
    if (lateWarning) last.textContent = lateWarning + last.textContent;
    last.classList.toggle('text-rose-400', Boolean(lateWarning));
    last.classList.toggle('text-slate-400', !lateWarning);

    history.innerHTML = restoreRequests.length
        ? '<div class="font-bold text-slate-300 pt-2">سجل الاستعادة</div>' + restoreRequests.map(item =>
            '<div class="app-input border rounded-xl p-3"><div class="flex justify-between gap-2"><span>' + esc(item.backup_tag) + '</span><b>' + esc(backupStatusLabel(item.status)) + '</b></div><p class="text-slate-400 mt-1">' + esc(item.result_message || '') + '</p><p class="text-slate-500 mt-1">' + new Date(item.created_at).toLocaleString('ar-EG') + '</p></div>'
          ).join('')
        : '<p class="text-slate-500 pt-2">لا توجد عمليات استعادة سابقة.</p>';

    if (backupHistory) {
        backupHistory.innerHTML = backupRequests.length
            ? '<div class="font-bold text-slate-300 pt-2">سجل النسخ اليدوي</div>' + backupRequests.map(item =>
                '<div class="app-input border rounded-xl p-3"><div class="flex justify-between gap-2"><b>' + esc(backupStatusLabel(item.status)) + '</b><span class="text-slate-500">' + new Date(item.created_at).toLocaleString('ar-EG') + '</span></div><p class="text-slate-400 mt-1">' + esc(item.result_message || '') + '</p></div>'
              ).join('')
            : '<p class="text-slate-500 pt-2">لا توجد طلبات نسخ يدوي.</p>';
    }

    const pendingRestore = restoreRequests.find(item => ['queued', 'running'].includes(item.status));
    if (pendingRestore?.id) activeRestoreRequestId = pendingRestore.id;
    else if (!cached) activeRestoreRequestId = null;
    const pendingBackup = backupRequests.some(item => ['queued', 'dispatched'].includes(item.status));
    const createStatus = document.getElementById('backupCreateStatus');
    if (createStatus && !cached) {
        const latestBackup = backupRequests[0];
        if (pendingBackup) createStatus.textContent = 'طلب النسخ الاحتياطي قيد التنفيذ.';
        else if (latestBackup?.status === 'succeeded') createStatus.textContent = 'اكتملت النسخة الاحتياطية. ' + (latestBackup.result_message || 'تم حفظ النسخة على الخادم.');
        else if (latestBackup?.status === 'failed') createStatus.textContent = 'فشل إنشاء النسخة. ' + (latestBackup.result_message || 'راجع سجل النسخ ثم أعد المحاولة.');
        else createStatus.textContent = '';
    }
    const status = document.getElementById('backupRestoreStatus');
    if (status && pendingRestore) {
        status.textContent = pendingRestore.status === 'running'
            ? 'جاري استبدال قاعدة البيانات. يمكنك متابعة الحالة هنا.'
            : 'تم تسجيل طلب الاستعادة، وفي انتظار بدء التنفيذ.';
    } else if (status && !cached) {
        const latestRestore = restoreRequests[0];
        if (latestRestore?.status === 'succeeded') {
            status.textContent = 'اكتملت الاستعادة بنجاح. ' + (latestRestore.result_message || 'تم تحديث قاعدة البيانات.');
        } else if (latestRestore?.status === 'failed') {
            status.textContent = 'فشلت الاستعادة. ' + (latestRestore.result_message || 'راجع تفاصيل العملية قبل إعادة المحاولة.');
        } else {
            status.textContent = '';
        }
    }
    scheduleBackupConsoleRefresh(Boolean(pendingRestore || pendingBackup));
}

function scheduleBackupConsoleRefresh(shouldRefresh) {
    if (backupConsoleRefreshTimer) clearTimeout(backupConsoleRefreshTimer);
    if (shouldRefresh) backupConsoleRefreshTimer = setTimeout(() => loadBackupConsole({ silent: true }), 30000);
}

/** رسالة خطأ موحّدة من مكوّن الـDS المشترك: سطر واحد هادي + «حاول تاني» + تفاصيل مطوية. */
function showBackupErrorState(error, hasCache) {
    const host = document.getElementById('backupErrorState');
    const ds = typeof window !== 'undefined' ? window.DS : null;
    if (!host || !ds || typeof ds.errorState !== 'function') return;
    host.classList.remove('hidden');
    const technical = String((error && (error.message || error.error_description || error.hint)) || error || '').trim();
    // زرار «تحديث الحالة» بيعمل نفس حاجة «حاول تاني» — بنخفي واحد منهم عشان ما يبقوش اتنين جنب بعض.
    const refreshButton = document.querySelector('#backupModal [data-action="loadBackupConsole"]');
    if (refreshButton) refreshButton.setAttribute('hidden', '');
    ds.errorState({
        host,
        embedded: true,
        title: 'سجل النسخ مش متاح دلوقتي',
        message: hasCache
            ? 'المعروض سجل محفوظ على جهازك وممكن ما يعكسش الحالة الحالية. جرّب تحديث الحالة لما الاتصال يرجع.'
            : (typeof navigator !== 'undefined' && navigator.onLine === false ? ds.errors.offline : ds.errors.network),
        retryLabel: 'حاول تاني',
        retry: () => { loadBackupConsole(); },
        details: technical
    });
}

/** بيشيل رسالة الخطأ أول ما الخادم يرد بنجاح. */
function clearBackupErrorState() {
    const host = document.getElementById('backupErrorState');
    const refreshButton = document.querySelector('#backupModal [data-action="loadBackupConsole"]');
    if (refreshButton) refreshButton.removeAttribute('hidden');
    if (!host) return;
    host.classList.add('hidden');
    host.replaceChildren();
}

async function loadBackupConsole(options = {}) {
    if (backupConsoleLoadPromise) return backupConsoleLoadPromise;
    backupConsoleLoadPromise = (async () => {
        if (document.getElementById('backupModal')?.classList.contains('hidden')) return;
        if (!requireManager()) return;
        const last = document.getElementById('backupLastStatus');
        if (!last) return;
        backupDownloadAllowed = false;
        const restoreButton = /** @type {HTMLButtonElement} */ (document.getElementById('backupRestoreButton'));
        const createButton = /** @type {HTMLButtonElement} */ (document.getElementById('backupCreateButton'));
        const downloadButton = /** @type {HTMLButtonElement} */ (document.getElementById('backupDownloadButton'));
        if (restoreButton) restoreButton.disabled = true;
        if (createButton) createButton.disabled = true;
        if (downloadButton) downloadButton.disabled = true;

        let hasCache = false;
        try {
            const cached = JSON.parse(localStorage.getItem(backupCacheKey()) || 'null');
            if (cached && Array.isArray(cached.backups)) {
                hasCache = true;
                renderBackupConsole(cached, true);
            }
        } catch { /* Ignore invalid local cache. */ }

        if (!hasCache && !options.silent) last.textContent = 'جارٍ تحميل النسخ من الخادم لأول مرة...';
        try {
            const data = await callBackupConsole({ action: 'list' });
            localStorage.setItem(backupCacheKey(), JSON.stringify(data));
            const trackedRestoreRequestId = activeRestoreRequestId;
            renderBackupConsole(data, false);
            const trackedRestore = trackedRestoreRequestId && (data.restoreRequests || data.requests || [])
                .find(item => item.id === trackedRestoreRequestId);
            const completedRestore = trackedRestore?.status === 'succeeded';
            const uncertainRestore = trackedRestore?.status === 'failed'
                && String(trackedRestore.result_message || '').includes('[RESTORE_OUTCOME_UNCERTAIN]');
            if ((completedRestore || uncertainRestore) && typeof lockCurrentSession === 'function') {
                await lockCurrentSession();
                setAuthModal(true, uncertainRestore
                    ? 'تعذر تأكيد نتيجة الاستعادة بعد انقطاع المهمة. سجّل الدخول مرة أخرى للتحقق من قاعدة البيانات الحالية.'
                    : 'اكتملت استعادة قاعدة البيانات. سجّل الدخول مرة أخرى لتحميل البيانات المستعادة.');
                return;
            }
            const refreshNotice = document.getElementById('backupRefreshNotice');
            if (refreshNotice) refreshNotice.textContent = 'تم تحديث الحالة من الخادم الآن.';
            clearBackupErrorState();
        } catch (error) {
            // رسالة واحدة هادية من مكوّن الخطأ المشترك، والتفاصيل التقنية مطوية تحتها.
            last.textContent = '';
            const refreshNotice = document.getElementById('backupRefreshNotice');
            if (refreshNotice) refreshNotice.textContent = '';
            showBackupErrorState(error, hasCache);
            // Retry while the modal remains open; cached state never enables actions.
            if (!document.getElementById('backupModal')?.classList.contains('hidden')) {
                scheduleBackupConsoleRefresh(true);
            }
            console.error('Backup console error:', error);
        }
    })();
    try {
        return await backupConsoleLoadPromise;
    } finally {
        backupConsoleLoadPromise = null;
    }
}
function formatBackupSha(value) {
    const sha = String(value || '').trim().toLowerCase();
    return /^[a-f0-9]{64}$/.test(sha) ? sha : '';
}

function renderSelectedBackupDetails() {
    const details = document.getElementById('backupSelectedDetails');
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('backupRestoreSelect'));
    if (!details || !select) return;
    const backups = Array.isArray(backupConsoleData?.backups) ? backupConsoleData.backups : [];
    const backup = backups.find(item => item.tag === select.value);
    if (!backup) {
        details.classList.add('hidden');
        return;
    }
    const restored = (Array.isArray(backupConsoleData?.restoreRequests) ? backupConsoleData.restoreRequests : [])
        .find(item => item.backup_tag === backup.tag && item.status === 'succeeded');
    const setText = (id, text) => {
        const element = document.getElementById(id);
        if (element) element.textContent = text;
    };
    setText('backupDetailDate', new Date(backup.created_at).toLocaleString('ar-EG'));
    setText('backupDetailSize', formatBackupBytes(backup.size_bytes));
    setText('backupDetailTag', backup.tag);
    setText('backupDetailSha', formatBackupSha(backup.sha256) || 'غير متاحة في السجل');
    setText('backupDetailRestored', restored
        ? new Date(restored.finished_at || restored.created_at).toLocaleString('ar-EG')
        : 'لم تُسترجع بعد');
    details.classList.remove('hidden');
}

function updateBackupDownloadButton() {
    const button = /** @type {HTMLButtonElement} */ (document.getElementById('backupDownloadButton'));
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('backupRestoreSelect'));
    if (button) button.disabled = !backupDownloadAllowed || backupDownloadInProgress || !select?.value;
    renderSelectedBackupDetails();
}

async function downloadDatabaseBackup() {
    if (!requireManager()) return;
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('backupRestoreSelect'));
    const tag = select?.value || '';
    const button = /** @type {HTMLButtonElement} */ (document.getElementById('backupDownloadButton'));
    const status = document.getElementById('backupDownloadStatus');
    if (!button || button.disabled || !isValidBackupTag(tag)) return;

    backupDownloadInProgress = true;
    updateBackupDownloadButton();
    if (status) status.textContent = 'جارٍ تجهيز تنزيل النسخة والتحقق من مصدرها...';
    try {
        const prepared = await supabaseClient.functions.invoke('backup-console', {
            body: { action: 'prepare_download', backup_tag: tag }
        });
        if (prepared.error) {
            let code = prepared.error.message || 'backup_download_failed';
            try { code = (await prepared.error.context?.json())?.error || code; } catch { /* Keep the generic error. */ }
            if (!['provider_digest_unavailable', 'direct_download_unavailable', 'unknown_action'].includes(code)) {
                throw new Error(code);
            }
        } else {
            const direct = prepared.data;
            const directUrl = new URL(direct?.downloadUrl || '');
            const expectedFilename = `manzil-db-${backupTimestampFromTag(tag)}.dump`;
            if (direct.filename !== expectedFilename
                || !/^[a-f0-9]{64}$/i.test(String(direct.sha256 || ''))
                || !Number.isSafeInteger(Number(direct.sizeBytes)) || Number(direct.sizeBytes) <= 0
                || directUrl.protocol !== 'https:'
                || !['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(directUrl.hostname)) {
                throw new Error('invalid_direct_backup_download');
            }
            const link = document.createElement('a');
            link.href = directUrl.toString();
            link.download = direct.filename;
            link.rel = 'noopener noreferrer';
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            link.remove();
            if (status) status.textContent = 'تم بدء التنزيل المباشر. تم التحقق من بصمة النسخة من مستودع النسخ؛ تابع التقدم في مدير التنزيلات.';
            return;
        }

        // Compatibility fallback for providers that do not expose an asset digest
        // or do not issue a short-lived redirect.
        if (status) status.textContent = 'التنزيل المباشر غير متاح لهذه النسخة؛ جارٍ التنزيل عبر الخادم والتحقق من سلامة الملف...';
        const { data, error, response } = await supabaseClient.functions.invoke('backup-console', {
            body: { action: 'download_backup', backup_tag: tag }
        });
        if (error) {
            let code = error.message || 'backup_download_failed';
            try { code = (await error.context?.json())?.error || code; } catch { /* Keep the generic error. */ }
            throw new Error(code);
        }
        if (!(data instanceof Blob)) throw new Error('invalid_backup_download');

        const expectedSha = response?.headers?.get('x-backup-sha256') || '';
        if (!/^[a-f0-9]{64}$/i.test(expectedSha)) throw new Error('backup_checksum_missing');
        const digest = await crypto.subtle.digest('SHA-256', await data.arrayBuffer());
        const actualSha = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        if (actualSha !== expectedSha.toLowerCase()) throw new Error('backup_checksum_mismatch');

        const filename = `manzil-db-${backupTimestampFromTag(tag)}.dump`;
        const objectUrl = URL.createObjectURL(data);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
        if (status) status.textContent = 'تم التحقق من سلامة الملف وبدء تنزيل النسخة بنجاح.';
    } catch (error) {
        if (status) {
            status.textContent = error.message === 'backup_download_not_configured'
                ? 'تنزيل النسخ لم يُفعّل على الخادم بعد.'
                : error.message === 'global_manager_only'
                    ? 'تنزيل قاعدة البيانات الكاملة متاح للمدير الذي يدير جميع المباني فقط.'
                    : 'فشل تنزيل النسخة أو لم تتطابق بصمتها. لم يتم حفظ الملف.';
        }
        console.error('Backup download error:', error);
    } finally {
        backupDownloadInProgress = false;
        updateBackupDownloadButton();
    }
}

async function requestDatabaseBackup() {
    if (!requireManager()) return;
    if (typeof requireOnlineForWrite === 'function' && !requireOnlineForWrite()) return;
    const button = /** @type {HTMLButtonElement} */ (document.getElementById('backupCreateButton'));
    const status = document.getElementById('backupCreateStatus');
    if (!button || button.disabled || !status) return;
    button.disabled = true;
    status.textContent = 'جارٍ تسجيل طلب النسخ الاحتياطي...';
    try {
        await callBackupConsole({ action: 'request_backup' });
        status.textContent = 'تم تسجيل الطلب. سيبدأ إنشاء النسخة تلقائيًا خلال دقائق.';
        await loadBackupConsole();
    } catch (error) {
        button.disabled = false;
        status.textContent = ['backup_already_pending', 'restore_already_pending'].includes(error.message)
            ? 'يوجد طلب نسخ أو استعادة قيد التنفيذ بالفعل.'
            : 'تعذر تسجيل طلب النسخ الاحتياطي. حاول مرة أخرى.';
        console.error('Backup request error:', error);
    }
}

async function requestDatabaseRestore() {
    if (!requireManager()) return;
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('backupRestoreSelect'));
    const tag = select?.value || '';
    if (!isValidBackupTag(tag)) { toast('اختر نسخة احتياطية أولاً', 'error'); return; }
    const backups = Array.isArray(backupConsoleData?.backups) ? backupConsoleData.backups : [];
    const backup = backups.find(item => item.tag === tag);
    if (!backup) { toast('تعذر التحقق من النسخة المختارة. حدّث الحالة ثم حاول مرة أخرى.', 'error'); return; }
    pendingRestoreTag = tag;
    const summary = document.getElementById('restoreConfirmSummary');
    if (summary) {
        summary.innerHTML = [
            '<div class="flex justify-between gap-3"><span>النسخة</span><strong dir="ltr" class="text-slate-100">' + esc(tag) + '</strong></div>',
            '<div class="flex justify-between gap-3"><span>وقت الإصدار</span><strong class="text-slate-100">' + esc(new Date(backup.created_at).toLocaleString('ar-EG')) + '</strong></div>',
            '<div class="flex justify-between gap-3"><span>الحجم</span><strong class="text-slate-100">' + esc(formatBackupBytes(backup.size_bytes)) + '</strong></div>'
        ].join('');
    }
    const input = /** @type {HTMLInputElement} */ (document.getElementById('restoreConfirmInput'));
    if (input) input.value = '';
    const confirmStatus = document.getElementById('restoreConfirmStatus');
    if (confirmStatus) confirmStatus.textContent = '';
    updateRestoreConfirmButton();
    openModal('restoreConfirmModal');
    if (input) input.focus();
}

function updateRestoreConfirmButton() {
    const input = /** @type {HTMLInputElement} */ (document.getElementById('restoreConfirmInput'));
    const button = /** @type {HTMLButtonElement} */ (document.getElementById('restoreConfirmSubmitButton'));
    if (button) button.disabled = (input?.value || '').trim() !== 'RESTORE';
}

function cancelDatabaseRestore() {
    pendingRestoreTag = null;
    const input = /** @type {HTMLInputElement} */ (document.getElementById('restoreConfirmInput'));
    if (input) input.value = '';
    const status = document.getElementById('restoreConfirmStatus');
    if (status) status.textContent = '';
    updateRestoreConfirmButton();
    closeModal('restoreConfirmModal');
}

async function confirmDatabaseRestore() {
    if (!requireManager() || !pendingRestoreTag) return;
    if (typeof requireOnlineForWrite === 'function' && !requireOnlineForWrite()) return;
    const tag = pendingRestoreTag;
    const input = /** @type {HTMLInputElement} */ (document.getElementById('restoreConfirmInput'));
    const confirmation = (input?.value || '').trim();
    if (confirmation !== 'RESTORE') { toast('اكتب RESTORE لتأكيد الاستعادة', 'error'); return; }
    const button = /** @type {HTMLButtonElement} */ (document.getElementById('restoreConfirmSubmitButton'));
    const status = document.getElementById('restoreConfirmStatus');
    if (button) button.disabled = true;
    if (status) status.textContent = 'جارٍ إرسال طلب الاستعادة...';
    try {
        const data = await callBackupConsole({ action: 'request_restore', backup_tag: tag, confirmation });
        activeRestoreRequestId = data.request.id;
        pendingRestoreTag = null;
        closeModal('restoreConfirmModal');
        const panelStatus = document.getElementById('backupRestoreStatus');
        if (panelStatus) panelStatus.textContent = 'تم تسجيل الطلب. سيبدأ التنفيذ تلقائيًا خلال دقائق.';
        await loadBackupConsole();
    } catch (error) {
        if (status) status.textContent = error.message === 'restore_already_pending'
            ? 'توجد عملية استعادة أخرى قيد التنفيذ.'
            : 'تعذر تسجيل طلب الاستعادة. حاول مرة أخرى.';
        updateRestoreConfirmButton();
        console.error('Restore request error:', error);
    }
}

function exportJSON() {
    if (!requireManager()) return;
    const exportedAt = new Date();
    const pad = value => String(value).padStart(2, '0');
    const stamp = `${exportedAt.getFullYear()}${pad(exportedAt.getMonth() + 1)}${pad(exportedAt.getDate())}-${pad(exportedAt.getHours())}${pad(exportedAt.getMinutes())}`;
    const payload = {
        format: 'manzil-state-json',
        version: 2,
        exportedAt: exportedAt.toISOString(),
        buildingName: state.buildingName || '',
        counts: {
            residents: state.residents.length,
            income: state.income.length,
            expenses: state.expenses.length,
            notices: state.notices.length
        },
        data: state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    const objectUrl = URL.createObjectURL(blob);
    a.href = objectUrl;
    a.download = `manzil_state_${stamp}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    toast('تم التصدير','success');
}

function isValidBackup(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    const requiredArrays = ['residents','income','expenses','notices'];
    if (!requiredArrays.every(key => Array.isArray(data[key]))) return false;
    const validId = value => typeof value === 'string' && /^[\w-]{1,100}$/.test(value);
    const validNumber = value => (typeof value === 'number' && Number.isFinite(value)) ||
        (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)));
    const validAmount = value => validNumber(value) && Number(value) >= 0;
    const validOptionalDate = value => value === undefined || value === null || value === ''
        || (typeof value === 'string'
            && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)
            && !Number.isNaN(Date.parse(value + 'T00:00:00Z'))
            && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value);
    if (!data.residents.every(r => r && typeof r === 'object' && validId(r.id) && typeof r.name === 'string' && typeof r.apartmentNumber === 'string' && (r.phone === undefined || typeof r.phone === 'string') && (r.floor === undefined || r.floor === null || typeof r.floor === 'string') && (r.notes === undefined || typeof r.notes === 'string') && validAmount(r.monthlyAmount ?? 0))) return false;
    // A suspension is stored in its own table, but the exported file still carries it on the resident.
    // A period with no review month is open on purpose: the apartment stays paused until it is brought back.
    const validBillingStatus = value => value === undefined || value === null || (
        typeof value === 'object' && !Array.isArray(value)
        && value.status === 'suspended'
        && /^\d{4}-(0[1-9]|1[0-2])(-01)?$/.test(String(value.sinceMonth))
        && (value.reviewMonth === undefined || value.reviewMonth === null || value.reviewMonth === ''
            || (/^\d{4}-(0[1-9]|1[0-2])(-01)?$/.test(String(value.reviewMonth))
                && String(value.reviewMonth).slice(0, 7) > String(value.sinceMonth).slice(0, 7)))
        && (value.reason === undefined || (typeof value.reason === 'string' && value.reason.length <= 40))
        && (value.note === undefined || value.note === null || (typeof value.note === 'string' && value.note.length <= 500)));
    const validBillingPeriods = value => value === undefined || value === null || (
        Array.isArray(value)
        && value.length <= 50
        && value.every(period => period && validBillingStatus(period))
        && new Set(value.map(period => String(period.sinceMonth).slice(0, 7))).size === value.length);
    if (!data.residents.every(r =>
        (r.isRented === undefined || typeof r.isRented === 'boolean')
        && validBillingStatus(r.billingStatus)
        && validBillingPeriods(r.billingPeriods)
        && (r.tenantName === undefined || r.tenantName === null || typeof r.tenantName === 'string' && r.tenantName.length <= 200)
        && (r.tenantPhone === undefined || r.tenantPhone === null || typeof r.tenantPhone === 'string' && r.tenantPhone.length <= 60)
        && validOptionalDate(r.leaseStart)
        && validOptionalDate(r.leaseEnd)
        && (r.rentAmount === undefined || r.rentAmount === null || validAmount(r.rentAmount))
        && (r.depositAmount === undefined || r.depositAmount === null || validAmount(r.depositAmount))
        && (r.isRented !== true || typeof r.tenantName === 'string' && r.tenantName.trim() !== '')
        && (!r.leaseStart || !r.leaseEnd || r.leaseEnd >= r.leaseStart)
    )) return false;
    if (!data.residents.every(r => r.userId === undefined || r.userId === null || /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(r.userId)))) return false;
    if (!data.residents.every(r => r.billingStartMonth === undefined || r.billingStartMonth === null || r.billingStartMonth === ''
        || /^\d{4}-(0[1-9]|1[0-2])(-01)?$/.test(String(r.billingStartMonth)))) return false;
    const hasUnique = values => new Set(values).size === values.length;
    if (!hasUnique(data.residents.map(r => r.id))) return false;
    const apartmentKeys = data.residents.map(r => String(r.apartmentNumber).replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)).trim().toLocaleLowerCase('ar-EG'));
    if (!hasUnique(apartmentKeys)) return false;
    if (!data.residents.every(r => {
        if (r.subscriptionRates === undefined) return true;
        if (!Array.isArray(r.subscriptionRates)) return false;
        const months = r.subscriptionRates.map(rate => rate?.effectiveMonth);
        return hasUnique(months) && r.subscriptionRates.every(rate =>
            rate && typeof rate === 'object' &&
            /^\d{4}-(0[1-9]|1[0-2])-01$/.test(String(rate.effectiveMonth || '')) &&
            validAmount(rate.monthlyAmount)
        );
    })) return false;
    const residentIds = new Set(data.residents.map(r => r.id));
    if (!data.income.every(i => i && typeof i === 'object' && validId(i.id) && validId(i.residentId) && residentIds.has(i.residentId) && typeof i.month === 'string' && validAmount(i.amount) && (i.notes === undefined || typeof i.notes === 'string') && (i.paymentMethod === undefined || i.paymentMethod === null || ['cash', 'wallet', 'instapay', 'bank_transfer'].includes(i.paymentMethod)) && (i.purposeCode === undefined || i.purposeCode === null || ['subscription', 'services', 'development', 'emergency', 'penalty', 'donation', 'other', 'settlement'].includes(i.purposeCode)))) return false;
    if (!hasUnique(data.income.map(i => i.id))) return false;
    if (!data.expenses.every(e => e && typeof e === 'object' && validId(e.id) && typeof e.title === 'string' && typeof e.month === 'string' && validAmount(e.amount) && (e.category === undefined || typeof e.category === 'string') && (e.notes === undefined || typeof e.notes === 'string'))) return false;
    if (!hasUnique(data.expenses.map(e => e.id))) return false;
    if (!data.notices.every(n => n && typeof n === 'object' && validId(n.id) && typeof n.text === 'string')) return false;
    if (!hasUnique(data.notices.map(n => n.id))) return false;
    if (data.adjustments !== undefined) {
        if (!Array.isArray(data.adjustments)) return false;
        if (!data.adjustments.every(a => a && typeof a === 'object'
            && validId(a.id)
            && validId(a.residentId) && residentIds.has(a.residentId)
            && ['waiver', 'discount', 'settlement', 'prior_balance'].includes(a.kind)
            && /^\d{4}-(0[1-9]|1[0-2])(-01)?$/.test(String(a.effectiveMonth || ''))
            && validNumber(a.amount) && Number(a.amount) > 0
            && typeof a.reason === 'string' && a.reason.trim() !== ''
            && (a.createdAt === undefined || a.createdAt === null || typeof a.createdAt === 'string'))) return false;
        if (!hasUnique(data.adjustments.map(a => a.id))) return false;
    }
    const adjustments = Array.isArray(data.adjustments) ? data.adjustments : [];
    const adjustmentById = new Map(adjustments.map(adjustment => [adjustment.id, adjustment]));
    // نفس تطبيع الشهور المستخدم في الشاشة والحفظ: أرقام عربية أو لاتينية أو صيغة ISO.
    const monthKeyFromLabel = value => {
        if (typeof canonicalMonthLabel !== 'function') return '';
        const key = typeof monthLabelToKey === 'function' ? monthLabelToKey(canonicalMonthLabel(value)) : null;
        return key ? key.slice(0, 7) : '';
    };
    const settlementKeys = new Set();
    const settlementPayments = new Map();
    for (const adjustment of adjustments) {
        if (adjustment.kind !== 'settlement') continue;
        const key = adjustment.residentId + ':' + String(adjustment.effectiveMonth).slice(0, 7);
        if (settlementKeys.has(key)) return false;
        settlementKeys.add(key);
        if (adjustments.some(other => other.id !== adjustment.id
            && other.residentId === adjustment.residentId
            && String(other.effectiveMonth).slice(0, 7) === String(adjustment.effectiveMonth).slice(0, 7)
            && ['waiver', 'discount'].includes(other.kind))) return false;
        const resident = data.residents.find(item => item.id === adjustment.residentId);
        const monthKey = String(adjustment.effectiveMonth).slice(0, 7);
        const rates = Array.isArray(resident?.subscriptionRates) ? resident.subscriptionRates : [];
        const applicableRate = rates.filter(rate => String(rate.effectiveMonth || '').slice(0, 7) <= monthKey)
            .sort((a, b) => String(a.effectiveMonth).localeCompare(String(b.effectiveMonth))).at(-1);
        const due = rates.length
            ? applicableRate ? Number(applicableRate.monthlyAmount) || 0 : 0
            : Number(resident?.monthlyAmount ?? data.defaultSubscription ?? 0) || 0;
        if (Number(adjustment.amount) > due) return false;
    }
    // A prior balance (paid without cash): one per resident and month, from the billing start on,
    // and together with the month's cash it may not exceed what the month costs.
    const priorKeys = new Set();
    for (const adjustment of adjustments) {
        if (adjustment.kind !== 'prior_balance') continue;
        const monthKey = String(adjustment.effectiveMonth).slice(0, 7);
        const key = adjustment.residentId + ':' + monthKey;
        if (priorKeys.has(key)) return false;
        priorKeys.add(key);
        const resident = data.residents.find(item => item.id === adjustment.residentId);
        const startKey = String(resident?.billingStartMonth || '').slice(0, 7)
            || (typeof resident?.createdAt === 'string' ? resident.createdAt.slice(0, 7) : '');
        if (startKey && monthKey < startKey) return false;
        const sameMonth = other => other.residentId === adjustment.residentId
            && String(other.effectiveMonth).slice(0, 7) === monthKey;
        const settlement = adjustments.find(other => other.kind === 'settlement' && sameMonth(other));
        const discountCents = adjustments
            .filter(other => ['waiver', 'discount'].includes(other.kind) && sameMonth(other))
            .reduce((sum, other) => sum + Math.round(Number(other.amount) * 100), 0);
        const rates = Array.isArray(resident?.subscriptionRates) ? resident.subscriptionRates : [];
        const applicableRate = rates.filter(rate => String(rate.effectiveMonth || '').slice(0, 7) <= monthKey)
            .sort((a, b) => String(a.effectiveMonth).localeCompare(String(b.effectiveMonth))).at(-1);
        const rateCents = Math.round((rates.length
            ? applicableRate ? Number(applicableRate.monthlyAmount) || 0 : 0
            : Number(resident?.monthlyAmount ?? data.defaultSubscription ?? 0) || 0) * 100);
        const dueCents = settlement ? Math.round(Number(settlement.amount) * 100) : Math.max(0, rateCents - discountCents);
        const cashCents = data.income
            .filter(payment => payment.residentId === adjustment.residentId
                && (((payment.purposeCode || 'subscription') === 'subscription' && monthKeyFromLabel(payment.month) === monthKey)
                    || (settlement && payment.settlementAdjustmentId === settlement.id)))
            .reduce((sum, payment) => sum + Math.round(Number(payment.amount) * 100), 0);
        if (Math.round(Number(adjustment.amount) * 100) + cashCents > dueCents) return false;
    }
    for (const payment of data.income) {
        const purpose = payment.purposeCode || 'subscription';
        const link = payment.settlementAdjustmentId || null;
        if (payment.settlementAdjustmentId !== undefined && payment.settlementAdjustmentId !== null
            && !validId(payment.settlementAdjustmentId)) return false;
        if (purpose !== 'settlement') {
            if (link) return false;
            if (purpose === 'subscription') {
                const key = payment.residentId + ':' + monthKeyFromLabel(payment.month);
                if (settlementKeys.has(key)) return false;
            }
            continue;
        }
        if (!link) return false;
        const adjustment = adjustmentById.get(link);
        if (!adjustment || adjustment.kind !== 'settlement'
            || adjustment.residentId !== payment.residentId
            || String(adjustment.effectiveMonth).slice(0, 7) !== monthKeyFromLabel(payment.month)) return false;
        settlementPayments.set(link, (settlementPayments.get(link) || 0) + Math.round(Number(payment.amount) * 100));
    }
    for (const [id, cents] of settlementPayments) {
        const adjustment = adjustmentById.get(id);
        if (!adjustment || cents > Math.round(Number(adjustment.amount) * 100)) return false;
    }
    if (data.auditLogs !== undefined && !Array.isArray(data.auditLogs)) return false;
    // Retired palettes (emerald/ocean/sand/turquoise) must not invalidate an old backup:
    // any theme outside the live pair restores as dark, matching normalizeThemeName().
    if (data.currentTheme !== undefined && !['dark','light'].includes(data.currentTheme)) data.currentTheme = 'dark';
    if (data.defaultSubscription !== undefined && !validAmount(data.defaultSubscription)) return false;
    if (data.startingBalance !== undefined && !validNumber(data.startingBalance)) return false;
    const floorCount = data.floorCount ?? 0;
    const apartmentsPerFloor = data.apartmentsPerFloor ?? 0;
    if (!Number.isInteger(floorCount) || !Number.isInteger(apartmentsPerFloor)
        || !((floorCount === 0 && apartmentsPerFloor === 0)
            || (floorCount >= 1 && floorCount <= 100 && apartmentsPerFloor >= 1 && apartmentsPerFloor <= 100))) return false;
    return true;
}

// A suspension is written through its own RPC, never through the building snapshot, so an import has to
// carry it across by hand. Without this a suspended apartment comes back active on the next load.
// The file may carry several periods per apartment (a flat can be paused more than once), and a period
// without a review month is open: it stays paused until somebody brings it back.
async function restoreImportedBillingStatuses(previousState) {
    if (typeof setResidentBillingStatusRemote !== 'function') return [];
    const periodsOf = resident => (typeof getResidentBillingPeriods === 'function' ? getResidentBillingPeriods(resident) : []);
    const keyOf = period => JSON.stringify(period);
    const before = new Map(((previousState && previousState.residents) || []).map(resident => [resident.id, periodsOf(resident)]));
    const failures = [];
    for (const resident of state.residents || []) {
        const nextPeriods = periodsOf(resident);
        const currentPeriods = before.get(resident.id) || [];
        const currentKeys = new Set(currentPeriods.map(keyOf));
        const nextKeys = new Set(nextPeriods.map(keyOf));
        const added = nextPeriods.filter(period => !currentKeys.has(keyOf(period)));
        // A period the file no longer carries is removed: the file says those months were billed, so the
        // restore has to leave the server exactly as the file has it.
        const removed = currentPeriods.filter(period => !nextKeys.has(keyOf(period)));
        if (!added.length && !removed.length) continue;
        try {
            for (const period of added) await setResidentBillingStatusRemote(resident.id, period);
            for (const period of removed) await setResidentBillingStatusRemote(resident.id, null, { removePeriod: period.sinceMonth });
            resident.billingPeriods = nextPeriods;
            resident.billingStatus = nextPeriods.length && typeof getResidentBillingPeriod === 'function'
                ? getResidentBillingPeriod({ billingPeriods: nextPeriods })
                : (nextPeriods[nextPeriods.length - 1] || null);
        } catch (error) {
            console.error('Could not restore apartment billing status:', error);
            // Keep the screen on what the server actually holds instead of a suspension that is not saved.
            resident.billingPeriods = currentPeriods;
            resident.billingStatus = currentPeriods.length && typeof getResidentBillingPeriod === 'function'
                ? getResidentBillingPeriod({ billingPeriods: currentPeriods })
                : (currentPeriods[currentPeriods.length - 1] || null);
            failures.push(`${resident.name} - شقة ${typeof toArabicDigits === 'function' ? toArabicDigits(String(resident.apartmentNumber ?? '')) : resident.apartmentNumber}`);
        }
    }
    return failures;
}

function importJSON(ev) {
    if (!requireManager()) return;
    if (typeof requireOnlineForWrite === 'function' && !requireOnlineForWrite()) return;
    const f = ev.target.files[0]; if (!f) return;
    if (f.size > 10 * 1024 * 1024) { toast('حجم النسخة أكبر من الحد المسموح (10 ميجابايت)','error'); ev.target.value = ''; return; }
    const r = new FileReader();
    r.onload = async () => {
        let previousState = null;
        try {
            const resultStr = typeof r.result === 'string' ? r.result : new TextDecoder().decode(r.result);
            const raw = JSON.parse(resultStr);
            const data = raw && raw.format === 'manzil-state-json' ? raw.data : raw;
            if (!isValidBackup(data)) throw new Error('ملف غير صالح');
            const sourceName = typeof data.buildingName === 'string' && data.buildingName.trim()
                ? `«${data.buildingName.trim().slice(0, 80)}»`
                : 'النسخة';
            const counts = `الشقق: ${data.residents.length} · التحصيلات: ${data.income.length} · المصروفات: ${data.expenses.length} · التنبيهات: ${data.notices.length}`;
            if (!confirm(`استيراد ${sourceName}؟\n${counts}\nسيتم استبدال بيانات العمارة الحالية نهائيًا.`)) return;
            previousState = cloneStateSnapshot();
            state = { ...state, ...data, auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [] };
            state.residents = state.residents.map(r => ({
                ...r,
                billingStartMonth: normalizeBillingStartMonth(r.billingStartMonth),
                isRented: r.isRented === true,
                tenantName: typeof r.tenantName === 'string' ? r.tenantName : '',
                tenantPhone: typeof r.tenantPhone === 'string' ? r.tenantPhone : '',
                leaseStart: r.leaseStart || null,
                leaseEnd: r.leaseEnd || null,
                rentAmount: r.rentAmount == null ? null : Number(r.rentAmount),
                depositAmount: r.depositAmount == null ? null : Number(r.depositAmount)
            }));
            // Older files predate the adjustments ledger. Importing one must not
            // carry the current building's settlements into the replaced data.
            state.adjustments = Array.isArray(data.adjustments) ? data.adjustments.map(adjustment => ({
                ...adjustment,
                effectiveMonth: normalizeBillingStartMonth(adjustment.effectiveMonth),
                amount: Math.round(Number(adjustment.amount) * 100) / 100,
                reason: adjustment.reason.trim(),
                createdAt: adjustment.createdAt || new Date().toISOString()
            })) : [];
            const { data: layoutResult, error: layoutError } = await supabaseClient.rpc('set_building_apartment_layout', {
                p_building_id: activeBuildingId,
                p_floor_count: state.floorCount || 0,
                p_apartments_per_floor: state.apartmentsPerFloor || 0
            });
            if (layoutError || !layoutResult?.ok) throw new Error('تعذر حفظ إعدادات الأدوار في النسخة');
            if (!await saveWithRollback(previousState)) {
                await supabaseClient.rpc('set_building_apartment_layout', {
                    p_building_id: activeBuildingId,
                    p_floor_count: previousState.floorCount || 0,
                    p_apartments_per_floor: previousState.apartmentsPerFloor || 0
                });
                throw new Error('تعذر حفظ النسخة');
            }
            const statusFailures = await restoreImportedBillingStatuses(previousState);
            // Theme colours have a single source of truth in state.js, so reuse its
            // applier instead of duplicating the palette map here.
            applyThemeToDocument(state.currentTheme);
            renderAll();
            toast('تم الاستيراد','success'); closeModal('backupModal');
            // The success toast must not paint over a suspension that did not save.
            if (statusFailures.length) {
                toast('البيانات اتحفظت، لكن تعليق الشقق دي ما اتحفظش: ' + statusFailures.join(' · '), 'error');
            }
        } catch (e) {
            if (previousState) state = previousState;
            console.error('تعذر استيراد النسخة:', e);
            toast('النسخة غير صالحة أو تعذر حفظها؛ لم يتم استبدال البيانات','error');
        }
        finally { ev.target.value = ''; }
    };
    r.onerror = () => { toast('تعذر قراءة الملف','error'); ev.target.value = ''; };
    r.readAsText(f);
}
