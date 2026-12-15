// @ts-check
const SETTINGS_TABS = ['building','payments','subscriptions','appearance','backup','receipts','reminders','notifications','account','security','abdo'];
function updateSettingsMessageCounter(inputId, counterId, maxLength) {
    const input = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById(inputId));
    const counter = /** @type {HTMLElement | null} */ (document.getElementById(counterId));
    if (!input || !counter) return;
    const length = String(input.value || '').length;
    counter.textContent = `${typeof fmtNum === 'function' ? fmtNum(length) : length} / ${typeof fmtNum === 'function' ? fmtNum(maxLength) : maxLength} حرف`;
    counter.classList.toggle('is-near-limit', length >= Math.ceil(maxLength * 0.9));
    counter.classList.toggle('is-at-limit', length >= maxLength);
}

function renderReceiptPreview() {
    const input = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById('settingsReceiptThankYou'));
    const preview = /** @type {HTMLElement | null} */ (document.getElementById('settingsReceiptPreview'));
    updateSettingsMessageCounter('settingsReceiptThankYou', 'settingsReceiptCharacterCount', 180);
    if (!preview) return;
    const thankYou = String(input?.value || '').trim() || DEFAULT_RECEIPT_THANK_YOU;
    // المعاينة بتتولّد من نفس دالة الرسالة الحقيقية، فمستحيل تعرض حاجة غير اللي المالك بيستلمها.
    const sampleResident = { id: 'receipt-preview', name: 'أحمد', apartmentNumber: '12', phone: '' };
    const samplePayment = {
        id: 'receipt-preview', residentId: 'receipt-preview', amount: 500, month: 'نوفمبر 2026',
        date: '2026-11-04', paymentMethod: 'cash', purposeCode: 'subscription', cashAccountCode: 'main', notes: ''
    };
    preview.textContent = composeIncomeReceiptMessage(sampleResident, samplePayment, [samplePayment], {
        reference: 'SAMPLE-001', thankYou
    });
}
function renderReminderPreview() {
    const input = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById('settingsReminderTemplate'));
    const preview = /** @type {HTMLElement | null} */ (document.getElementById('settingsReminderPreview'));
    updateSettingsMessageCounter('settingsReminderTemplate', 'settingsReminderCharacterCount', 500);
    if (!preview) return;
    const template = String(input?.value || '').trim() || (typeof getDefaultReminderTemplate === 'function' ? getDefaultReminderTemplate() : DEFAULT_REMINDER_TEMPLATE);
    preview.textContent = renderReminderTemplate(template, {
        name: 'أحمد', building: state.buildingName || 'عمارة النور',
        apartment: '12', month: 'نوفمبر 2026', amount: '1,250',
        count: 3, count_label: '٣ شهور', days: '45', duration: '45 يومًا',
        months: 'سبتمبر 2026، أكتوبر 2026، نوفمبر 2026'
    });
}
function resetReceiptTemplate() {
    const input = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById('settingsReceiptThankYou'));
    if (!input) return;
    input.value = '';
    renderReceiptPreview();
}

function resetReminderTemplate() {
    const input = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById('settingsReminderTemplate'));
    if (!input) return;
    input.value = '';
    renderReminderPreview();
}

function insertReminderVariable(variable) {
    const input = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById('settingsReminderTemplate'));
    if (!input || !variable) return;
    const value = String(input.value || '');
    const start = Number.isInteger(input.selectionStart) ? /** @type {number} */ (input.selectionStart) : value.length;
    const end = Number.isInteger(input.selectionEnd) ? /** @type {number} */ (input.selectionEnd) : start;
    input.value = (value.slice(0, start) + variable + value.slice(end)).slice(0, 500);
    const caret = Math.min(start + String(variable).length, 500);
    input.focus?.();
    try { input.setSelectionRange?.(caret, caret); } catch (error) { /* selection unsupported */ }
    renderReminderPreview();
}

const SETTINGS_THEME_NAMES = { dark:'ليلي', light:'نهاري' };
const SETTINGS_SECTION_ICONS = {
    building:'fa-building', payments:'fa-wallet', subscriptions:'fa-calendar-check',
    appearance:'fa-palette', backup:'fa-cloud-arrow-up', receipts:'fa-receipt',
    reminders:'fa-bell', account:'fa-user-shield', abdo:'fa-user-tie'
};

function syncSettingsWorkspace(tab) {
    const activeTab = SETTINGS_TABS.includes(tab) ? tab : null;
    document.querySelectorAll('[data-settings-nav]').forEach(item => {
        const el = /** @type {HTMLElement} */ (item);
        const active = el.dataset.settingsNav === (activeTab || 'overview');
        el.classList.toggle('is-active', active);
        if (active) el.setAttribute('aria-current', 'page');
        else el.removeAttribute('aria-current');
    });
    document.querySelectorAll('.settings-card[aria-controls]').forEach(card => {
        card.classList.toggle('is-active', card.getAttribute('aria-controls') === 'settings-panel-' + activeTab);
    });
    const layout = /** @type {HTMLElement | null} */ (document.getElementById('settingsLayout'));
    if (layout) layout.dataset.settingsView = activeTab ? 'section' : 'overview';
    const toolbarIcon = /** @type {HTMLElement | null} */ (document.getElementById('settingsCurrentSectionIcon'));
    if (toolbarIcon) toolbarIcon.innerHTML = `<i class="fa-solid ${SETTINGS_SECTION_ICONS[activeTab] || 'fa-sliders'}" aria-hidden="true"></i>`;
}

/** بعد ما بيانات المبنى توصل والنافذة مفتوحة: نملأ الحقول اللي فضلت فاضية ونعيد رسم
    اسم العمارة والأرقام، عشان ما تفضلش على «عمارة بدون اسم» والهيدر بيقول الاسم الصحيح. */
function refreshOpenSettingsSurfaces() {
    const modal = document.getElementById('settingsModal');
    if (!modal || modal.classList.contains('hidden')) return;
    const fillIfEmpty = (id, value) => {
        const field = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
        if (!field || String(field.value || '').trim() !== '') return;
        if (value === '' || value === null || typeof value === 'undefined') return;
        field.value = String(value);
    };
    fillIfEmpty('settingsBuildingName', state.buildingName);
    fillIfEmpty('settingsManagerPhone', state.managerPhone);
    fillIfEmpty('settingsBuildingCity', state.buildingCity);
    fillIfEmpty('settingsDefaultSub', state.defaultSubscription || '');
    fillIfEmpty('settingsStartingBalance', state.startingBalance ?? '');
    renderSettingsWorkspaceSummary();
    renderSettingsBuildingLive();
}

function renderSettingsWorkspaceSummary() {
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const floors = Math.max(0, Number(state.floorCount) || 0);
    const perFloor = Math.max(0, Number(state.apartmentsPerFloor) || 0);
    const apartments = residents.length || floors * perFloor;
    const methods = Object.values(normalizePaymentSettings(state.paymentSettings))
        .filter(method => method.enabled).length;
    const setText = (id, value) => {
        const node = document.getElementById(id);
        if (node) node.textContent = value;
    };
    setText('settingsSidebarBuilding', String(state.buildingName || '').trim() || 'عمارة بدون اسم');
    setText('settingsSidebarManager', (typeof storableManagerName === 'function' ? storableManagerName(state.managerName) : String(state.managerName || '').trim()) || 'لم يُحدَّد المدير');
    setText('settingsSidebarFloors', floors ? arabicCount(floors, FLOOR_FORMS) : '—');
    setText('settingsSidebarApartments', apartments ? arabicCount(apartments, APARTMENT_FORMS) : '—');
    setText('settingsOverviewFloors', floors || '—');
    setText('settingsOverviewApartments', apartments || '—');
    setText('settingsOverviewMethods', methods || '—');
}

/** سطح المكتب: الشريط الجانبي هو التنقل الوحيد، فشاشة «كل الأقسام» مكررة.
    الإعدادات بتفتح على أول قسم (بيانات العمارة) مباشرة. */
function settingsOpensDirectlyToSection() {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        && window.matchMedia('(min-width: 901px)').matches;
}
function showSettingsOverview() {
    if (settingsOpensDirectlyToSection()) { switchSettingsTab('building'); return; }
    document.getElementById('settingsOverview')?.classList.remove('hidden');
    document.getElementById('settingsSectionToolbar')?.classList.add('hidden');
    document.querySelectorAll('.settings-panel').forEach(panel => panel.classList.add('hidden'));
    document.getElementById('settingsSaveButton')?.classList.add('hidden');
    document.querySelector('.settings-footer')?.classList.add('settings-footer-overview');
    document.getElementById('settingsModalTitle').innerHTML = '<i class="fa-solid fa-gear ml-2"></i> الإعدادات';
    syncSettingsWorkspace(null);
}
/** Phones: a section's sub-blocks become an accordion (first one open) so the screen stays short. */
function setupSettingsAccordion(tab) {
    const panel = document.getElementById('settings-panel-' + tab);
    if (!panel || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const blocks = /** @type {HTMLElement[]} */ ([...panel.querySelectorAll('.settings-subsection, .settings-payment-card, .settings-info-card, .settings-preview-card, .settings-subscription-summary, .settings-brand-preview')]);
    if (blocks.length < 2 || panel.dataset.accordionReady === 'true') return;
    panel.dataset.accordionReady = 'true';
    blocks.forEach((block, index) => {
        const head = /** @type {HTMLElement | null} */ (block.querySelector(':scope > .settings-subsection-heading, :scope > .settings-method-head, :scope > .settings-info-card-title, :scope > .settings-preview-head, :scope > .settings-subscription-summary-title, :scope > .settings-brand-preview-heading'));
        if (!head) return;
        head.setAttribute('role', 'button');
        head.setAttribute('tabindex', '0');
        const set = open => {
            block.classList.toggle('is-folded', !open);
            head.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
        const phone = () => window.matchMedia('(max-width: 639.98px)').matches;
        set(block === blocks.find(item => item.matches('.settings-subsection, .settings-payment-card')) || !phone());
        // التركيز باللمس يفتح القسم قبل وصول click؛ فلا نطويه مرة أخرى في نفس النقرة.
        let openedByFocus = false;
        const toggle = () => {
            if (!phone()) return;
            if (openedByFocus) { openedByFocus = false; return; }
            set(block.classList.contains('is-folded'));
        };
        head.addEventListener('click', toggle);
        head.addEventListener('keydown', event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            toggle();
        });
        block.addEventListener('focusin', () => {
            if (block.classList.contains('is-folded')) { set(true); openedByFocus = true; }
        });
    });
}

function switchSettingsTab(tab) {
    if (!SETTINGS_TABS.includes(tab)) return;
    document.getElementById('settingsOverview')?.classList.add('hidden');
    document.getElementById('settingsSectionToolbar')?.classList.remove('hidden');
    // تاب «عم عبده» وتاب «الحساب والصلاحيات» مافيهمش أي حقل بيتحفظ، فزر الحفظ بيتشال فيهم.
    document.getElementById('settingsSaveButton')?.classList.toggle('hidden', tab === 'abdo' || tab === 'account' || tab === 'security');
    document.querySelector('.settings-footer')?.classList.remove('settings-footer-overview');
    const titles = {
        building: 'بيانات العمارة', payments: 'طرق التحصيل', subscriptions: 'الاشتراكات',
        appearance: 'المظهر والثيمات', backup: 'النسخ الاحتياطي', receipts: 'الإيصالات',
        reminders: 'التذكيرات', notifications: 'الإشعارات', account: 'الحساب والصلاحيات', security: 'الأمان', abdo: 'عم عبده'
    };
    if (tab === 'backup') loadSettingsBackupSummary();
    if (tab === 'account') renderSettingsOwnerAccess();
    if (tab === 'security') window.manzilMfa?.renderSettings();
    if (tab === 'notifications') loadNotificationPreferences();
    const title = titles[tab];
    const titleNode = document.getElementById('settingsCurrentSectionTitle');
    if (titleNode) titleNode.textContent = title;
    SETTINGS_TABS.forEach(name => {
        document.getElementById('settings-panel-' + name)?.classList.toggle('hidden', name !== tab);
    });
    syncSettingsWorkspace(tab);
    setupSettingsAccordion(tab);
    document.getElementById('settings-content')?.scrollTo?.({ top: 0, behavior: 'auto' });
}

/** من مقدمة عم عبده: يقفل المحادثة ويفتح الإعدادات على صفحة «عم عبده» اللي فيها نفس المحتوى. */
function openAbdoSettingsFromAssistant() {
    if (typeof closeModal === 'function') closeModal('assistantModal');
    if (typeof openSettingsModal === 'function') openSettingsModal();
    if (typeof switchSettingsTab === 'function') switchSettingsTab('abdo');
}

/** «إعادة المقدمة»: the self-introduction shows again the next time the chat opens. */
function resetAssistantIntroFromSettings() {
    if (typeof resetAssistantIntro !== 'function') return;
    resetAssistantIntro();
    if (typeof toast === 'function') toast('تمام، مقدمة عم عبده هتظهر تاني أول ما تفتح المحادثة.');
}

/** «مسح المحادثة»: the same reset the assistant's own «محادثة جديدة» button runs. */
function resetAssistantChatFromSettings() {
    if (typeof resetAssistantChat !== 'function') return;
    resetAssistantChat();
    if (typeof toast === 'function') toast('تم مسح محادثة عم عبده.');
}

function handleSettingsTabKeydown(event) {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    const items = [...document.querySelectorAll('[data-settings-nav]')];
    const current = /** @type {HTMLElement | null} */ (document.activeElement?.closest?.('[data-settings-nav]'));
    const currentIndex = items.indexOf(current);
    if (currentIndex < 0) return;
    event.preventDefault();
    const nextIndex = event.key === 'Home'
        ? 0
        : event.key === 'End'
            ? items.length - 1
            : (currentIndex + (event.key === 'ArrowLeft' ? 1 : -1) + items.length) % items.length;
    const next = /** @type {HTMLElement} */ (items[nextIndex]);
    const nextTab = next.dataset.settingsNav;
    if (nextTab === 'overview') showSettingsOverview();
    else switchSettingsTab(nextTab);
    next.focus();
}
function updateThemeSelection() {
    const theme = state.currentTheme === 'light' ? 'light' : 'dark';
    document.querySelectorAll('[data-theme-option]').forEach(button => {
        const el = /** @type {HTMLElement} */ (button);
        const active = el.dataset.themeOption === theme;
        el.classList.toggle('active', active);
        el.setAttribute('aria-pressed', String(active));
    });
    const label = document.getElementById('settingsCurrentTheme');
    if (label) label.textContent = SETTINGS_THEME_NAMES[theme];
    const pill = document.getElementById('settingsCurrentThemePill');
    if (pill) pill.textContent = SETTINGS_THEME_NAMES[theme];
}

function renderSettingsOwnerAccess() {
    const container = document.getElementById('settingsOwnerAccessList');
    if (!container) return;
    const summary = document.getElementById('settingsOwnerAccessSummary');
    const search = document.getElementById('settingsOwnerAccessSearch');
    const residents = [...(state.residents || [])].sort((a, b) =>
        String(a.apartmentNumber || '').localeCompare(String(b.apartmentNumber || ''), 'ar', { numeric: true })
    );
    const linkedCount = residents.filter(resident => Boolean(resident.userId)).length;
    const needsAccountCount = residents.filter(resident => !resident.userId && Boolean(String(resident.phone || '').trim())).length;
    const missingPhoneCount = residents.filter(resident => !String(resident.phone || '').trim()).length;
    // مالك واحد بأكتر من شقة: الحساب الواحد بيظهر على كل شقة من شققه، وكل شقة تفضل صف لوحده.
    const unitsByOwner = new Map();
    residents.forEach(resident => {
        if (!resident.userId) return;
        const units = unitsByOwner.get(resident.userId) || [];
        units.push(String(resident.apartmentNumber || '').trim());
        unitsByOwner.set(resident.userId, units);
    });
    if (summary) {
        summary.textContent = `${arabicCount(residents.length, APARTMENT_FORMS)} · ${arabicCount(linkedCount, { zero: 'لا حسابات مرتبطة', one: 'حساب مرتبط', two: 'حسابان مرتبطان', few: 'حسابات مرتبطة', many: 'حسابًا مرتبطًا' })} · ${fmtNum(needsAccountCount)} بحاجة لإنشاء حساب · ${fmtNum(missingPhoneCount)} بدون هاتف`;
    }
    // أرقام عربي-هندي زي سطر الملخص فوق القايمة (نفس قاعدة العرض في التطبيق)
    const setStat = (id, value) => {
        const node = document.getElementById(id);
        if (node) node.textContent = fmtNum(value);
    };
    setStat('settingsOwnerStatTotal', residents.length);
    setStat('settingsOwnerStatLinked', linkedCount);
    setStat('settingsOwnerStatPending', needsAccountCount);
    setStat('settingsOwnerStatMissing', missingPhoneCount);
    if (!residents.length) {
        container.innerHTML = '<div class="ds-state ds-state--inline"><span class="ds-state__icon"><i class="fa-solid fa-building-circle-exclamation" aria-hidden="true"></i></span><p class="ds-state__text">أضف الشقق أولًا لعرض حسابات الملاك.</p></div>';
        return;
    }
    const normalize = value => String(value || '').toLocaleLowerCase('ar')
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '').trim();
    const searchInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsOwnerAccessSearch'));
    const query = normalize(searchInput?.value);
    const filtered = residents.filter(resident => [
        resident.name, resident.apartmentNumber, resident.phone,
        resident.userId ? 'حساب مرتبط' : resident.phone ? 'لم ينشأ حساب' : 'بدون هاتف',
        'حساب مشترك'
    ].some(value => normalize(value).includes(query)));
    if (!filtered.length) {
        container.innerHTML = '<div class="ds-state ds-state--inline"><span class="ds-state__icon"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i></span><p class="ds-state__text">لا توجد نتائج مطابقة للبحث.</p></div>';
        return;
    }
    container.innerHTML = filtered.map(resident => {
        const linked = Boolean(resident.userId);
        const hasPhone = Boolean(String(resident.phone || '').trim());
        const thisUnit = String(resident.apartmentNumber || '').trim();
        const otherUnits = linked
            ? (unitsByOwner.get(resident.userId) || []).filter(unit => unit && unit !== thisUnit)
            : [];
        const sharedAccount = !linked && typeof findOwnerAccountForResident === 'function'
            ? findOwnerAccountForResident(resident, residents)
            : null;
        const status = linked
            ? (otherUnits.length ? `حساب مرتبط · بيشارك الحساب مع ${otherUnits.map(unit => (typeof formatApartmentLabelArabic === 'function' ? formatApartmentLabelArabic(unit) : formatApartmentLabel(unit))).join('، ')}` : 'حساب مرتبط')
            : hasPhone ? 'لم يُنشأ حساب' : 'لا يوجد رقم جوال';
        const statusClass = linked ? 'text-emerald-500' : hasPhone ? 'text-amber-500' : 'text-slate-500';
        const provisionLabel = linked
            ? 'إعادة إصدار رمز دخول مؤقت'
            : sharedAccount ? 'ربط بحساب المالك الموجود' : 'إنشاء حساب المالك';
        const provisionButton = hasPhone
            ? `<button type="button" class="settings-owner-action" data-on="click" data-action="provisionOwnerAccess" data-args='${esc(JSON.stringify([String(resident.id)]))}'>${provisionLabel}</button>`
            : '';
        return `<article class="settings-owner-row">
            <div class="min-w-0"><b>${esc((typeof formatApartmentLabelArabic === 'function' ? formatApartmentLabelArabic(resident.apartmentNumber) : 'شقة ' + String(resident.apartmentNumber ?? '')))} · ${esc(resident.name || '—')}</b>
                <p class="text-xs text-slate-500" dir="auto">${esc(resident.phone || '—')}</p>
                <p class="text-xs font-bold ${statusClass}">${esc(status)}</p>
            </div>
            <div class="settings-owner-actions">${provisionButton}
                <button type="button" class="settings-owner-action secondary" data-on="click" data-action="editResident" data-args='${esc(JSON.stringify([String(resident.id)]))}'>تعديل الشقة</button>
            </div>
        </article>`;
    }).join('');
}

function syncPaymentMethodDetails() {
    const methods = [
        { toggle: 'settingsPaymentWalletEnabled', details: 'settingsWalletDetails' },
        { toggle: 'settingsPaymentInstapayEnabled', details: 'settingsInstapayDetails' },
        { toggle: 'settingsPaymentBankEnabled', details: 'settingsBankDetails' },
        { toggle: 'settingsPaymentCashEnabled', details: null }
    ];
    let enabledCount = 0;
    methods.forEach(({ toggle: toggleId, details: detailsId }) => {
        const toggle = /** @type {HTMLInputElement | null} */ (document.getElementById(toggleId));
        if (!toggle) return;
        const enabled = toggle.checked;
        if (enabled) enabledCount += 1;
        const details = detailsId ? /** @type {HTMLElement | null} */ (document.getElementById(detailsId)) : null;
        if (details) {
            details.hidden = !enabled;
            details.classList.toggle('hidden', !enabled);
            details.setAttribute('aria-hidden', String(!enabled));
            toggle.setAttribute('aria-expanded', String(enabled));
            details.querySelectorAll('input, select, textarea').forEach(field => {
                const el = /** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} */ (field);
                el.disabled = !enabled;
            });
        }
        toggle.onchange = syncPaymentMethodDetails;
        const card = toggle.closest('.settings-payment-card');
        card?.classList.toggle('is-disabled', !enabled);
        const status = card?.querySelector('[data-method-status]');
        if (status) {
            const statusEl = /** @type {HTMLElement} */ (status);
            statusEl.textContent = enabled ? 'مفعّلة' : 'متوقفة';
            statusEl.classList.toggle('is-off', !enabled);
        }
    });
    const count = /** @type {HTMLElement | null} */ (document.getElementById('settingsPaymentSummaryCount'));
    if (count) count.textContent = enabledMethodsLabel(enabledCount);
}

/** عدد وسائل الدفع المفعّلة بصيغة عربية سليمة: 0، واحدة، اثنتان، 3-10 جمع، 11+ مفرد. */
function enabledMethodsLabel(n) {
    return arabicCount(n, { zero: 'لا توجد طرق مفعّلة', one: 'طريقة واحدة مفعّلة', two: 'طريقتان مفعّلتان', few: 'طرق مفعّلة', many: 'طريقة مفعّلة' });
}

/**
 * Apartments whose data needs a look: current subscription price is zero, or no accounting start date was ever set.
 * Display only. Nothing here edits a resident or a number.
 * @returns {{ zeroPrice: string[], noStart: string[] }}
 */
function getSubscriptionReviewLists() {
    // A suspended («معلّقة») apartment is out of billing on purpose: it is not a data problem to review.
    const residents = (Array.isArray(state.residents) ? state.residents : [])
        .filter(resident => !(typeof isResidentBillingSuspendedNow === 'function' && isResidentBillingSuspendedNow(resident)));
    const label = resident => (typeof formatApartmentLabelArabic === 'function' ? formatApartmentLabelArabic(resident.apartmentNumber) : formatApartmentLabel(resident.apartmentNumber));
    const byLabel = (a, b) => a.localeCompare(b, 'ar', { numeric: true });
    const zeroPrice = residents.filter(resident => (Number(getCurrentSubscriptionAmount(resident)) || 0) === 0).map(label).sort(byLabel);
    const noStart = residents.filter(resident => !normalizeBillingStartMonth(resident.billingStartMonth)).map(label).sort(byLabel);
    return { zeroPrice, noStart };
}

function renderSubscriptionReviewList() {
    const body = document.getElementById('settingsSubscriptionReviewBody');
    const card = document.getElementById('settingsSubscriptionReviewCard');
    if (!body) return;
    const { zeroPrice, noStart } = getSubscriptionReviewLists();
    const section = (title, hint, items) => items.length
        ? `<p><b>${esc(title)} (${fmtNum(items.length)}):</b> ${items.map(esc).join('، ')}</p><p class="text-xs">${esc(hint)}</p>`
        : '';
    const html = [
        section('اشتراك الشقة صفر', 'لن يُحتسب عليها مستحق شهري. راجع سعر الاشتراك من تاريخ الاشتراك لكل شقة.', zeroPrice),
        section('بدون تاريخ بدء محاسبة', 'يُستخدم تاريخ إضافة الشقة بدلًا منه. حدّد شهر بدء المحاسبة لتثبيت المستحقات.', noStart)
    ].join('');
    body.innerHTML = html || '<p>لا توجد شقق تحتاج مراجعة.</p>';
    if (card) card.setAttribute('data-needs-review', html ? 'true' : 'false');
}

/**
 * نص بداية التأخير لازم يطابق الحساب الحقيقي: المحرك بيبدأ التأخير في اليوم
 * (يوم الاستحقاق + السماح + 1) من نفس الشهر، ولو الشهر ملهوش اليوم ده التاريخ
 * بيتدحرج لأول الشهر التالي. فـ«مطلع الشهر التالي» مش دقيق غير لما اليوم > 31.
 * @param {number} overdueDay
 * @returns {string}
 */
function subscriptionOverdueStartLabel(overdueDay) {
    if (!overdueDay) return '—';
    if (overdueDay <= 28) return `من يوم ${settingsDayNumber(overdueDay)} من الشهر`;
    if (overdueDay > 31) return 'من مطلع الشهر التالي أو الذي بعده';
    return `من يوم ${settingsDayNumber(overdueDay)} من الشهر (أو من مطلع الشهر التالي في الشهور الأقصر)`;
}

/** رقم اليوم على الشاشة بالعربي-هندي (نفس fmtNum). الفallback بيخلي الدالة
    تتقرأ لوحدها في الاختبارات من غير باقي التطبيق. */
function settingsDayNumber(value) {
    if (typeof fmtNum === 'function') return fmtNum(value);
    return String(value).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
}

function renderSubscriptionRulePreview() {
    const preview = /** @type {HTMLElement | null} */ (document.getElementById('settingsSubscriptionRulePreview'));
    if (!preview) return;
    const dueDay = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsSubscriptionDueDay'))?.value);
    const graceDays = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsSubscriptionGraceDays'))?.value);
    const policy = /** @type {HTMLSelectElement | null} */ (document.getElementById('settingsPaymentAllocationPolicy'))?.value;
    const validDue = Number.isInteger(dueDay) && dueDay >= 1 && dueDay <= 28;
    const validGrace = Number.isInteger(graceDays) && graceDays >= 0 && graceDays <= 31;
    const dueLabel = validDue
        ? `يوم ${settingsDayNumber(dueDay)} من كل شهر`
        : 'لم يتم تحديد يوم الاستحقاق';
    const graceLabel = validGrace
        ? (graceDays === 0 ? 'بدون فترة سماح' : `${settingsDayNumber(graceDays)} يوم`)
        : 'فترة السماح غير صحيحة';
    const policyLabel = policy === 'selected_month_first'
        ? 'الشهر المحدد أولًا، ثم الشهور الأقدم'
        : 'الشهور الأقدم أولًا';
    preview.textContent = [
        `موعد الاستحقاق: ${dueLabel}`,
        `فترة السماح: ${graceLabel}`,
        `توزيع الدفعات: ${policyLabel}`,
        'يبدأ التأخير بعد انتهاء يوم الاستحقاق وفترة السماح.'
    ].join('\n');

    const setText = (id, text) => {
        const node = document.getElementById(id);
        if (node) node.textContent = text;
    };
    const overdueDay = validDue && validGrace ? dueDay + graceDays + 1 : 0;
    setText('settingsRuleDueValue', validDue ? `يوم ${settingsDayNumber(dueDay)} من الشهر` : '—');
    setText('settingsRuleGraceValue', validGrace
        ? (graceDays === 0 ? 'لا توجد مهلة إضافية' : `${settingsDayNumber(graceDays)} يوم بعد الاستحقاق`)
        : '—');
    setText('settingsRuleOverdueValue', subscriptionOverdueStartLabel(overdueDay));
    const example = document.getElementById('settingsRuleExample');
    if (example) {
        example.textContent = validDue && validGrace
            ? `مثال: اشتراك مستحق يوم ${settingsDayNumber(dueDay)} وفترة سماح ${settingsDayNumber(graceDays)} يوم يعني أن التأخير يُحتسب ${subscriptionOverdueStartLabel(overdueDay)}.`
            : 'سيظهر مثال محسوب عند إدخال المواعيد.';
    }
}

const BACKUP_MAX_AGE_HOURS = 30;

// Honest backup state from the server catalog: only a recent successful backup
// counts as healthy. A configured schedule alone proves nothing.
function backupFreshness(backups, now) {
    const list = Array.isArray(backups) ? backups : [];
    const times = list.map(item => new Date(item && item.created_at).getTime()).filter(Number.isFinite);
    if (!times.length) return { state: 'missing', hours: null, latest: null };
    const latest = Math.max(...times);
    const hours = ((now || new Date()).getTime() - latest) / 3600000;
    return { state: hours > BACKUP_MAX_AGE_HOURS ? 'stale' : 'ok', hours, latest: new Date(latest) };
}

function describeBackupAge(hours) {
    if (hours < 48) return 'قبل ' + Math.round(hours) + ' ساعة';
    return 'قبل ' + Math.floor(hours / 24) + ' يومًا';
}

function setSettingsBackupHealth(state) {
    const pill = document.getElementById('settingsBackupHealth');
    const text = document.getElementById('settingsBackupHealthText');
    if (pill) pill.setAttribute('data-state', state);
    if (text) {
        text.textContent = state === 'ok' ? 'آخر نسخة حديثة'
            : state === 'stale' ? 'النسخ متأخر'
            : state === 'missing' ? 'لا توجد نسخة'
            : 'تعذر التحقق الآن';
    }
}

async function loadSettingsBackupSummary() {
    const summary = document.getElementById('settingsBackupSummaryText');
    const meta = document.getElementById('settingsBackupSummaryMeta');
    if (!summary || typeof callBackupConsole !== 'function') return;
    if (typeof requireManager === 'function' && !requireManager()) return;
    summary.textContent = 'جارٍ التحقق من حالة النسخ على الخادم...';
    if (meta) meta.textContent = '';
    summary.removeAttribute('data-state');
    try {
        const data = await callBackupConsole({ action: 'list' });
        const backups = Array.isArray(data.backups) ? data.backups : [];
        const restoreRequests = Array.isArray(data.restoreRequests) ? data.restoreRequests : [];
        const backupRequests = Array.isArray(data.backupRequests) ? data.backupRequests : [];
        const pendingRestore = restoreRequests.some(item => ['queued', 'running'].includes(item.status));
        const pendingBackup = backupRequests.some(item => ['queued', 'dispatched'].includes(item.status));
        const freshness = backupFreshness(backups, new Date());
        setSettingsBackupHealth(freshness.state);
        summary.setAttribute('data-state', freshness.state);
        if (pendingRestore) {
            summary.textContent = 'توجد عملية استعادة قيد التنفيذ. لا تبدأ عملية أخرى حتى تنتهي.';
        } else if (freshness.state === 'missing') {
            summary.textContent = 'تحذير: لا توجد أي نسخة احتياطية مسجلة على الخادم.'
                + (pendingBackup ? ' طلب إنشاء نسخة قيد التنفيذ.' : ' افتح إدارة النسخ واضغط «إنشاء نسخة احتياطية الآن»، وبلّغ مسؤول النظام.');
        } else if (freshness.state === 'stale') {
            summary.textContent = 'تحذير: آخر نسخة ناجحة ' + describeBackupAge(freshness.hours)
                + ' (' + freshness.latest.toLocaleString('ar-EG') + '). النسخ اليومي لم يعمل في موعده.'
                + (pendingBackup ? ' طلب إنشاء نسخة قيد التنفيذ.' : ' افتح إدارة النسخ واضغط «إنشاء نسخة احتياطية الآن»، وبلّغ مسؤول النظام لو تكرر التأخر.');
        } else if (pendingBackup) {
            summary.textContent = 'طلب إنشاء نسخة احتياطية قيد التنفيذ.';
        } else {
            summary.textContent = 'آخر نسخة ناجحة: ' + freshness.latest.toLocaleString('ar-EG');
        }
        if (meta) meta.textContent = backups.length + ' نسخة متاحة للاستعادة أو التنزيل.'
            + (data.canDownload === true ? ' التنزيل الكامل متاح لهذا الحساب.' : ' التنزيل الكامل غير متاح لهذا الحساب.');
    } catch (error) {
        setSettingsBackupHealth('unknown');
        summary.setAttribute('data-state', 'unknown');
        summary.textContent = 'تعذر جلب حالة النسخ من الخادم (غالبًا مشكلة اتصال). هذا لا يعني أن النسخ متوقف. اضغط «تحديث» وأعد المحاولة، وإن استمر الخطأ افتح إدارة النسخ.';
        if (meta) meta.textContent = 'لم يتم الاعتماد على بيانات محلية قديمة في هذا الملخص.';
        console.error('Settings backup summary error:', error);
    }
}

function renderSettingsFloorStack(floors, apartmentsPerFloor, total) {
    const stack = document.getElementById('settingsFloorStack');
    if (!stack) return;
    if (!total) {
        stack.innerHTML = '';
        return;
    }
    const row = (label, count) => {
        const dots = Array.from({ length: Math.min(count, 12) }, () => '<i></i>').join('');
        return `<div class="settings-floor-row"><span class="settings-floor-label">${label}</span><span class="settings-floor-dots">${dots}</span></div>`;
    };
    const rows = [];
    if (floors <= 4) {
        for (let index = 1; index <= floors; index += 1) {
            rows.push(row(floorBandLabel(index), apartmentsPerFloor));
        }
    } else {
        rows.push(row(floorBandLabel(1), apartmentsPerFloor));
        rows.push(row(floorBandLabel(2), apartmentsPerFloor));
        rows.push(`<div class="settings-floor-row"><span class="settings-floor-label">…</span><span class="settings-floor-dots"><i></i><i></i><i></i></span></div>`);
        rows.push(row(floorBandLabel(floors - 1), apartmentsPerFloor));
        rows.push(row(floorBandLabel(floors), apartmentsPerFloor));
    }
    stack.innerHTML = rows.join('');
}

function renderSettingsBuildingLive() {
    const value = id => String(/** @type {HTMLInputElement | null} */ (document.getElementById(id))?.value ?? '').trim();
    const floors = Number(value('settingsFloorCount') || state.floorCount || 0);
    const perFloor = Number(value('settingsApartmentsPerFloor') || state.apartmentsPerFloor || 0);
    const residents = Array.isArray(state.residents) ? state.residents.length : 0;
    const total = Number.isInteger(floors) && Number.isInteger(perFloor) && floors > 0 && perFloor > 0
        ? floors * perFloor
        : (residents || Number(state.floorCount || 0) * Number(state.apartmentsPerFloor || 0));
    const setText = (id, text) => {
        const node = document.getElementById(id);
        if (node) node.textContent = text;
    };
    // Zero is a real value here (a building with no default subscription, or no starting balance),
    // so only a missing or unreadable amount falls back to the dash.
    const money = amount => {
        const number = Number(amount);
        if (!Number.isFinite(number) || number < 0) return '—';
        const formatted = typeof fmtNum === 'function' ? fmtNum(number) : String(number);
        return `${formatted} ج.م`;
    };
    setText('settingsLiveBuildingName', value('settingsBuildingName') || String(state.buildingName || '').trim() || 'عمارة بدون اسم');
    setText('settingsLiveManagerName', value('settingsManagerName') || (typeof storableManagerName === 'function' ? storableManagerName(state.managerName) : String(state.managerName || '').trim()) || 'لم يُحدَّد المدير');
    setText('settingsLiveFloors', floors > 0 ? floors : '—');
    setText('settingsLiveApartments', total > 0 ? total : '—');
    setText('settingsLiveSubscription', money(value('settingsDefaultSub') || state.defaultSubscription));
    setText('settingsLiveBalance', money(value('settingsStartingBalance') || state.startingBalance));
}

function renderBuildingLayoutPreview() {
    renderSettingsBuildingLive();
    const preview = /** @type {HTMLElement | null} */ (document.getElementById('settingsBuildingLayoutPreview'));
    if (!preview) return;
    const floors = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsFloorCount'))?.value || 0);
    const apartmentsPerFloor = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsApartmentsPerFloor'))?.value || 0);
    if (floors === 0 && apartmentsPerFloor === 0) {
        preview.textContent = 'حدد عدد الأدوار والشقق لعرض التوزيع.';
        renderSettingsFloorStack(0, 0, 0);
        return;
    }
    if (!Number.isInteger(floors) || !Number.isInteger(apartmentsPerFloor)
        || floors < 1 || floors > 100 || apartmentsPerFloor < 1 || apartmentsPerFloor > 100) {
        preview.textContent = 'أدخل عدد الأدوار وعدد الشقق معًا، من ١ إلى ١٠٠ لكل قيمة.';
        renderSettingsFloorStack(0, 0, 0);
        return;
    }
    const total = floors * apartmentsPerFloor;
    const lastStart = total - apartmentsPerFloor + 1;
    preview.textContent = [
        `عدد الأدوار: ${floors}`,
        `الشقق في كل دور: ${apartmentsPerFloor}`,
        `إجمالي الشقق: ${total}`,
        `الدور الأول: الشقق 1–${apartmentsPerFloor}`,
        `الدور الأخير: الشقق ${lastStart}–${total}`
    ].join('\n');
    renderSettingsFloorStack(floors, apartmentsPerFloor, total);
}

function openBackupFromSettings() {
    closeModal('settingsModal');
    openModal('backupModal');
}

// The release line records when the current build was installed on this
// device. The stamp is written once per release (see stampCurrentRelease), so
// "آخر تحديث" never moves to the last time the page happened to be opened.
const RELEASE_STAMP_KEY = 'manzil-release-stamp';
const RELEASE_LINE_TIMEZONE = (typeof APP_TIME_ZONE === 'string' && APP_TIME_ZONE) ? APP_TIME_ZONE : 'Africa/Cairo';
const RELEASE_LINE_FORMAT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: RELEASE_LINE_TIMEZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
});

function currentReleaseId() {
    return String(window.MANZIL_RELEASE || '').trim();
}

// الرقم اللي بيتعرض للمستخدم: v1.4.2. بصمة البناء (manzil-xxxxxxxxxx) تفضل للكاش والتقارير بس.
function currentVersionLabel() {
    const readable = String(window.MANZIL_VERSION || '').trim();
    if (readable) return 'v' + readable;
    return currentReleaseId();
}

function readReleaseStamp() {
    try {
        const stored = JSON.parse(localStorage.getItem(RELEASE_STAMP_KEY) || 'null');
        return stored && typeof stored === 'object' ? stored : null;
    } catch {
        return null;
    }
}

// Called at app start (js/app.js). It writes a timestamp only when the release
// id on this device is new, so the value is the install moment of that build.
function stampCurrentRelease(now = new Date()) {
    const release = currentReleaseId();
    if (!release) return null;
    const stored = readReleaseStamp();
    if (stored && stored.release === release && stored.installedAt) return stored;
    const stamp = { release, installedAt: new Date(now).toISOString() };
    try {
        localStorage.setItem(RELEASE_STAMP_KEY, JSON.stringify(stamp));
    } catch {
        // Private browsing can refuse storage; the line falls back to the clock.
    }
    return stamp;
}

// authVersionLabel-early: fill the login footer version even before the settings panel mounts.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('authVersionLabel');
    if (!el) return;
    const paint = () => { el.textContent = 'الإصدار ' + (currentVersionLabel() || '—'); };
    paint();
    if (!String(window.MANZIL_VERSION || '').trim()) {
        fetch('./version.json', { cache: 'no-store' }).then(r => r.json()).then(v => {
            if (v && v.version) { window.MANZIL_VERSION = v.version; paint(); }
        }).catch(() => {});
    }
});

function renderAppVersionLine() {
    const authLine = document.getElementById('authVersionLabel');
    if (authLine) authLine.textContent = 'الإصدار ' + (currentVersionLabel() || '—');
    const line = document.getElementById('settingsAppVersion');
    if (!line) return;
    const stamp = readReleaseStamp() || stampCurrentRelease();
    const installed = stamp?.installedAt ? new Date(stamp.installedAt) : null;
    const when = installed && !Number.isNaN(installed.getTime())
        ? RELEASE_LINE_FORMAT.format(installed)
        : '—';
    line.textContent = '';
    const label = document.createElement('span');
    label.textContent = 'الإصدار ';
    const id = document.createElement('span');
    id.className = 'settings-app-version-id';
    id.dir = 'ltr';
    id.textContent = currentVersionLabel() || '—';
    const separator = document.createElement('span');
    separator.textContent = ' · ';
    const updated = document.createElement('span');
    // الشاشة عربية بالكامل، فالأرقام عربية-هندية زي باقي التطبيق (toArabicDigits).
    updated.textContent = 'آخر تحديث ' + (typeof toArabicDigits === 'function' ? toArabicDigits(when) : when);
    line.append(label, id, separator, updated);
}

function settingsEscapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** معاينة حية تحت خانة الموقع: خريطة الشوارع حوالين النقطة + الإحداثيات، أو سبب الرفض. */
function renderBuildingLocationPreview() {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBuildingLocation'));
    const box = /** @type {HTMLElement | null} */ (document.getElementById('settingsBuildingLocationPreview'));
    if (!input || !box) return;
    const raw = String(input.value || '').trim();
    if (!raw) {
        box.innerHTML = '<p class="settings-location-hint">لسه مفيش موقع محفوظ. الصق لينك خرائط جوجل، أو اكتب الإحداثيات، أو دوس «استخدم موقعي الحالي» وانت في البرج.</p>';
        return;
    }
    const parsed = typeof manzilParseMapLocation === 'function' ? manzilParseMapLocation(raw) : null;
    if (!parsed) {
        box.innerHTML = '<p class="settings-location-error">اللينك ده مفيهوش إحداثيات. افتح المكان على خرائط جوجل، دوس «مشاركة» ← «نسخ اللينك»، والصق اللينك الطويل. اللينك المختصر (maps.app.goo.gl) مش بيوصّل الإحداثيات.</p>';
        return;
    }
    const coords = typeof manzilFormatCoordinates === 'function'
        ? manzilFormatCoordinates(parsed.latitude, parsed.longitude)
        : `${parsed.latitude}, ${parsed.longitude}`;
    const mapStatus = typeof manzilMiniMapStatus === 'function'
        ? manzilMiniMapStatus(parsed.latitude, parsed.longitude)
        : 'ready';
    // ملف الشوارع (js/places-data.js) بيتحمّل lazy: قبل وصوله مفيش رسم مش لأن المكان بعيد،
    // فبنقول «بيتحمّل» ونعيد الرسم أول ما يوصل — من غير ما نثقّل التحميل الأول.
    if (mapStatus === 'loading' && typeof manzilPlacesLoadLocalData === 'function') {
        box.innerHTML = `<p class="settings-location-coords">${settingsEscapeHtml(coords)}</p>`
            + '<p class="settings-location-hint">بجيب خريطة الشوارع…</p>';
        manzilPlacesLoadLocalData().then(ok => {
            if (!ok) return;
            if (String(input.value || '').trim() !== raw) return;
            renderBuildingLocationPreview();
        }, () => {});
        return;
    }
    const map = typeof manzilMiniMapSvg === 'function' ? manzilMiniMapSvg(parsed.latitude, parsed.longitude) : '';
    const href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`;
    const note = map
        ? 'دي الشوارع حوالين المكان اللي هيتسجل.'
        : mapStatus === 'loading'
            ? 'بجيب خريطة الشوارع…'
            : mapStatus === 'ready'
                ? 'مفيش شوارع مسجّلة حوالين المكان ده، فمفيش رسم مصغّر — الإحداثيات هي اللي بتتحفظ.'
                : 'المكان ده بعيد عن الخريطة اللي عندنا، فمفيش رسم مصغّر — الإحداثيات هي اللي بتتحفظ.';
    box.innerHTML = `${map}<p class="settings-location-coords">${settingsEscapeHtml(coords)}</p>`
        + `<p class="settings-location-hint">${note} <a class="assistant-link" href="${settingsEscapeHtml(href)}" target="_blank" rel="noopener">افتح المكان على خرائط جوجل</a></p>`;
}

/** «استخدم موقعي الحالي»: بيقرأ موقع المتصفح (لازم المدير يبقى واقف في البرج). */
function useCurrentLocationForBuilding() {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBuildingLocation'));
    const button = /** @type {HTMLButtonElement | null} */ (document.getElementById('settingsBuildingUseMyLocation'));
    const restore = () => {
        if (button) {
            button.disabled = false;
            button.textContent = 'استخدم موقعي الحالي';
        }
    };
    const geolocation = globalThis.navigator && globalThis.navigator.geolocation;
    if (!geolocation || typeof geolocation.getCurrentPosition !== 'function') {
        toast('المتصفح ده مش بيدعم تحديد الموقع. الصق لينك الخريطة بدالها.', 'error');
        return;
    }
    if (button) {
        button.disabled = true;
        button.textContent = 'بجيب موقعك...';
    }
    geolocation.getCurrentPosition(
        position => {
            if (input) {
                input.value = typeof manzilFormatCoordinates === 'function'
                    ? manzilFormatCoordinates(position.coords.latitude, position.coords.longitude)
                    : `${position.coords.latitude}, ${position.coords.longitude}`;
            }
            renderBuildingLocationPreview();
            restore();
        },
        () => {
            restore();
            toast('مش قادر أجيب موقعك. اسمح للمتصفح بالوصول للموقع وانت في البرج، أو الصق لينك الخريطة.', 'error');
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
}

function openSettingsModal() {
    if (!requireManager()) return;
    renderAppVersionLine();
    // كشف وجود الـMFA مع فتح الإعدادات: لو الميزة مش موجودة على السيرفر، القسم
    // بيتشال من الـDOM قبل أي عدّ أو عرض للشبكة.
    window.manzilMfa?.detect?.();
    const idVal = (id) => /** @type {HTMLInputElement | null} */ (document.getElementById(id));
    idVal('settingsBuildingName').value = state.buildingName||'';
    idVal('settingsManagerName').value = (typeof storableManagerName === 'function' ? storableManagerName(state.managerName) : String(state.managerName || '').trim());
    idVal('settingsManagerPhone').value = state.managerPhone||'';
    idVal('settingsBuildingCity').value = state.buildingCity||'';
    const buildingLocationInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBuildingLocation'));
    if (buildingLocationInput) {
        buildingLocationInput.value = state.buildingLatitude != null && state.buildingLongitude != null
            ? (typeof manzilFormatCoordinates === 'function'
                ? manzilFormatCoordinates(state.buildingLatitude, state.buildingLongitude)
                : `${state.buildingLatitude}, ${state.buildingLongitude}`)
            : '';
        buildingLocationInput.oninput = renderBuildingLocationPreview;
        buildingLocationInput.onchange = renderBuildingLocationPreview;
    }
    const useMyLocationButton = /** @type {HTMLButtonElement | null} */ (document.getElementById('settingsBuildingUseMyLocation'));
    if (useMyLocationButton) useMyLocationButton.onclick = useCurrentLocationForBuilding;
    renderBuildingLocationPreview();
    idVal('settingsDefaultSub').value = String(state.defaultSubscription||'');
    idVal('settingsStartingBalance').value = String(state.startingBalance ?? '');
    idVal('settingsFloorCount').value = String(state.floorCount || '');
    idVal('settingsApartmentsPerFloor').value = String(state.apartmentsPerFloor || '');
    ['settingsFloorCount', 'settingsApartmentsPerFloor'].forEach(id => {
        const field = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
        if (!field) return;
        field.oninput = renderBuildingLayoutPreview;
        field.onchange = renderBuildingLayoutPreview;
    });
    renderBuildingLayoutPreview();
    ['settingsBuildingName', 'settingsManagerName', 'settingsDefaultSub', 'settingsStartingBalance'].forEach(id => {
        const field = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
        if (field) field.oninput = renderSettingsBuildingLive;
    });
    // رسائل الحقول تحت الحقل نفسه، وسطر «هيتحفظ صفر» للخانتين اللي الفاضي فيهم بيتحفظ صفر.
    wireSettingsFieldNotes();

    const paymentSettings = normalizePaymentSettings(state.paymentSettings);
    const cashToggle = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsPaymentCashEnabled'));
    if (cashToggle) cashToggle.checked = paymentSettings.cash.enabled;
    const walletToggle = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsPaymentWalletEnabled'));
    if (walletToggle) walletToggle.checked = paymentSettings.wallet.enabled;
    const walletProvider = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsWalletProvider'));
    if (walletProvider) walletProvider.value = paymentSettings.wallet.provider;
    const walletAccountName = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsWalletAccountName'));
    if (walletAccountName) walletAccountName.value = paymentSettings.wallet.accountName;
    const walletNumber = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsWalletNumber'));
    if (walletNumber) walletNumber.value = paymentSettings.wallet.number;
    const instapayToggle = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsPaymentInstapayEnabled'));
    if (instapayToggle) instapayToggle.checked = paymentSettings.instapay.enabled;
    const instapayAccountName = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsInstapayAccountName'));
    if (instapayAccountName) instapayAccountName.value = paymentSettings.instapay.accountName;
    const instapayAddress = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsInstapayAddress'));
    if (instapayAddress) instapayAddress.value = paymentSettings.instapay.address;
    const bankToggle = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsPaymentBankEnabled'));
    if (bankToggle) bankToggle.checked = paymentSettings.bank_transfer.enabled;
    const bankName = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBankName'));
    if (bankName) bankName.value = paymentSettings.bank_transfer.bankName;
    const bankAccountName = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBankAccountName'));
    if (bankAccountName) bankAccountName.value = paymentSettings.bank_transfer.accountName;
    const bankAccountNumber = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBankAccountNumber'));
    if (bankAccountNumber) bankAccountNumber.value = paymentSettings.bank_transfer.accountNumber;
    const bankIban = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBankIban'));
    if (bankIban) bankIban.value = paymentSettings.bank_transfer.iban;
    syncPaymentMethodDetails();
    const dueDayInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsSubscriptionDueDay'));
    if (dueDayInput) dueDayInput.value = String(Number(state.subscriptionDueDay) || 1);
    const graceDaysInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsSubscriptionGraceDays'));
    if (graceDaysInput) graceDaysInput.value = String(Number(state.subscriptionGraceDays) || 0);
    const arrearsRemindersEnabledInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsArrearsRemindersEnabled'));
    if (arrearsRemindersEnabledInput) arrearsRemindersEnabledInput.checked = state.arrearsRemindersEnabled !== false;
    const arrearsReminderDayInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsArrearsReminderDay'));
    if (arrearsReminderDayInput) arrearsReminderDayInput.value = String(Number(state.arrearsReminderDay) || 5);
    const policySelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('settingsPaymentAllocationPolicy'));
    if (policySelect) policySelect.value =
        ['oldest_first', 'selected_month_first'].includes(state.paymentAllocationPolicy)
            ? state.paymentAllocationPolicy
            : 'oldest_first';
    ['settingsSubscriptionDueDay', 'settingsSubscriptionGraceDays', 'settingsPaymentAllocationPolicy'].forEach(id => {
        const field = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(id));
        if (!field) return;
        field.oninput = renderSubscriptionRulePreview;
        field.onchange = renderSubscriptionRulePreview;
    });
    renderSubscriptionRulePreview();
    renderSubscriptionReviewList();

    renderSettingsOwnerAccess();
    const account = document.getElementById('settingsAccountEmail');
    if (account) account.textContent = currentUserRole === 'manager'
        ? (activeSession?.user?.email || '—')
        : 'تسجيل دخول برقم الهاتف';
    const role = document.getElementById('settingsAccountRole');
    if (role) role.textContent = currentUserRole === 'manager' ? 'مدير المبنى' : 'مالك الشقة';
    document.getElementById('settingsPasswordResetBtn')?.classList.toggle('hidden', currentUserRole !== 'manager');
    const receiptInput = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById('settingsReceiptThankYou'));
    if (receiptInput) {
        try { receiptInput.value = state.receiptThankYouTemplate ?? (localStorage.getItem(getReceiptSettingsKey()) || ''); }
        catch { receiptInput.value = state.receiptThankYouTemplate || ''; }
        receiptInput.oninput = renderReceiptPreview;
    }
    renderReceiptPreview();
    const reminderInput = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById('settingsReminderTemplate'));
    if (reminderInput) {
        try { reminderInput.value = state.reminderMessageTemplate ?? (localStorage.getItem(getReminderTemplateKey()) || ''); }
        catch { reminderInput.value = state.reminderMessageTemplate || ''; }
        reminderInput.oninput = renderReminderPreview;
    }
    renderReminderPreview();
    renderSettingsWorkspaceSummary();
    showSettingsOverview();
    updateThemeSelection();
    openModal('settingsModal');
}

const SETTINGS_FIELD_ERROR_CLASS = 'is-field-error';

/** هاتف المدير اختياري. يقبل الرقم المصري 01XXXXXXXXX والأرقام الدولية بصيغة E.164
 *  (‏+ ثم 8-15 رقمًا، أو بادئة 00) مع تحمل المسافات والشرطات؛ يرفض ما هو بوضوح غير صحيح،
 *  والمصري لازم يبدأ بـ 010/011/012/015. الحكم في analyzePhone (state.js). */
function isValidManagerPhone(value) {
    if (!String(value ?? '').trim()) return true;
    return analyzePhone(value).ok;
}

/** رقم قديم محفوظ كما هو لا يُمنع حفظ الإعدادات بسببه: نتحقق فقط مما تغيّر. */
function isUnchangedStoredPhone(value, stored) {
    const a = normalizeManagerPhone(value);
    return !!a && a === normalizeManagerPhone(stored);
}

/** الصيغة المعتمدة للتخزين: بلا مسافات أو شرطات، وبادئة 00 تتحول إلى +. روابط wa.me تزيل غير الأرقام فتبقى سليمة. */
function normalizeManagerPhone(value) {
    const compact = latinIdentifierDigits(value).trim().replace(/[\s\-()‎‏]/g, '');
    if (compact.startsWith('00')) return '+' + compact.slice(2);
    return compact;
}

/** وسيلة الدفع المفعّلة بلا بيانات تحويل حقيقية تضلل الملاك، فنمنع حفظها برسالة واضحة. */
function getPaymentMethodSettingsError(paymentSettings) {
    if (!Object.values(paymentSettings).some(method => method && method.enabled)) {
        return { fieldId: 'settingsPaymentCashEnabled', message: 'فعّل وسيلة دفع واحدة على الأقل قبل حفظ الإعدادات.' };
    }
    if (paymentSettings.wallet.enabled && !paymentSettings.wallet.number) {
        return { fieldId: 'settingsWalletNumber', message: 'أدخل رقم المحفظة الإلكترونية أو أوقفها قبل الحفظ.' };
    }
    if (paymentSettings.instapay.enabled && !paymentSettings.instapay.address) {
        return { fieldId: 'settingsInstapayAddress', message: 'أدخل عنوان إنستاباي أو أوقف إنستاباي قبل الحفظ.' };
    }
    if (paymentSettings.bank_transfer.enabled && !paymentSettings.bank_transfer.accountNumber && !paymentSettings.bank_transfer.iban) {
        return { fieldId: 'settingsBankAccountNumber', message: 'أدخل رقم الحساب أو رقم IBAN للتحويل البنكي أو أوقفه قبل الحفظ.' };
    }
    return null;
}

/* ===== رسائل الحقول =====
   كل خطأ بيتكتب تحت الحقل نفسه ويفضل ظاهر لغاية ما القيمة تتصحح، ومربوط بالحقل
   بـaria-describedby. التوست الأحمر بيفضل زي ما هو، بس مش الإشارة الوحيدة. */
const SETTINGS_FIELD_NOTE_CLASS = 'settings-field-error';
const SETTINGS_FIELD_HINT_CLASS = 'settings-field-hint';

function settingsFieldNoteId(fieldId, kind) { return fieldId + '-' + (kind || 'error'); }

/** الرسالة بتتحط تحت صف الحقل مش جواه، علشان متزقّش الرقم ولا الوحدة اللي جنبه. */
function settingsFieldNoteHost(field) {
    const parent = field.parentElement;
    if (!parent) return field;
    const display = typeof getComputedStyle === 'function' ? getComputedStyle(parent).display : '';
    return /flex|grid/.test(display) ? parent : field;
}

function dropSettingsFieldNote(fieldId, kind) {
    const id = settingsFieldNoteId(fieldId, kind);
    const note = typeof document !== 'undefined' ? document.getElementById(id) : null;
    if (note && typeof note.remove === 'function') note.remove();
    const field = typeof document !== 'undefined' ? document.getElementById(fieldId) : null;
    if (!field || typeof field.getAttribute !== 'function') return;
    const kept = String(field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).filter(token => token !== id);
    if (kept.length) field.setAttribute('aria-describedby', kept.join(' '));
    else field.removeAttribute('aria-describedby');
}

function setSettingsFieldNote(fieldId, kind, message, className) {
    const field = /** @type {any} */ (typeof document === 'undefined' ? null : document.getElementById(fieldId));
    if (!field) return;
    if (!message) { dropSettingsFieldNote(fieldId, kind); return; }
    if (typeof field.insertAdjacentElement !== 'function') return;
    const id = settingsFieldNoteId(fieldId, kind);
    let note = /** @type {any} */ (document.getElementById(id));
    if (!note) {
        note = document.createElement('span');
        note.id = id;
        note.className = className;
        note.setAttribute('role', kind === 'hint' ? 'status' : 'alert');
        settingsFieldNoteHost(field).insertAdjacentElement('afterend', note);
    }
    note.textContent = message;
    const described = String(field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    if (!described.includes(id)) described.push(id);
    field.setAttribute('aria-describedby', described.join(' '));
}

function setSettingsFieldError(fieldId, message) { setSettingsFieldNote(fieldId, 'error', message, SETTINGS_FIELD_NOTE_CLASS); }
function setSettingsFieldHint(fieldId, message) { setSettingsFieldNote(fieldId, 'hint', message, SETTINGS_FIELD_HINT_CLASS); }

function settingsState() {
    try { return typeof state === 'object' && state ? state : {}; } catch (error) { return {}; }
}

function settingsFieldText(fieldId) {
    const field = /** @type {any} */ (typeof document === 'undefined' ? null : document.getElementById(fieldId));
    return field ? String(field.value == null ? '' : field.value).trim() : '';
}

/** الأرقام العربية بتتحول لاتيني قبل الحساب، لأن المستخدم بيكتب ١٢ كتير. */
function settingsNumericValue(fieldId) {
    const raw = settingsFieldText(fieldId);
    if (!raw) return 0;
    const latin = typeof latinIdentifierDigits === 'function' ? latinIdentifierDigits(raw) : raw;
    return Number(latin);
}

function settingsStoredLayout() {
    const app = settingsState();
    const floors = Number(app.floorCount || 0);
    const perFloor = Number(app.apartmentsPerFloor || 0);
    return { floors: Number.isInteger(floors) ? floors : 0, perFloor: Number.isInteger(perFloor) ? perFloor : 0 };
}

function settingsLayoutValues() {
    return { floors: settingsNumericValue('settingsFloorCount'), perFloor: settingsNumericValue('settingsApartmentsPerFloor') };
}

function settingsHasBuildingCoordinates() {
    const app = settingsState();
    return app.buildingLatitude != null && app.buildingLongitude != null
        && Number.isFinite(Number(app.buildingLatitude)) && Number.isFinite(Number(app.buildingLongitude));
}

/** رسالة الخطأ لحقل في الإعدادات، أو null لو القيمة مقبولة.
 *  القاعدة: إجباري بس اللي التطبيق بيتكسر من غيره. أي حقل تاني الفحص بيشتغل لما يكون
 *  فيه قيمة بس، والفاضي مسموح. */
function settingsFieldValidationMessage(fieldId) {
    const value = settingsFieldText(fieldId);
    const app = settingsState();
    switch (fieldId) {
        case 'settingsBuildingName':
            return value.length >= 2 ? null : 'اكتب اسم العمارة (حرفين على الأقل). الاسم ده هو اللي بيطلع على الإيصالات والتقارير.';
        case 'settingsManagerPhone': {
            if (!value) return null; // الرقم اختياري: الفاضي مش بيوقف الحفظ
            if (isValidManagerPhone(value) || isUnchangedStoredPhone(value, app.managerPhone)) return null;
            const problem = typeof phoneProblemText === 'function' ? phoneProblemText(value) : '';
            return 'رقم هاتف المدير غير صحيح' + (problem ? ': ' + problem : '') + '. اكتبه بصيغة 01XXXXXXXXX أو دوليًا يبدأ بـ ‎+.';
        }
        case 'settingsBuildingCity':
            if (value || settingsHasBuildingCoordinates()) return null;
            return 'اكتب المدينة، أو الصق لينك موقع المبنى. الإيصالات والتقارير بتحتاج مكان المبنى.';
        case 'settingsFloorCount':
        case 'settingsApartmentsPerFloor': {
            const { floors, perFloor } = settingsLayoutValues();
            if (floors === 0 && perFloor === 0) {
                // ٠/٠ مسموح بس لمبنى لسه مله توزيع؛ لو فيه توزيع محفوظ فالحفظ كده بيمسحه.
                const stored = settingsStoredLayout();
                if (stored.floors === 0 && stored.perFloor === 0) return null;
                return 'عدد الأدوار وعدد الشقق مينفعش يبقوا فاضيين، لأن الحفظ كده بيمسح توزيع الشقق. حدد العددين الأول.';
            }
            if (!Number.isInteger(floors) || !Number.isInteger(perFloor) || floors < 1 || floors > 100 || perFloor < 1 || perFloor > 100) {
                return 'عدد الأدوار والشقق في كل دور يجب أن يكون عددًا صحيحًا من ١ إلى ١٠٠.';
            }
            return null;
        }
        case 'settingsDefaultSub': {
            if (!value) return null; // هيتحفظ صفر، وسطر التحذير جنب الحقل بيقول كده
            const amount = settingsNumericValue(fieldId);
            if (!Number.isFinite(amount)) return 'الاشتراك الشهري لازم يكون رقم. اكتب المبلغ أرقام بس، مثال: 500.';
            return amount < 0 ? 'الاشتراك الشهري مش ممكن يكون بالسالب. اكتب صفر أو مبلغ موجب.' : null;
        }
        case 'settingsStartingBalance': {
            if (!value) return null;
            const amount = settingsNumericValue(fieldId);
            if (!Number.isFinite(amount)) return 'الرصيد الافتتاحي للخزنة لازم يكون رقم. اكتب المبلغ أرقام بس.';
            return amount < 0 ? 'الرصيد الافتتاحي مش ممكن يكون بالسالب. اكتب صفر أو مبلغ موجب.' : null;
        }
        case 'settingsWalletNumber':
            if (!value) return null;
            return /^\d+$/.test(value) ? null : 'رقم المحفظة أرقام بس. اكتبه زي 01012345678.';
        case 'settingsInstapayAddress':
            if (!value) return null;
            return /^[^\s@]+@[^\s@]+$/.test(value) ? null : 'عنوان إنستاباي بالشكل ده: name@instapay';
        case 'settingsBankIban': {
            if (!value) return null;
            const compact = value.replace(/\s/g, '');
            return /^[A-Za-z]{2}[0-9]{2}[A-Za-z0-9]{11,30}$/.test(compact)
                ? null
                : 'IBAN لازم يبدأ بحرفين وبعدهم أرقام، وطوله من ١٥ لـ٣٤ خانة، زي EG380019000500000000263180002.';
        }
        case 'settingsSubscriptionDueDay': {
            const day = settingsNumericValue(fieldId);
            return !Number.isInteger(day) || day < 1 || day > 28 ? 'يوم الاستحقاق يجب أن يكون عددًا صحيحًا من 1 إلى 28.' : null;
        }
        case 'settingsSubscriptionGraceDays': {
            const days = settingsNumericValue(fieldId);
            return !Number.isInteger(days) || days < 0 || days > 31 ? 'فترة السماح يجب أن تكون عددًا صحيحًا من 0 إلى 31 يومًا.' : null;
        }
        case 'settingsArrearsReminderDay': {
            const day = settingsNumericValue(fieldId);
            return !Number.isInteger(day) || day < 1 || day > 28 ? 'يجب أن يكون يوم تنبيه التذكيرات رقمًا صحيحًا من 1 إلى 28.' : null;
        }
        case 'settingsReceiptThankYou':
            return value.length > 180 ? 'رسالة الشكر في الإيصال أطول من 180 حرفًا. قصّرها ثم احفظ.' : null;
        case 'settingsReminderTemplate':
            return value.length > 500 ? 'نص رسالة التذكير أطول من 500 حرف. قصّره ثم احفظ.' : null;
        default:
            return null;
    }
}

/* الخانتين اللي الفاضي فيهم بيتحفظ صفر: بنقول للمستخدم ده جنب الحقل قبل الحفظ،
   مش بعد ما المبلغ يتصفّر من غير ما حد يشوف. */
const SETTINGS_ZERO_HINTS = {
    settingsDefaultSub: 'فاضي = هيتحفظ صفر، يعني مفيش اشتراك شهري افتراضي للشقق الجديدة.',
    settingsStartingBalance: 'فاضي = هيتحفظ صفر.'
};

function syncSettingsZeroHints() {
    Object.keys(SETTINGS_ZERO_HINTS).forEach(fieldId => {
        const empty = settingsFieldText(fieldId) === '';
        const hasError = !!(typeof document !== 'undefined' && document.getElementById(settingsFieldNoteId(fieldId, 'error')));
        setSettingsFieldHint(fieldId, empty && !hasError ? SETTINGS_ZERO_HINTS[fieldId] : '');
    });
}

/* الحروف في خانة رقمية: قبل كده كانت بتتمسح وتسيب الخانة فاضية، فالمبلغ بيتحفظ صفر
   من غير ما حد يشوف. دلوقتي الحرف مش بيتكتب، والرسالة بتقول إيه الصح. */
const SETTINGS_NUMERIC_FIELD_IDS = [
    'settingsDefaultSub', 'settingsStartingBalance', 'settingsFloorCount', 'settingsApartmentsPerFloor',
    'settingsSubscriptionDueDay', 'settingsSubscriptionGraceDays', 'settingsArrearsReminderDay'
];

function settingsTypedTextIsNotNumeric(text) {
    return /[^\d.,\u0660-\u0669\u06F0-\u06F9\u066B\u066C]/.test(String(text == null ? '' : text));
}

function guardSettingsNumericField(fieldId) {
    const field = /** @type {any} */ (typeof document === 'undefined' ? null : document.getElementById(fieldId));
    if (!field || !field.dataset || field.dataset.settingsNumericGuard) return;
    field.dataset.settingsNumericGuard = 'true';
    const reject = text => {
        if (!settingsTypedTextIsNotNumeric(text)) return false;
        setSettingsFieldError(fieldId, 'الخانة دي أرقام بس. اكتب رقم، مش حروف.');
        return true;
    };
    if (typeof field.addEventListener !== 'function') return;
    field.addEventListener('beforeinput', event => { if (reject(event && event.data)) event.preventDefault(); });
    field.addEventListener('paste', event => {
        const clipboard = event && event.clipboardData ? event.clipboardData.getData('text') : '';
        if (reject(clipboard)) event.preventDefault();
    });
}

/** بعد أي تعديل: الحقل اللي عليه خطأ بيتفحص تاني، والخطأ بيتشال بس لما القيمة تتصحح. */
function revalidateSettingsField(fieldId) {
    const field = /** @type {any} */ (typeof document === 'undefined' ? null : document.getElementById(fieldId));
    if (!field) return;
    const message = settingsFieldValidationMessage(fieldId);
    if (message) {
        if (field.classList.contains(SETTINGS_FIELD_ERROR_CLASS)) setSettingsFieldError(fieldId, message);
        return;
    }
    if (field.classList.contains(SETTINGS_FIELD_ERROR_CLASS)) {
        field.classList.remove(SETTINGS_FIELD_ERROR_CLASS);
        field.removeAttribute('aria-invalid');
    }
    setSettingsFieldError(fieldId, '');
}

function wireSettingsFieldNotes() {
    const ids = [
        'settingsBuildingName', 'settingsManagerPhone', 'settingsBuildingCity', 'settingsFloorCount',
        'settingsApartmentsPerFloor', 'settingsDefaultSub', 'settingsStartingBalance', 'settingsWalletNumber',
        'settingsInstapayAddress', 'settingsBankIban', 'settingsSubscriptionDueDay',
        'settingsSubscriptionGraceDays', 'settingsArrearsReminderDay'
    ];
    ids.forEach(fieldId => {
        const field = /** @type {any} */ (typeof document === 'undefined' ? null : document.getElementById(fieldId));
        if (!field || !field.dataset || field.dataset.settingsNotesWired) return;
        field.dataset.settingsNotesWired = 'true';
        if (typeof field.addEventListener !== 'function') return;
        const refresh = () => { revalidateSettingsField(fieldId); syncSettingsZeroHints(); };
        field.addEventListener('input', refresh);
        field.addEventListener('change', refresh);
    });
    SETTINGS_NUMERIC_FIELD_IDS.forEach(guardSettingsNumericField);
    // رقم المدير بيتظبط على الصيغة المعتمدة بعد الخروج من الخانة، فاللي بيتحفظ من غير مسافات.
    const phone = /** @type {any} */ (typeof document === 'undefined' ? null : document.getElementById('settingsManagerPhone'));
    if (phone && !phone.dataset.settingsPhoneNormalized) {
        phone.dataset.settingsPhoneNormalized = 'true';
        if (typeof phone.addEventListener === 'function') {
            phone.addEventListener('blur', () => {
                const typed = String(phone.value || '').trim();
                if (typed && isValidManagerPhone(typed)) phone.value = normalizeManagerPhone(typed);
            });
        }
    }
    syncSettingsZeroHints();
}

/** نص نافذة تأكيد تغيير التوزيع: بالأرقام، ومن غير ما نخوّف على بيانات مش هتتمسح. */
function settingsLayoutChangeMessage(stored, next) {
    const count = value => (typeof fmtNum === 'function' ? fmtNum(value) : String(value));
    const arabic = value => (typeof toArabicDigits === 'function' ? toArabicDigits(String(value)) : String(value));
    const fromTotal = stored.floors * stored.perFloor;
    const toTotal = next.floors * next.perFloor;
    const residents = Array.isArray(settingsState().residents) ? settingsState().residents : [];
    const digitsOnly = value => Number(String(value == null ? '' : value)
        .replace(/[^\d\u0660-\u0669]/g, '')
        .replace(/[\u0660-\u0669]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))));
    const outside = residents.filter(resident => {
        const floor = digitsOnly(resident && resident.floor);
        const apartment = digitsOnly(resident && resident.apartmentNumber);
        return (Number.isFinite(floor) && floor > next.floors) || (Number.isFinite(apartment) && apartment > toTotal);
    });
    const lines = ['التوزيع هيتغير من ' + count(stored.floors) + ' أدوار × ' + count(stored.perFloor) + ' شقة (' + count(fromTotal) + ' شقة) إلى ' + count(next.floors) + ' × ' + count(next.perFloor) + ' (' + count(toTotal) + ' شقة).'];
    if (outside.length) {
        const numbers = outside.slice(0, 6).map(resident => arabic(resident.apartmentNumber || '؟')).join('، ');
        lines.push('في ' + count(outside.length) + ' شقة بره التوزيع الجديد (' + numbers + (outside.length > 6 ? ' وغيرها' : '') + '). بياناتهم مش هتتمسح، بس رقم الشقة هيبقى خارج التوزيع.');
    } else if (residents.length) {
        lines.push('كل الشقق المسجّلة جوه التوزيع الجديد.');
    }
    return lines.join(' ');
}

/** تغيير التوزيع بيغيّر أرقام الشقق المتاحة، فبنسأل الأول ونقول بالأرقام إيه اللي هيحصل. */
async function confirmSettingsLayoutChange(stored, next) {
    const message = settingsLayoutChangeMessage(stored, next);
    if (typeof appConfirmRecord !== 'function') return true;
    return await appConfirmRecord({ title: 'تأكيد تغيير توزيع الشقق', message, acceptLabel: 'أيوة، غيّر التوزيع' });
}

function clearSettingsFieldErrors() {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll('#settingsModal .' + SETTINGS_FIELD_ERROR_CLASS).forEach(field => {
        field.classList.remove(SETTINGS_FIELD_ERROR_CLASS);
        field.removeAttribute('aria-invalid');
        if (field.id) dropSettingsFieldNote(field.id, 'error');
    });
    document.querySelectorAll('#settingsModal .' + SETTINGS_FIELD_NOTE_CLASS).forEach(note => {
        if (typeof note.remove === 'function') note.remove();
    });
}

/** يعلّم الحقل المخالف بالأحمر، يفتح تبويبه وقسمه المطوي، وينقل التركيز إليه، ثم يعرض الرسالة. */
function flagSettingsFieldError(fieldId, tab, message) {
    const field = /** @type {HTMLElement | null} */ (typeof document === 'undefined' ? null : document.getElementById(fieldId));
    if (field && field.classList) {
        field.classList.add(SETTINGS_FIELD_ERROR_CLASS);
        field.setAttribute('aria-invalid', 'true');
        if (!field.dataset.settingsErrorWatch) {
            field.dataset.settingsErrorWatch = 'true';
            field.addEventListener('input', () => {
                // الخطأ بيفضل ظاهر لغاية ما القيمة تتصحح، مش أول حرف يتكتب.
                if (typeof revalidateSettingsField === 'function') { revalidateSettingsField(fieldId); return; }
                field.classList.remove(SETTINGS_FIELD_ERROR_CLASS);
                field.removeAttribute('aria-invalid');
            });
        }
    }
    setSettingsFieldError(fieldId, message);
    if (tab && typeof switchSettingsTab === 'function') switchSettingsTab(tab);
    if (field) {
        const folded = field.closest('.is-folded');
        if (folded) {
            folded.classList.remove('is-folded');
            folded.querySelector('[aria-expanded="false"]')?.setAttribute('aria-expanded', 'true');
        }
        if (typeof field.scrollIntoView === 'function') field.scrollIntoView({ block: 'center' });
        if (typeof field.focus === 'function') field.focus({ preventScroll: true });
    }
    syncSettingsZeroHints();
    toast(message, 'error');
}

async function saveSettings() {
    if (typeof requireOnlineForWrite === 'function' && !requireOnlineForWrite()) return;
    if (!requireManager()) return;
    const defaultSubscription = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsDefaultSub')).value || 0);
    const startingBalance = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsStartingBalance')).value || 0);
    const floorCount = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsFloorCount')).value || 0);
    const apartmentsPerFloor = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsApartmentsPerFloor')).value || 0);
    const subscriptionDueDay = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsSubscriptionDueDay')).value);
    const subscriptionGraceDays = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsSubscriptionGraceDays')).value);
    const paymentAllocationPolicy = /** @type {HTMLSelectElement | null} */ (document.getElementById('settingsPaymentAllocationPolicy')).value;
    const paymentSettings = normalizePaymentSettings({
        cash: { enabled: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsPaymentCashEnabled')).checked },
        wallet: {
            enabled: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsPaymentWalletEnabled')).checked,
            provider: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsWalletProvider')).value,
            accountName: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsWalletAccountName')).value,
            number: latinIdentifierDigits(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsWalletNumber')).value)
        },
        instapay: {
            enabled: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsPaymentInstapayEnabled')).checked,
            accountName: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsInstapayAccountName')).value,
            address: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsInstapayAddress')).value
        },
        bank_transfer: {
            enabled: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsPaymentBankEnabled')).checked,
            bankName: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBankName')).value,
            accountName: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBankAccountName')).value,
            accountNumber: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBankAccountNumber')).value,
            iban: /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBankIban')).value
        }
    });
    const managerPhoneInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsManagerPhone'));
    const managerPhone = managerPhoneInput ? managerPhoneInput.value.trim() : '';
    clearSettingsFieldErrors();
    // نفس رسائل الحقول اللي بتظهر تحت الحقل، بنفس الترتيب: أول حقل مخالف بيوقف الحفظ.
    const blockingFields = [
        ['settingsBuildingName', 'building'],
        ['settingsManagerPhone', 'building'],
        ['settingsBuildingCity', 'building'],
        ['settingsFloorCount', 'building'],
        ['settingsDefaultSub', 'building'],
        ['settingsStartingBalance', 'building'],
        ['settingsSubscriptionDueDay', 'subscriptions'],
        ['settingsSubscriptionGraceDays', 'subscriptions']
    ];
    for (const [fieldId, tab] of blockingFields) {
        const message = settingsFieldValidationMessage(fieldId);
        if (message) {
            flagSettingsFieldError(fieldId, tab, message);
            return;
        }
    }
    if (!['oldest_first', 'selected_month_first'].includes(paymentAllocationPolicy)) {
        flagSettingsFieldError('settingsPaymentAllocationPolicy', 'subscriptions', 'اختر سياسة توزيع الدفعات.');
        return;
    }
    const paymentMethodError = getPaymentMethodSettingsError(paymentSettings);
    if (paymentMethodError) {
        flagSettingsFieldError(paymentMethodError.fieldId, 'payments', paymentMethodError.message);
        return;
    }
    const receiptInput = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById('settingsReceiptThankYou'));
    const receiptThankYou = String(receiptInput?.value || '').trim();
    const reminderInput = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (document.getElementById('settingsReminderTemplate'));
    const reminderTemplate = String(reminderInput?.value || '').trim();
    const remainingFields = [
        ['settingsWalletNumber', 'payments'],
        ['settingsInstapayAddress', 'payments'],
        ['settingsBankIban', 'payments'],
        ['settingsReceiptThankYou', 'receipts'],
        ['settingsReminderTemplate', 'reminders']
    ];
    for (const [fieldId, tab] of remainingFields) {
        const message = settingsFieldValidationMessage(fieldId);
        if (message) {
            flagSettingsFieldError(fieldId, tab, message);
            return;
        }
    }
    const arrearsRemindersEnabledInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsArrearsRemindersEnabled'));
    const arrearsRemindersEnabled = arrearsRemindersEnabledInput ? arrearsRemindersEnabledInput.checked : state.arrearsRemindersEnabled !== false;
    const arrearsReminderDayRaw = Number(/** @type {HTMLInputElement | null} */ (document.getElementById('settingsArrearsReminderDay'))?.value);
    const arrearsReminderDayMessage = settingsFieldValidationMessage('settingsArrearsReminderDay');
    if (arrearsReminderDayMessage) {
        flagSettingsFieldError('settingsArrearsReminderDay', 'reminders', arrearsReminderDayMessage);
        return;
    }
    // تغيير التوزيع بيغيّر أرقام الشقق المتاحة، فبنسأل الأول ونقول بالأرقام إيه اللي هيحصل.
    const storedLayout = settingsStoredLayout();
    if ((floorCount !== storedLayout.floors || apartmentsPerFloor !== storedLayout.perFloor)
        && !await confirmSettingsLayoutChange(storedLayout, { floors: floorCount, perFloor: apartmentsPerFloor })) {
        return;
    }
    const previousState = cloneStateSnapshot();
    const buildingNameInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBuildingName'));
    if (buildingNameInput) state.buildingName = buildingNameInput.value.trim();
    const managerNameInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsManagerName'));
    if (managerNameInput) state.managerName = typeof storableManagerName === 'function' ? storableManagerName(managerNameInput.value) : managerNameInput.value.trim();
    if (managerPhoneInput) state.managerPhone = normalizeManagerPhone(managerPhone);
    const buildingCityInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBuildingCity'));
    const previousCity = String(previousState.buildingCity || '').trim();
    if (buildingCityInput) state.buildingCity = buildingCityInput.value.trim().slice(0, 120);
    // موقع المبنى: المدير بيلزق لينك خرائط جوجل أو إحداثيات، وإحنا بنستخرج الإحداثيات ونحفظها.
    // لو الخانة فاضية واسم المدينة اتغير، بنجيب الإحداثيات من اسم المدينة زي الأول.
    const locationInput = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsBuildingLocation'));
    const locationRaw = String(locationInput?.value || '').trim();
    const parsedLocation = locationRaw && typeof manzilParseMapLocation === 'function'
        ? manzilParseMapLocation(locationRaw)
        : null;
    if (locationRaw && !parsedLocation) {
        toast('اللينك ده مفيهوش إحداثيات. الصق لينك خرائط جوجل فيه الموقع، أو اكتب الإحداثيات زي 30.71524, 31.2592.', 'error');
        return;
    }
    if (parsedLocation) {
        state.buildingLatitude = parsedLocation.latitude;
        state.buildingLongitude = parsedLocation.longitude;
    } else {
        const needsCoordinates = state.buildingLatitude == null || state.buildingLongitude == null;
        if (String(state.buildingCity || '').trim() !== previousCity || needsCoordinates) {
            const geocodeBridge = typeof assistantGlobalFunction === 'function' ? assistantGlobalFunction('assistantGeocodeCity') : null;
            const coords = typeof geocodeBridge === 'function' ? await geocodeBridge(state.buildingCity).catch(() => null) : null;
            state.buildingLatitude = coords && Number.isFinite(Number(coords.latitude)) ? Number(coords.latitude) : null;
            state.buildingLongitude = coords && Number.isFinite(Number(coords.longitude)) ? Number(coords.longitude) : null;
        }
    }
    state.defaultSubscription = defaultSubscription;
    state.startingBalance = startingBalance;
    state.floorCount = floorCount;
    state.apartmentsPerFloor = apartmentsPerFloor;
    state.paymentSettings = paymentSettings;
    state.subscriptionDueDay = subscriptionDueDay;
    state.subscriptionGraceDays = subscriptionGraceDays;
    state.paymentAllocationPolicy = paymentAllocationPolicy;

    logAction('تعديل إعدادات التحصيل والاشتراك',
        `طرق الدفع المفعّلة: ${Object.entries(paymentSettings).filter(([, method]) => method.enabled).map(([key]) => getIncomePaymentMethodLabel(key)).join('، ')} · الاستحقاق يوم ${subscriptionDueDay} · السماح ${subscriptionGraceDays} يوم`);

    const { data: layoutResult, error: layoutError } = await supabaseClient.rpc('set_building_apartment_layout', {
        p_building_id: activeBuildingId,
        p_floor_count: floorCount,
        p_apartments_per_floor: apartmentsPerFloor
    });
    if (layoutError || !layoutResult?.ok) {
        state = previousState;
        toast('تعذر حفظ إعدادات الأدوار والشقق. لم يتم اعتماد التغيير.', 'error');
        return;
    }
    if (!await saveWithRollback(previousState)) {
        const rollback = await supabaseClient.rpc('set_building_apartment_layout', {
            p_building_id: activeBuildingId,
            p_floor_count: previousState.floorCount || 0,
            p_apartments_per_floor: previousState.apartmentsPerFloor || 0
        });
        if (rollback.error || !rollback.data?.ok) toast('فشل حفظ الإعدادات، وتعذر التراجع عن إعدادات الأدوار. أعد تحميل المبنى للتحقق.', 'error');
        return;
    }
    const { data: messageSettingsRow, error: messageSettingsError } = await supabaseClient.from('buildings')
        .update({
            receipt_thank_you_template: receiptThankYou || null,
            arrears_reminder_template: reminderTemplate || null
        })
        .eq('id', activeBuildingId)
        .select('id')
        .maybeSingle();
    if (messageSettingsError || !messageSettingsRow?.id) {
        console.error('Could not save building message templates:', messageSettingsError || 'manager update returned no row');
        toast('تم حفظ بقية الإعدادات، لكن تعذر حفظ قوالب الرسائل على الخادم. أعد المحاولة.', 'error');
        return;
    }
    const { data: reminderScheduleRow, error: reminderScheduleError } = await supabaseClient.from('buildings')
        .update({
            arrears_reminders_enabled: arrearsRemindersEnabled,
            arrears_reminder_day: arrearsReminderDayRaw
        })
        .eq('id', activeBuildingId)
        .select('id')
        .maybeSingle();
    if (reminderScheduleError?.code === 'PGRST204') {
        // The manual SQL adding these columns is not applied yet; keep the rest of the save successful.
        console.warn('Arrears reminder schedule columns are not on the server yet; skipped syncing them.');
    } else if (reminderScheduleError || !reminderScheduleRow?.id) {
        console.error('Could not save arrears reminder schedule:', reminderScheduleError || 'manager update returned no row');
        toast('تم حفظ بقية الإعدادات، لكن تعذر حفظ موعد تنبيه التذكيرات على الخادم. أعد المحاولة.', 'error');
        return;
    }
    state.receiptThankYouTemplate = receiptThankYou || null;
    state.reminderMessageTemplate = reminderTemplate || null;
    state.arrearsRemindersEnabled = arrearsRemindersEnabled;
    state.arrearsReminderDay = arrearsReminderDayRaw;
    try {
        localStorage.removeItem(getReceiptSettingsKey());
        localStorage.removeItem(getReminderTemplateKey());
    } catch (error) {
        console.warn('Legacy message template cleanup failed:', error);
    }
    renderAll();
    updateAccessSwitchButton();
    closeModal('settingsModal');
    toast('تم حفظ إعدادات العقار والتحصيل والاشتراكات والرسائل ومزامنتها بين الأجهزة', 'success');
    if (paymentSettings.wallet.enabled && /[^\d+\s\-().]/.test(paymentSettings.wallet.number || '')) {
        toast('رقم المحفظة فيه حروف أو رموز. اتأكد إنه الرقم الصحيح اللي المالك هيحوّل عليه.', 'info');
    }
}

async function sendSettingsPasswordReset() {
    if (!requireManager()) return;
    const email = activeSession?.user?.email;
    if (!email) { toast('لا يوجد بريد إلكتروني مرتبط بحساب المدير', 'error'); return; }
    const button = /** @type {HTMLButtonElement | null} */ (document.getElementById('settingsPasswordResetBtn'));
    if (button) { button.disabled = true; button.textContent = 'جارٍ إرسال الرابط...'; }
    try {
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: window.location.href });
        if (error) throw error;
        toast('تم إرسال رابط تغيير كلمة المرور إلى بريد المدير', 'success');
    } catch (error) {
        console.error('Settings password reset error:', error);
        toast('تعذر إرسال رابط تغيير كلمة المرور', 'error');
    } finally {
        if (button) { button.disabled = false; button.textContent = 'إرسال رابط تغيير كلمة مرور المدير'; }
    }
}


/**
 * أنواع الإشعارات اللي المدير بيتحكم فيها من الإعدادات.
 * تذكير المتأخرات (collection_due) مش هنا عن قصد: ليه مفتاح في قسم «التذكيرات»
 * لأنه بيحدد موعد التنبيه نفسه، ومفتاحين لنفس النوع بيلخبطوا.
 */
const NOTIFICATION_PREFERENCE_KINDS = [
    { kind: 'payment', title: 'الدفعات وبلاغات الدفع', hint: 'لما تتسجل دفعة، أو يوصلك بلاغ دفع من مالك.' },
    { kind: 'expense', title: 'المصروفات', hint: 'لما يتسجل مصروف على العمارة.' },
    { kind: 'review_needed', title: 'محتاج مراجعة', hint: 'لما يفضل بلاغ دفع معلق من غير قرار.' },
    { kind: 'backup_stale', title: 'النسخ الاحتياطي', hint: 'لما تتأخر النسخة الاحتياطية عن ميعادها.' },
    { kind: 'announcement', title: 'تنبيهات النظام', hint: 'لما يتكرر خطأ في التطبيق، أو تحصل مشكلة في التشغيل.' }
];

async function loadExpenseThreshold() {
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById('settingsExpenseThresholdInput'));
    if (!input) return;
    input.value = '1000';
    if (typeof supabaseClient === 'undefined' || !supabaseClient) return;
    if (typeof activeBuildingId === 'undefined' || !activeBuildingId) return;
    try {
        const { data, error } = await supabaseClient
            .from('notification_settings')
            .select('expense_alert_threshold')
            .eq('building_id', activeBuildingId)
            .maybeSingle();
        if (error) throw error;
        if (data && data.expense_alert_threshold != null) input.value = String(data.expense_alert_threshold);
    } catch (error) {
        // The default stays in the field; saving still works when the table answers.
    }
}

async function saveExpenseThreshold() {
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById('settingsExpenseThresholdInput'));
    if (!input) return;
    const value = Number(input.value);
    if (!Number.isFinite(value) || value < 0) {
        setSettingsFieldError('settingsExpenseThresholdInput', 'حد تنبيه المصروفات مش ممكن يكون بالسالب. اكتب صفر أو مبلغ موجب.');
        if (typeof toast === 'function') toast('اكتب رقم صحيح للحد، مش أقل من صفر', 'error');
        return;
    }
    setSettingsFieldError('settingsExpenseThresholdInput', '');
    if (typeof supabaseClient === 'undefined' || !supabaseClient) return;
    if (typeof activeBuildingId === 'undefined' || !activeBuildingId) return;
    input.disabled = true;
    try {
        const { error } = await supabaseClient
            .from('notification_settings')
            .upsert({
                building_id: activeBuildingId,
                expense_alert_threshold: value,
                updated_at: new Date().toISOString(),
                updated_by: (typeof activeSession !== 'undefined' && typeof activeSession?.user?.id === 'string') ? activeSession.user.id : null
            }, { onConflict: 'building_id' });
        if (error) throw error;
        if (typeof toast === 'function') toast('تم حفظ حد تنبيه المصروفات');
    } catch (error) {
        if (typeof toast === 'function') toast('مقدرناش نحفظ الحد، جرّب تاني', 'error');
    } finally {
        input.disabled = false;
    }
}

function notificationPrefEscape(value) {
    return typeof esc === 'function' ? esc(value) : String(value == null ? '' : value);
}

/** النوع مفتوح إلا لو المدير قفله: أي صف مفقود معناه مفتوح. */
function notificationPreferenceEnabled(enabledMap, kind) {
    return enabledMap.has(kind) ? Boolean(enabledMap.get(kind)) : true;
}

function renderNotificationPreferences(enabledMap) {
    const box = document.getElementById('settingsNotificationPrefs');
    if (!box) return;
    const rows = NOTIFICATION_PREFERENCE_KINDS.map(item => {
        const enabled = notificationPreferenceEnabled(enabledMap, item.kind);
        return `<label class="settings-payment-toggle settings-payment-toggle-row">
            <span class="settings-method-copy"><b>${notificationPrefEscape(item.title)}</b><small>${notificationPrefEscape(item.hint)}</small></span>
            <input type="checkbox" id="notifPref-${item.kind}" data-kind="${item.kind}" data-on="change" data-action="toggleNotificationPreference" data-args='${notificationPrefEscape(JSON.stringify([item.kind]))}'${enabled ? ' checked' : ''}>
        </label>`;
    }).join('');
    box.innerHTML = rows;
    box.setAttribute('data-loaded', 'true');
}

async function loadNotificationPreferences() {
    const box = document.getElementById('settingsNotificationPrefs');
    if (!box) return;
    if (typeof requireManager === 'function' && !requireManager()) return;
    if (typeof supabaseClient === 'undefined' || !supabaseClient) return;
    if (typeof activeBuildingId === 'undefined' || !activeBuildingId) return;
    box.removeAttribute('data-loaded');
    box.innerHTML = '<p class="settings-help">جارٍ تحميل أنواع الإشعارات...</p>';
    try {
        const { data, error } = await supabaseClient
            .from('notification_preferences')
            .select('kind,enabled')
            .eq('building_id', activeBuildingId);
        if (error) throw error;
        const enabledMap = new Map((data || []).map(row => [String(row.kind), Boolean(row.enabled)]));
        renderNotificationPreferences(enabledMap);
        loadExpenseThreshold();
    } catch (error) {
        box.innerHTML = '<p class="settings-help">تعذر تحميل أنواع الإشعارات. اقفل الإعدادات وافتحها تاني.</p>';
    }
}

/** القفل بيحصل في الداتابيز كمان (BEFORE INSERT)، فالنوع المقفول ما بيكتبش صف ولا بيطلع له push. */
async function toggleNotificationPreference(kind) {
    const key = String(kind || '').trim();
    if (!key) return;
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById('notifPref-' + key));
    if (!input) return;
    if (typeof supabaseClient === 'undefined' || !supabaseClient) return;
    if (typeof activeBuildingId === 'undefined' || !activeBuildingId) return;
    const enabled = Boolean(input.checked);
    input.disabled = true;
    try {
        const { error } = await supabaseClient
            .from('notification_preferences')
            .upsert({
                building_id: activeBuildingId,
                kind: key,
                enabled,
                updated_at: new Date().toISOString(),
                updated_by: (typeof activeSession !== 'undefined' && typeof activeSession?.user?.id === 'string') ? activeSession.user.id : null
            }, { onConflict: 'building_id,kind' });
        if (error) throw error;
        if (typeof toast === 'function') toast(enabled ? 'هنبعتلك إشعارات النوع ده' : 'مش هتوصلك إشعارات النوع ده');
    } catch (error) {
        input.checked = !enabled;
        if (typeof toast === 'function') toast('مقدرناش نحفظ الاختيار، جرّب تاني', 'error');
    } finally {
        input.disabled = false;
    }
}
