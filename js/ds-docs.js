// @ts-check
/* سلوك صفحة توثيق الـ Design System: مبدّل الوضع، فتح/قفل المودال التجريبي،
   مثال التأكيد، وتحديث إطارات المقاسات لما الوضع يتغيّر. */
(function () {
    'use strict';
    const doc = document;
    const params = new URLSearchParams(location.search);
    const STORE = 'manzil-ds-theme';

    function readStored() {
        try { return localStorage.getItem(STORE); } catch { return null; }
    }
    function store(theme) {
        try { localStorage.setItem(STORE, theme); } catch { /* private mode */ }
    }

    function applyTheme(theme) {
        const next = theme === 'light' ? 'light' : 'dark';
        doc.documentElement.setAttribute('data-theme', next);
        const label = doc.getElementById('dsThemeToggleLabel');
        const icon = doc.querySelector('#dsThemeToggle i');
        if (label) label.textContent = next === 'light' ? 'الوضع الليلي' : 'الوضع النهاري';
        if (icon) icon.className = next === 'light' ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
        doc.querySelectorAll('.ds-frame iframe').forEach(frame => {
            const width = new URL(frame.getAttribute('src') || '', location.href).searchParams.get('w');
            frame.setAttribute('src', 'design-system-preview.html?w=' + width + '&theme=' + next);
        });
    }

    const initial = params.get('theme') || readStored() || 'dark';
    applyTheme(initial);

    /* ارتفاع الهيدر الثابت: بيتقاس مرة عند التحميل وكل مرة المقاس يتغيّر،
       عشان scroll-margin-top بتاع الأقسام يفضل مظبوط على الموبايل واللابتوب. */
    function syncBarHeight() {
        const bar = doc.querySelector('.ds-docs__bar');
        if (bar) doc.body.style.setProperty('--ds-docs-bar-h', bar.offsetHeight + 'px');
    }
    syncBarHeight();
    window.addEventListener('resize', syncBarHeight);

    const toggle = doc.getElementById('dsThemeToggle');
    if (toggle) {
        toggle.addEventListener('click', () => {
            const next = doc.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
            applyTheme(next);
            store(next);
        });
    }

    /* ---------------- المودال التجريبي ---------------- */
    let returnFocus = null;

    function openModal(id) {
        const modal = doc.getElementById(id);
        if (!modal) return;
        returnFocus = doc.activeElement;
        modal.removeAttribute('hidden');
        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');
        const first = /** @type {HTMLElement | null} */ (modal.querySelector('input, button'));
        if (first) first.focus();
    }

    function closeModal(id) {
        const modal = doc.getElementById(id);
        if (!modal) return;
        modal.classList.remove('is-open');
        modal.setAttribute('hidden', '');
        modal.setAttribute('aria-hidden', 'true');
        if (returnFocus && typeof returnFocus.focus === 'function') returnFocus.focus();
        returnFocus = null;
    }

    doc.addEventListener('click', (event) => {
        const switchBtn = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target).closest('.ds-viewswitch__btn'));
        if (switchBtn) {
            const group = switchBtn.parentElement;
            if (group) group.querySelectorAll('.ds-viewswitch__btn').forEach(btn => btn.setAttribute('aria-pressed', String(btn === switchBtn)));
            return;
        }
        const closer = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target).closest('[data-ds-close]'));
        if (closer) { closeModal(closer.getAttribute('data-ds-close') || ''); return; }
        const opener = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target).closest('[data-ds-demo]'));
        if (!opener) return;
        const kind = opener.getAttribute('data-ds-demo');
        if (kind === 'modal') openModal('dsDemoModal');
        if (kind === 'confirm') openConfirmDemo();
    });

    doc.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        ['dsDemoModal', 'dsConfirmDemo'].forEach(id => {
            const modal = doc.getElementById(id);
            if (modal && modal.classList.contains('is-open')) closeModal(id);
        });
    });

    /* حفظ تجريبي: بيوري حالة التحميل على الزر ثم نجاح */
    const save = doc.getElementById('dsDemoSave');
    if (save) {
        save.addEventListener('click', () => {
            DS.busy(save, () => new Promise(resolve => setTimeout(resolve, 900))).then(() => {
                closeModal('dsDemoModal');
                const host = doc.querySelector('[data-ds-demo="modal"]');
                if (!host || !host.parentElement) return;
                let alert = doc.getElementById('dsDemoSavedAlert');
                if (!alert) {
                    alert = doc.createElement('div');
                    alert.id = 'dsDemoSavedAlert';
                    alert.className = 'ds-alert ds-alert--success';
                    alert.setAttribute('role', 'status');
                    alert.innerHTML = '<i class="fa-solid fa-circle-check ds-alert__icon" aria-hidden="true"></i><span>اتحفظ التحصيل (مثال توضيحي).</span>';
                    host.parentElement.appendChild(alert);
                }
                setTimeout(() => alert && alert.remove(), 4000);
            });
        });
    }

    /* ---------------- مثال التأكيد ---------------- */
    function openConfirmDemo() {
        if (doc.getElementById('dsConfirmDemo')) { openModal('dsConfirmDemo'); return; }
        const modal = doc.createElement('div');
        modal.id = 'dsConfirmDemo';
        modal.className = 'ds-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'dsConfirmDemoTitle');
        modal.innerHTML = ''
            + '<div class="ds-modal__panel">'
            + '  <div class="ds-modal__head">'
            + '    <h3 class="ds-modal__title" id="dsConfirmDemoTitle">تأكيد الحذف</h3>'
            + '    <button type="button" class="ds-modal__close" data-ds-close="dsConfirmDemo" aria-label="إغلاق"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>'
            + '  </div>'
            + '  <div class="ds-modal__body">'
            + '    <p class="ds-confirm__message">سيتم حذف تحصيل ٢٠٠٫٠٠ ج.م لشقة ٣ نهائيًا من السجلات والتقارير، ولا يمكن التراجع عن هذا الإجراء.</p>'
            + '  </div>'
            + '  <div class="ds-modal__foot">'
            + '    <button type="button" class="ds-btn ds-btn--ghost" data-ds-close="dsConfirmDemo">رجوع</button>'
            + '    <button type="button" class="ds-btn ds-btn--danger" id="dsConfirmDemoAccept">حذف نهائي</button>'
            + '  </div>'
            + '</div>';
        doc.body.appendChild(modal);
        const accept = /** @type {HTMLElement | null} */ (modal.querySelector('#dsConfirmDemoAccept'));
        if (accept) accept.addEventListener('click', () => DS.busy(accept, () => new Promise(resolve => setTimeout(resolve, 700))).then(() => closeModal('dsConfirmDemo')));
        openModal('dsConfirmDemo');
    }
})();
