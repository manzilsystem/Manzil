(() => {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    let reloading = false;
    let controllerChanges = 0;
    let updatePending = false;
    let updateAccepted = false;
    let pendingRelease = '';
    let releaseCheckRunning = false;
    const hadController = Boolean(navigator.serviceWorker.controller);
    // GitHub Pages serves index.html with max-age=600 and we cannot change the
    // headers, so a browser can hand the page an old shell for ten minutes after
    // a deploy. The running release id is baked into js/telemetry.js; version.json
    // is fetched from the network on every load and the page reloads itself once
    // when the two differ.
    //
    // The same ten minutes also sit in GitHub's own CDN: it keys its cache on the
    // path, ignores the query string and ignores a request's Cache-Control, so
    // version.json, index.html and sw.js can all answer with the previous release
    // for up to ten minutes after a deploy, whatever the page asks for. A reload
    // that lands inside that window comes back on the old shell, which is why a
    // release is retried instead of being given up on after one try.
    const RELOAD_GUARD_KEY = 'manzil-release-reload';
    const RELOAD_DONE_KEY = 'manzil-release-done';
    const RELOAD_TRIES_KEY = 'manzil-release-tries';
    const RELOAD_AT_KEY = 'manzil-release-at';
    // محاولة واحدة بس. إعادة المحاولة على أمل إن الشيل الجديد بقى موجود كانت بتعمل
    // reload كل ٣٠–٩٠ ثانية لحد ١٢ دقيقة، وده أسوأ من التأخير نفسه. دلوقتي مفيش reload
    // قبل ما نتأكد إن الشيل الجديد فعلًا بيوصل (shellServesRelease).
    const RELOAD_TRIES = 1;
    const RELOAD_RETRY_MS = 90 * 1000;
    const retryDelay = attempt => Math.min(RELOAD_RETRY_MS, 30 * 1000 * Math.max(1, attempt));
    const readReloadGuard = () => {
        try { return sessionStorage.getItem(RELOAD_GUARD_KEY) || ''; } catch (error) { return ''; }
    };
    const writeReloadGuard = value => {
        try { sessionStorage.setItem(RELOAD_GUARD_KEY, value); } catch (error) {}
    };
    const readStoredNumber = key => {
        try { return Number(sessionStorage.getItem(key)) || 0; } catch (error) { return 0; }
    };
    const writeStoredNumber = (key, value) => {
        try { sessionStorage.setItem(key, String(value)); } catch (error) {}
    };
    // Once the running release matches the deployed one the retries are spent,
    // so the next deploy starts from a clean count.
    const clearReloadAttempts = () => {
        try {
            sessionStorage.removeItem(RELOAD_GUARD_KEY);
            sessionStorage.removeItem(RELOAD_TRIES_KEY);
            sessionStorage.removeItem(RELOAD_AT_KEY);
        } catch (error) {}
    };
    // The release reload leaves ?r= (and its attempt number) in the address bar;
    // strip both so a link the user copies never carries an old release id.
    const loadedWith = new URL(location.href).searchParams.get('r');
    if (loadedWith) {
        const clean = new URL(location.href);
        clean.searchParams.delete('r');
        clean.searchParams.delete('n');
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

    // A save in flight is work the user would lose: reloading mid-write drops the
    // request they just made. Every write the app sends (Supabase insert/update/
    // delete, backups, push subscription) goes through window.fetch, so counting
    // non-GET requests is enough to hold the update back until the write lands.
    let writesInFlight = 0;
    const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
    if (nativeFetch) {
        window.fetch = (...args) => {
            const request = args[0];
            const method = String((args[1] && args[1].method) || (request && request.method) || 'GET').toUpperCase();
            if (method === 'GET' || method === 'HEAD') return nativeFetch(...args);
            writesInFlight += 1;
            return nativeFetch(...args).finally(() => { writesInFlight -= 1; });
        };
    }

    // An open form is work one tap away from being lost, even when its fields
    // still hold the values the app filled in: a payment sheet prefilled with the
    // flat's amount is exactly that. A dialog with nothing to lose — a confirm
    // sheet, the conflict notice, the PIN lock — never holds an update back, so a
    // dialog left open can never pin the app to an old release.
    const GATE_DIALOG_IDS = ['pinLockModal'];
    const openFormHasContent = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
        .some(dialog => {
            if (GATE_DIALOG_IDS.includes(dialog.id)) return false;
            if (dialog.classList.contains('hidden') || dialog.closest('.hidden, [hidden]')) return false;
            return [...dialog.querySelectorAll('input, textarea')].some(field => {
                if (field.disabled || field.readOnly) return false;
                if (field.tagName === 'INPUT' && !TEXT_INPUT_TYPES.includes(field.type)) return false;
                return String(field.value || '').trim() !== '';
            });
        });

    // Only real work holds the reload back: unsaved typing, a form with something
    // in it, a save that has not come back yet.
    const appIsBusy = () => hasUnsavedFieldValue() || writesInFlight > 0 || openFormHasContent();

    // A new release is offered, never forced. Reloading on its own drops the
    // session the user is working in, so the app keeps running on the release it
    // started with and the line at the top says a new one is ready; the reload
    // happens when the user takes it. The sign-in screen is the one place with
    // nothing to lose, so there the update applies itself after a short notice.
    const UPDATE_NOTICE_DELAY = 1500;
    const UPDATE_TEXT_READY = 'فيه نسخة جديدة، حدّث لما تخلص';
    // المحاولة اليدوية اللي ما نجحتش (النسخة لسه بتوصل من الكاش) لازم تقول للمستخدم إنه
    // يعيد المحاولة بنفسه — من غير أي retry تلقائي، فمفيش لوب reload.
    const UPDATE_TEXT_WAITING = 'النسخة الجديدة لسه بتوصل… دوس «حدّث الآن» تاني بعد شوية';
    const UPDATE_TEXT_DONE = 'تم التحديث';
    // جلسة كانت مفتوحة وضاعت والتحديث لسه معلّق: مفيش reload من غير طلب، والشريط
    // بيقول للمستخدم إن اللي ناقص هو الدخول، والزرار بيفتحله الدخول بنفسه.
    const UPDATE_TEXT_SESSION_ENDED = 'انتهت جلستك. سجّل دخول عشان تكمّل التحديث';
    // The line sits in the page flow at the top: it never floats over the content,
    // and it carries the one button that takes the update.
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
    // زرار الشريط بيقول الحقيقة في كل حالة: «حدّث الآن» على شاشة فيها شغل،
    // و«سجّل دخول» لما تكون الجلسة هي اللي واقفة في الطريق.
    const setUpdateButtonLabel = message => {
        const button = document.getElementById('releaseUpdateButton');
        if (button && message && button.textContent !== message) button.textContent = message;
    };
    // حالة الجلسة بتيجي من التطبيق نفسه (js/supabase.js: window.manzilSessionSnapshot)
    // مش من كلاس على الـbody. session-locked معناها «مودال الدخول ظاهر» وبتفضل موجودة
    // طول الإقلاع، فالاعتماد عليها كان بيعمل reload والتطبيق لسه بيفتح — ومع الـCDN
    // اللي بيخدّم شيل قديم ١٠ دقايق كان بيتكرر لحد ١٠ مرات.
    const sessionSnapshot = () => {
        try {
            if (typeof window.manzilSessionSnapshot === 'function') {
                const snapshot = window.manzilSessionSnapshot();
                if (snapshot && typeof snapshot === 'object') return snapshot;
            }
        } catch (error) {}
        return null;
    };
    // مفيش reload قبل ما التطبيق يعلن إنه خلّص إقلاعه.
    const appHasBooted = () => window.manzilAppReady === true;
    // الجلسة اللي كانت مفتوحة في التاب ده من أول ما فتح. التحديث الذاتي مسموح
    // لشاشة الدخول بس — التاب اللي كان فيه حد داخل ومشى (أو انتهت جلسته) مش
    // شاشة دخول، ورميه لبرّه بحملة تحديث بيسحب الشغل من تحت إيده.
    let sessionSeenThisLoad = false;
    const noteSessionState = snapshot => {
        if (snapshot && snapshot.hasSession) sessionSeenThisLoad = true;
        return snapshot;
    };
    // إعادة التحميل مسموحة بس لما يكون مفيش جلسة فعلية، مفيش دخول شغال،
    // والتاب ما كانش فيه جلسة أصلًا من أول ما فتح.
    const canReloadForUpdate = () => {
        if (!appHasBooted()) return false;
        const snapshot = noteSessionState(sessionSnapshot());
        if (!snapshot) return false;
        if (snapshot.hasSession) return false;
        if (snapshot.authLoading) return false;
        if (sessionSeenThisLoad) return false;
        return true;
    };
    // Taking the update is the user's call, and the only thing that reloads the
    // page on a working screen.
    document.addEventListener('click', event => {
        const button = event.target instanceof Element ? event.target.closest('#releaseUpdateButton') : null;
        if (!button || reloading) return;
        updateAccepted = true;
        const bar = document.getElementById('releaseUpdateBar');
        if (bar) bar.classList.add('is-applying');
        applyPendingUpdate();
    });
    const reloadForUpdate = () => {
        reloading = true;
        // A release reload carries the release id, which is a URL the browser has
        // never cached, so the browser's own copy of the shell cannot be reused.
        // The host's CDN ignores the query string, so the attempt number rides
        // along only to make every try a distinct URL and to be counted.
        const url = new URL(location.href);
        // A worker-driven update has no release id of its own; the confirmation after the
        // reload only needs to know that this session reloaded on purpose.
        const reloadedInto = pendingRelease || runningRelease();
        try { sessionStorage.setItem(RELOAD_DONE_KEY, reloadedInto); } catch (error) {}
        if (pendingRelease) {
            // The attempt is counted, not assumed to work: a reload that lands
            // inside the host's ten-minute cache window comes back on the old
            // shell and has to be tried again.
            const attempt = readStoredNumber(RELOAD_TRIES_KEY) + 1;
            writeStoredNumber(RELOAD_TRIES_KEY, attempt);
            writeStoredNumber(RELOAD_AT_KEY, Date.now());
            writeReloadGuard(pendingRelease);
            url.searchParams.set('r', pendingRelease);
            url.searchParams.set('n', String(attempt));
        }
        location.replace(url.toString());
    };

    // الشيل الجديد مش بيوصل قبل ما الـCDN يطلّعه. قبل أي reload بنسأل الشبكة نفسها
    // لو الـindex.html اللي بيتقدّم دلوقتي فيه رقم الإصدار الجديد — مفيش reload على أمل.
    let shellProbeTimer = 0;
    const shellServesRelease = async release => {
        if (!release) return false;
        try {
            const response = await fetch(`index.html?probe=${Date.now()}`, { cache: 'no-store' });
            if (!response.ok) return false;
            const shell = await response.text();
            return shell.includes(release);
        } catch (error) {
            return false;
        }
    };
    const scheduleShellProbe = () => {
        if (shellProbeTimer) return;
        shellProbeTimer = setTimeout(() => { shellProbeTimer = 0; applyPendingUpdate(); }, 60 * 1000);
    };

    let applyScheduled = false;
    let retryTimer = 0;
    const applyPendingUpdate = () => {
        if (reloading || !updatePending || applyScheduled) return;
        // A reload the user already took is not asked for twice: while the host
        // still serves its cached shell the page comes back on the previous
        // release, so the attempt is retried on a backoff instead of prompting
        // again, and the tries stop once they are spent.
        if (pendingRelease && readReloadGuard() === pendingRelease) {
            // محاولة المستخدم اليدوية مش محسوبة على حد المحاولات التلقائية: هو اللي بيقرر
            // يعيد، والشريط بيقوله إن النسخة لسه بتوصل.
            if (!updateAccepted && readStoredNumber(RELOAD_TRIES_KEY) >= RELOAD_TRIES) {
                setUpdateBar(UPDATE_TEXT_READY);
                return;
            }
            const waited = Date.now() - readStoredNumber(RELOAD_AT_KEY);
            const delay = retryDelay(readStoredNumber(RELOAD_TRIES_KEY));
            if (waited < delay) {
                setUpdateBar(UPDATE_TEXT_READY);
                if (!retryTimer) {
                    retryTimer = setTimeout(() => { retryTimer = 0; applyPendingUpdate(); }, delay - waited);
                }
                return;
            }
        }
        // The line says a new release is ready the moment it is known, and stays
        // until the user takes it.
        const snapshot = noteSessionState(sessionSnapshot());
        const sessionEnded = Boolean(sessionSeenThisLoad && snapshot && !snapshot.hasSession && !snapshot.authLoading);
        if (sessionEnded) {
            // الشغل اللي كان مفتوح خلص لوحده من غير طلب: الشريط بيفضل ظاهر بيقول
            // الحقيقة، ومفيش reload تلقائي — الزرار بقى «سجّل دخول» والقرار للمستخدم.
            setUpdateBar(UPDATE_TEXT_SESSION_ENDED);
            setUpdateButtonLabel('سجّل دخول');
            return;
        }
        setUpdateBar(UPDATE_TEXT_READY);
        setUpdateButtonLabel('حدّث الآن');
        // Nothing is ever cut off: a save still in flight, a form with something
        // in it or unsaved typing hold the reload back until it all lands.
        if (appIsBusy()) return;
        // On a working screen the reload waits for the user; the sign-in screen
        // has nothing to lose and takes it on its own.
        if (!updateAccepted && !canReloadForUpdate()) return;
        applyScheduled = true;
        setTimeout(async () => {
            applyScheduled = false;
            if (reloading || !updatePending) return;
            if (appIsBusy()) return;
            if (!updateAccepted && !canReloadForUpdate()) return;
            // الشيل الجديد لازم يكون بيوصل من الشبكة فعلًا قبل ما نعيد التحميل —
            // لكن ده خاص بتحديث عرفناه من version.json. تحديث الـworker نفسه
            // (controllerchange) بيوصل بعد ما الـworker الجديد ياخد مكان القديم،
            // فمفيش شيل على الشبكة نستناه.
            if (pendingRelease) {
                const shellReady = await shellServesRelease(pendingRelease);
                if (reloading || !updatePending) return;
                if (!shellReady) {
                    // النسخة لسه بتوصل: الشريط بيفضل ظاهر بيقول الحقيقة، والمستخدم يقدر يعيد.
                    setUpdateBar(updateAccepted ? UPDATE_TEXT_WAITING : UPDATE_TEXT_READY);
                    scheduleShellProbe();
                    return;
                }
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
                if (!deployed) return;
                if (deployed === current) {
                    // This page is on the deployed release; earlier retries are spent.
                    clearReloadAttempts();
                    return;
                }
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
    // التسجيل بيتأجل لحدث load عن قصد: الـinstall بيحمّل الـAPP_SHELL كله (١.٦ ميجا)
    // بـcache:'reload'، ولو بدأ مع أول ثانية بياخد عرض النطاق من الصور والخطوط
    // اللي أول رسم محتاجها. نفس التثبيت، بس بعد ما الصفحة تخلص تحميل.
    const registerAfterLoad = () => {
        if (document.readyState === 'complete') refreshWorker();
        else window.addEventListener('load', () => refreshWorker(), { once: true });
    };
    registerAfterLoad();
    checkRelease();
    announceCompletedUpdate();
    window.addEventListener('pageshow', () => { refreshWorker(); checkRelease(); applyPendingUpdate(); });
    window.addEventListener('focus', () => { refreshWorker(); checkRelease(); applyPendingUpdate(); });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') { refreshWorker(); checkRelease(); }
    });
    // Installed PWAs can stay open for days without a navigation, which is
    // the only other moment the browser checks for a new worker.
    // One minute: the host's cache holds a release for up to ten minutes, so the
    // check is what decides how long the user keeps seeing the previous one, and
    // it is a single tiny JSON request.
    setInterval(() => {
        if (document.visibilityState === 'visible') { refreshWorker(); checkRelease(); }
    }, 60 * 1000);
    // A dialog can close, or a field be cleared, between the checks above;
    // retry the waiting reload without user action.
    setInterval(() => {
        noteSessionState(sessionSnapshot());
        if (updatePending) applyPendingUpdate();
    }, 5000);
})();
