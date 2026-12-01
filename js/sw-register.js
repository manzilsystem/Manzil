(() => {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    let reloading = false;
    let controllerChanges = 0;
    let updatePending = false;
    const hadController = Boolean(navigator.serviceWorker.controller);

    // Only text-like fields can hold unsaved typing. Checkboxes, radios and
    // buttons always carry a value and must not block an idle update forever.
    const TEXT_INPUT_TYPES = ['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date', 'month', 'week', 'time', 'datetime-local'];
    const hasUnsavedFieldValue = () =>
        [...document.querySelectorAll('input, textarea')].some(field => {
            if (field.disabled || field.readOnly || field.closest('.hidden, [hidden]')) return false;
            const element = /** @type {HTMLInputElement} */ (field);
            if (element.tagName === 'INPUT' && !TEXT_INPUT_TYPES.includes(element.type)) return false;
            return String(element.value || '').trim() !== '';
        });

    const appIsBusy = () => {
        if (document.querySelector('[role="dialog"]:not(.hidden)')) return true;
        if (document.querySelector('[role="alertdialog"]:not(.hidden)')) return true;
        return hasUnsavedFieldValue();
    };

    const reloadForUpdate = () => {
        reloading = true;
        location.reload();
    };

    const applyPendingUpdate = () => {
        if (reloading || !updatePending) return;
        // Reloading while a dialog or a filled field is open would discard data
        // the user is still entering. The update applies itself at the first
        // idle moment instead, so nothing the user typed is ever lost.
        if (appIsBusy()) return;
        reloadForUpdate();
    };

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        controllerChanges += 1;
        // The first install has no controller and already served this page
        // from the network; any later change means an update replaced a
        // worker this page was using.
        if (reloading || (!hadController && controllerChanges === 1)) return;
        updatePending = true;
        applyPendingUpdate();
    });
    const refreshWorker = () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then(registration => registration.update().catch(() => {}))
        .catch(error => console.warn('تعذر تحديث التطبيق تلقائيًا:', error));
    refreshWorker();
    window.addEventListener('pageshow', () => { refreshWorker(); applyPendingUpdate(); });
    window.addEventListener('focus', () => { refreshWorker(); applyPendingUpdate(); });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') refreshWorker();
    });
    // Installed PWAs can stay open for days without a navigation, which is
    // the only other moment the browser checks for a new worker.
    setInterval(() => {
        if (document.visibilityState === 'visible') refreshWorker();
    }, 30 * 60 * 1000);
    // A dialog can close, or a field be cleared, between the checks above;
    // retry the waiting reload without user action.
    setInterval(() => { if (updatePending) applyPendingUpdate(); }, 5000);
})();
