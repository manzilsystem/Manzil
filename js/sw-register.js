(() => {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    let reloading = false;
    let controllerChanges = 0;
    let updatePending = false;
    let pendingRelease = '';
    let releaseCheckRunning = false;
    const hadController = Boolean(navigator.serviceWorker.controller);
    // GitHub Pages serves index.html with max-age=600 and we cannot change the
    // headers, so a browser can hand the page an old shell for ten minutes after
    // a deploy. The running release id is baked into js/telemetry.js; version.json
    // is fetched from the network on every load and the page reloads itself once
    // when the two differ.
    const RELOAD_GUARD_KEY = 'manzil-release-reload';
    const RELOAD_DONE_KEY = 'manzil-release-done';
    const readReloadGuard = () => {
        try { return sessionStorage.getItem(RELOAD_GUARD_KEY) || ''; } catch (error) { return ''; }
    };
    const writeReloadGuard = value => {
        try { sessionStorage.setItem(RELOAD_GUARD_KEY, value); } catch (error) {}
    };
    // The release reload leaves ?r= in the address bar; strip it so a link the
    // user copies or shares never carries an old release id.
    const loadedWith = new URL(location.href).searchParams.get('r');
    if (loadedWith) {
        const clean = new URL(location.href);
        clean.searchParams.delete('r');
        history.replaceState(null, '', clean.toString());
    }
    // js/telemetry.js declares RELEASE with const, so it is a lexical global and
    // never lands on window; its script tag carries the same id as its ?v=.
    // This file loads in the head and telemetry.js is deferred, so the id has to
    // be read when the check runs, not when this script first executes.
    let cachedRelease = '';
    const runningRelease = () => {
        if (cachedRelease) return cachedRelease;
        try {
            if (typeof RELEASE === 'string' && RELEASE) cachedRelease = RELEASE;
        } catch (error) {}
        if (!cachedRelease) {
            const tag = [...document.querySelectorAll('script[src*="telemetry.js"]')]
                .map(script => script.getAttribute('src') || '')
                .find(Boolean) || '';
            const match = tag.match(/[?&]v=(manzil-[0-9a-f]+)/);
            if (match) cachedRelease = match[1];
        }
        return cachedRelease;
    };

    // Only text-like fields can hold unsaved typing. Checkboxes, radios and
    // buttons always carry a value and must not block an idle update forever.
    const TEXT_INPUT_TYPES = ['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date', 'month', 'week', 'time', 'datetime-local'];
    // A field only counts as unsaved work when the user typed into it during
    // this session. The app prefills plenty of fields itself (settings names,
    // month pickers, amounts), and a value it set programmatically must never
    // hold an update back. Programmatic `.value =` sets fire no input event,
    // so a trusted input event is the line between the two.
    const DIRTY_FLAG = 'manzilDirty';
    document.addEventListener('input', event => {
        if (!event.isTrusted) return;
        const field = event.target;
        if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
            field.dataset[DIRTY_FLAG] = '1';
        }
    }, true);
    const hasUnsavedFieldValue = () =>
        [...document.querySelectorAll('input, textarea')].some(field => {
            if (field.disabled || field.readOnly || field.closest('.hidden, [hidden]')) return false;
            const element = /** @type {HTMLInputElement} */ (field);
            if (element.tagName === 'INPUT' && !TEXT_INPUT_TYPES.includes(element.type)) return false;
            if (element.dataset[DIRTY_FLAG] !== '1') return false;
            return String(element.value || '').trim() !== '';
        });

    // Only real unsaved typing holds the reload back. An open dialog with empty
    // fields — the PIN lock, a confirm sheet — is not work the user would lose.
    const appIsBusy = () => hasUnsavedFieldValue();

    // Every pending update is announced the moment it is known. When the app is
    // idle the reload follows after a short notice so it never reads as a
    // crash; while the user is typing, the bar says the update is coming and it
    // applies itself at the first idle moment. Nothing ever waits for a tap.
    const UPDATE_NOTICE_DELAY = 1500;
    const UPDATE_TEXT_PENDING = 'فيه تحديث جديد — بنجهزه';
    const UPDATE_TEXT_DONE = 'تم التحديث';
    // The line sits in the page flow at the top: it never floats over the content and carries no
    // button, so the update is something the user notices rather than something they must dismiss.
    const setUpdateBar = (message, done) => {
        const bar = document.getElementById('releaseUpdateBar');
        if (!bar || reloading) return;
        const label = bar.querySelector('#releaseUpdateBarText');
        if (label && message) label.textContent = message;
        bar.classList.toggle('is-done', Boolean(done));
        bar.classList.remove('hidden');
    };
    const hideUpdateBar = () => {
        const bar = document.getElementById('releaseUpdateBar');
        if (bar) bar.classList.add('hidden');
    };
    const reloadForUpdate = () => {
        reloading = true;
        // A release reload carries the release id, which is a URL the browser has
        // never cached, so the fresh shell cannot come from the HTTP cache.
        const url = new URL(location.href);
        // A worker-driven update has no release id of its own; the confirmation after the
        // reload only needs to know that this session reloaded on purpose.
        const reloadedInto = pendingRelease || runningRelease();
        try { sessionStorage.setItem(RELOAD_DONE_KEY, reloadedInto); } catch (error) {}
        if (pendingRelease) {
            // One reload per release per session: a stale or mismatched
            // version.json must never trap the user in a reload loop.
            writeReloadGuard(pendingRelease);
            url.searchParams.set('r', pendingRelease);
        }
        location.replace(url.toString());
    };

    let applyScheduled = false;
    const applyPendingUpdate = () => {
        if (reloading || !updatePending || applyScheduled) return;
        // Reloading over a field the user is typing in would discard their
        // work. Announce the waiting update and let the retry apply it at the
        // first idle moment, so nothing typed is ever lost.
        if (appIsBusy()) {
            setUpdateBar(UPDATE_TEXT_PENDING);
            return;
        }
        applyScheduled = true;
        setUpdateBar(UPDATE_TEXT_PENDING);
        setTimeout(() => {
            applyScheduled = false;
            if (reloading || !updatePending) return;
            if (appIsBusy()) {
                setUpdateBar(UPDATE_TEXT_PENDING);
                return;
            }
            reloadForUpdate();
        }, UPDATE_NOTICE_DELAY);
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
    const checkRelease = () => {
        const current = runningRelease();
        if (releaseCheckRunning || reloading || !current) return;
        releaseCheckRunning = true;
        fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })
            .then(response => (response.ok ? response.json() : null))
            .then(data => {
                const deployed = data && typeof data.release === 'string' ? data.release : '';
                // No answer (404, offline, a proxy serving junk) means "unknown":
                // keep the app usable and never reload on a guess.
                if (!deployed || deployed === current) return;
                if (deployed === readReloadGuard() || loadedWith === deployed) return;
                pendingRelease = deployed;
                updatePending = true;
                applyPendingUpdate();
            })
            .catch(() => {})
            .finally(() => { releaseCheckRunning = false; });
    };
    const refreshWorker = () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then(registration => registration.update().catch(() => {}))
        .catch(error => console.warn('تعذر تحديث التطبيق تلقائيًا:', error));
    // After the reload the user gets one short line confirming it, then nothing.
    const announceCompletedUpdate = () => {
        let done = '';
        try { done = sessionStorage.getItem(RELOAD_DONE_KEY) || ''; } catch (error) {}
        if (!done) return;
        const current = runningRelease();
        if (!current) {
            setTimeout(announceCompletedUpdate, 200);
            return;
        }
        try { sessionStorage.removeItem(RELOAD_DONE_KEY); } catch (error) {}
        if (done !== current) return;
        setUpdateBar(UPDATE_TEXT_DONE, true);
        setTimeout(hideUpdateBar, 2600);
    };
    refreshWorker();
    checkRelease();
    announceCompletedUpdate();
    window.addEventListener('pageshow', () => { refreshWorker(); checkRelease(); applyPendingUpdate(); });
    window.addEventListener('focus', () => { refreshWorker(); checkRelease(); applyPendingUpdate(); });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') { refreshWorker(); checkRelease(); }
    });
    // Installed PWAs can stay open for days without a navigation, which is
    // the only other moment the browser checks for a new worker.
    // Two minutes: a user who keeps the app open still moves to a new release
    // quickly, and the check is one tiny JSON request.
    setInterval(() => {
        if (document.visibilityState === 'visible') { refreshWorker(); checkRelease(); }
    }, 2 * 60 * 1000);
    // A dialog can close, or a field be cleared, between the checks above;
    // retry the waiting reload without user action.
    setInterval(() => { if (updatePending) applyPendingUpdate(); }, 5000);
})();
