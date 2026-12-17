// @ts-check
let ownerProvisionRequested = false;
let incomeSaving = false;
let editingIncomeId = null;
let expenseSaving = false;
let editingExpenseId = null;

function crudAssistantOperationReady(type) {
    return typeof requireAssistantOperationReadyForCommit !== 'function'
        || requireAssistantOperationReadyForCommit(type);
}

function crudBeginAssistantOperationCommit(type) {
    return typeof beginAssistantOperationCommit === 'function'
        ? beginAssistantOperationCommit(type)
        : null;
}

function crudAssistantOperationSubmitLabel(type, fallbackLabel) {
    return typeof getAssistantOperationSubmitLabel === 'function'
        ? getAssistantOperationSubmitLabel(type, fallbackLabel)
        : fallbackLabel;
}

function crudBeginAssistantDelete(type, requestId) {
    if (!requestId) return null;
    if (typeof assistantOperationRequestId !== 'function' || assistantOperationRequestId(type) !== requestId) {
        toast('تعذر مطابقة تأكيد الحذف مع السجل المطلوب. أعد المعاينة ثم أكد مرة أخرى.', 'error');
        return false;
    }
    return crudBeginAssistantOperationCommit(type);
}

function crudAssistantAuditDetails(details) {
    return typeof assistantAuditDetails === 'function' ? assistantAuditDetails(details) : details;
}

const CRUD_INCOME_PURPOSES = ['subscription', 'services', 'development', 'emergency', 'penalty', 'donation', 'other', 'settlement'];
const CRUD_INCOME_PURPOSE_FORM_CODES = ['subscription', 'development', 'emergency', 'settlement', 'other'];
const CRUD_INCOME_PURPOSE_LABELS = {
    subscription: 'اشتراك شهري', services: 'أخرى', development: 'تطوير',
    emergency: 'صيانة طارئة', penalty: 'أخرى', donation: 'أخرى', other: 'أخرى',
    settlement: 'سداد تسوية'
};

function crudIncomePurpose(purpose) {
    const value = String(purpose || '').trim();
    if (typeof normalizeIncomePurpose === 'function') return normalizeIncomePurpose(value);
    return CRUD_INCOME_PURPOSES.includes(value) ? value : 'subscription';
}

function crudIncomePurposeFormCode(purpose) {
    if (typeof getIncomePurposeFormCode === 'function') return getIncomePurposeFormCode(purpose);
    const normalized = crudIncomePurpose(purpose);
    return CRUD_INCOME_PURPOSE_FORM_CODES.includes(normalized) ? normalized : 'other';
}

function crudIncomePurposeLabel(purpose) {
    if (typeof getIncomePurposeLabel === 'function') return getIncomePurposeLabel(purpose);
    return CRUD_INCOME_PURPOSE_LABELS[crudIncomePurpose(purpose)];
}

function crudIncomePurposeCashAccount(purpose) {
    if (typeof getIncomePurposeCashAccount === 'function') return getIncomePurposeCashAccount(purpose);
    const normalized = crudIncomePurpose(purpose);
    return normalized === 'development' || normalized === 'emergency' ? normalized : 'main';
}

function crudIncomePurposeLocked(purpose) {
    if (typeof isIncomePurposeCashAccountLocked === 'function') return isIncomePurposeCashAccountLocked(purpose);
    const normalized = crudIncomePurposeFormCode(purpose);
    return normalized !== 'other';
}

function crudIsSubscriptionIncome(payment) {
    if (typeof isSubscriptionIncome === 'function') return isSubscriptionIncome(payment);
    return crudIncomePurpose(payment?.purposeCode) === 'subscription';
}

function crudCashAccountLabel(code) {
    return typeof getCashAccountLabel === 'function' ? getCashAccountLabel(code || 'main') : 'الخزنة الرئيسية';
}

const CRUD_EXTRA_INCOME_PURPOSES = ['development', 'emergency', 'other'];

function incomeExtraLineElements() {
    const container = document.getElementById('incomeExtraLines');
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    return Array.from(container.querySelectorAll('[data-income-line]'));
}

function incomeExtraLineMarkup(index = 1) {
    const purposeOptions = CRUD_EXTRA_INCOME_PURPOSES.map(purpose =>
        `<option value="${purpose}">${esc(crudIncomePurposeLabel(purpose))}</option>`
    ).join('');
    return `<div data-income-line class="income-extra-line rounded-xl border border-slate-700/50 p-2.5 space-y-2">
        <div class="flex items-center gap-2">
            <select class="income-line-purpose flex-1 app-input border rounded-xl px-2.5 py-2 text-xs" aria-label="غرض البند الإضافي ${index}" data-on="change" data-action="handleIncomeLinePurposeChange" data-pass="element">${purposeOptions}</select>
            <button type="button" data-on="click" data-action="removeIncomeLine" data-pass="element" aria-label="حذف البند الإضافي ${index}" class="min-h-11 min-w-11 border border-rose-500/40 text-rose-300 rounded-xl px-2 text-xs font-bold"><i class="fa-solid fa-trash"></i></button>
        </div>
        <div class="grid grid-cols-2 gap-2">
            <input type="text" data-number-field class="income-line-amount app-input border rounded-xl px-2.5 py-2 text-xs" min="0.01" step="0.01" inputmode="decimal" placeholder="مبلغ البند" aria-label="مبلغ البند الإضافي ${index}" data-on="input" data-action="previewIncomeAllocation" required>
            <select class="income-line-cash-account app-input border rounded-xl px-2.5 py-2 text-xs" aria-label="صندوق البند الإضافي ${index}" data-on="change" data-action="previewIncomeAllocation">
                <option value="main">الخزنة الرئيسية</option>
                <option value="development">صندوق التطوير</option>
                <option value="emergency">صندوق الصيانة الطارئة</option>
            </select>
        </div>
        <p class="income-line-hint text-xs text-slate-500"></p>
    </div>`;
}

function addIncomeLine(purpose = 'other') {
    const container = document.getElementById('incomeExtraLines');
    if (!container || typeof document.createElement !== 'function') return null;
    const index = incomeExtraLineElements().length + 1;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = incomeExtraLineMarkup(index);
    const line = wrapper.firstElementChild;
    if (!line) return null;
    const purposeSelect = /** @type {any} */ (line.querySelector('.income-line-purpose'));
    if (purposeSelect && CRUD_EXTRA_INCOME_PURPOSES.includes(purpose)) purposeSelect.value = purpose;
    container.appendChild(line);
    syncIncomeLineCashAccount(line);
    previewIncomeAllocation();
    return line;
}

function removeIncomeLine(button) {
    const line = button?.closest?.('[data-income-line]');
    if (!line) return;
    line.remove();
    renumberIncomeLines();
    previewIncomeAllocation();
}

function renumberIncomeLines() {
    incomeExtraLineElements().forEach((line, index) => {
        const number = index + 1;
        const purposeSelect = line.querySelector('.income-line-purpose');
        const amountInput = line.querySelector('.income-line-amount');
        const cashAccountSelect = line.querySelector('.income-line-cash-account');
        const removeButton = line.querySelector('button');
        if (purposeSelect) purposeSelect.setAttribute('aria-label', `غرض البند الإضافي ${number}`);
        if (amountInput) amountInput.setAttribute('aria-label', `مبلغ البند الإضافي ${number}`);
        if (cashAccountSelect) cashAccountSelect.setAttribute('aria-label', `صندوق البند الإضافي ${number}`);
        if (removeButton) removeButton.setAttribute('aria-label', `حذف البند الإضافي ${number}`);
    });
}

function syncIncomeLineCashAccount(line) {
    const element = line?.closest?.('[data-income-line]') || (line?.querySelector ? line : null);
    if (!element) return 'other';
    const purpose = String(element.querySelector('.income-line-purpose')?.value || 'other');
    const cashAccountSelect = element.querySelector('.income-line-cash-account');
    const hint = element.querySelector('.income-line-hint');
    if (cashAccountSelect) {
        const locked = purpose === 'development' || purpose === 'emergency' || crudIncomePurposeLocked(purpose);
        if (locked) cashAccountSelect.value = crudIncomePurposeCashAccount(purpose);
        cashAccountSelect.disabled = locked;
        if (typeof cashAccountSelect.setAttribute === 'function') {
            cashAccountSelect.setAttribute('aria-disabled', locked ? 'true' : 'false');
        }
    }
    if (hint) hint.textContent = getIncomePurposeCashHint(purpose, false);
    return purpose;
}

function handleIncomeLinePurposeChange(select) {
    syncIncomeLineCashAccount(select);
    previewIncomeAllocation();
}

function getIncomeExtraLines() {
    return incomeExtraLineElements().map(line => ({
        purpose: String(/** @type {any} */ (line.querySelector('.income-line-purpose'))?.value || ''),
        amount: Number(/** @type {any} */ (line.querySelector('.income-line-amount'))?.value),
        cashAccountCode: String(/** @type {any} */ (line.querySelector('.income-line-cash-account'))?.value || 'main')
    }));
}

function validateIncomeExtraLines(lines) {
    for (const line of lines) {
        if (!CRUD_EXTRA_INCOME_PURPOSES.includes(line.purpose)) {
            return { valid: false, message: 'اختر غرضًا صحيحًا لكل بند إضافي؛ الاشتراك يُسجل في البند الأساسي.', totalCents: 0 };
        }
        if (!Number.isFinite(line.amount) || line.amount <= 0) {
            return { valid: false, message: 'أدخل مبلغًا أكبر من صفر لكل بند إضافي أو احذفه.', totalCents: 0 };
        }
        if (!['main', 'development', 'emergency'].includes(line.cashAccountCode)) {
            return { valid: false, message: 'اختر صندوقًا صحيحًا لكل بند إضافي.', totalCents: 0 };
        }
        if ((line.purpose === 'development' && line.cashAccountCode !== 'development')
            || (line.purpose === 'emergency' && line.cashAccountCode !== 'emergency')) {
            return { valid: false, message: 'بند التطوير أو الصيانة الطارئة يتطلب صندوقه الخاص.', totalCents: 0 };
        }
    }
    const totalCents = lines.reduce((sum, line) => sum + Math.round(line.amount * 100), 0);
    return { valid: true, message: '', totalCents };
}

function clearIncomeExtraLines() {
    const container = document.getElementById('incomeExtraLines');
    if (container) container.innerHTML = '';
    const total = document.getElementById('incomeMixedTotal');
    if (total) {
        total.textContent = '';
        total.classList.add('hidden');
    }
}

function buildIncomePaymentRows(options) {
    const rows = [];
    const appendRow = (amount, month, purposeCode, cashAccountCode, settlementAdjustmentId = null) => {
        rows.push({ amount, month, purposeCode, cashAccountCode, settlementAdjustmentId });
    };
    if (options.isSubscription && options.allocation) {
        options.allocation.allocations.forEach(item => {
            appendRow(item.amount, item.month, 'subscription', options.cashAccountCode);
        });
    } else {
        appendRow(options.amount, options.month, options.purpose, options.cashAccountCode, options.settlementAdjustmentId || null);
    }
    (options.extraLines || []).forEach(line => {
        appendRow(line.amount, options.month, line.purpose, line.cashAccountCode);
    });

    const usesBatchReference = options.isSubscription || (options.extraLines || []).length > 0;
    const paymentReference = options.paymentReference;
    return rows.map((row, index) => {
        const batchNote = `دفعة موزعة ${paymentReference} (${index + 1}/${rows.length})`;
        const note = usesBatchReference
            ? [batchNote, options.notes].filter(Boolean).join(' · ')
            : options.notes;
        return {
            id: generateId(),
            residentId: options.residentId,
            amount: row.amount,
            month: row.month,
            date: options.paidAt,
            paymentMethod: options.paymentMethod,
            cashAccountCode: row.cashAccountCode,
            purposeCode: row.purposeCode,
            settlementAdjustmentId: row.settlementAdjustmentId || null,
            notes: note
        };
    });
}

function getIncomeBatchReference(payment) {
    return String(payment?.notes || '').match(/^دفعة موزعة\s+([A-Z0-9]+)\s+\(\d+\/\d+\)/i)?.[1] || '';
}

function getIncomeBatchPosition(payment) {
    const match = String(payment?.notes || '').match(/^دفعة موزعة\s+[A-Z0-9]+\s+\((\d+)\/(\d+)\)/i);
    if (!match) return null;
    const index = Number(match[1]);
    const total = Number(match[2]);
    return Number.isInteger(index) && Number.isInteger(total) && index >= 1 && total >= 1
        ? { index, total }
        : null;
}

function getIncomeBatchPayments(payment) {
    const reference = getIncomeBatchReference(payment);
    if (!reference) return [payment];
    return state.income.filter(item =>
        item.residentId === payment.residentId &&
        item.date === payment.date &&
        String(item.notes || '').startsWith('دفعة موزعة ' + reference + ' (')
    );
}

function isMixedIncomeBatch(payment) {
    const purposes = new Set(getIncomeBatchPayments(payment).map(item => crudIncomePurpose(item.purposeCode)));
    return purposes.size > 1;
}

function normalizeApartmentDigits(value) {
    return String(value ?? '').replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)).trim();
}

function normalizeApartmentNumberKey(value) {
    const normalized = normalizeApartmentDigits(value);
    return /^\d+$/.test(normalized)
        ? normalized.replace(/^0+(?=\d)/, '')
        : normalized.toLocaleLowerCase('ar-EG');
}

// نفس أسماء الأدوار اللي في خريطة العمارة (الدور الأول..العاشر) عشان الشاشتين يتكلموا بنفس اللغة.
// عرض بس: القيمة المخزنة على الشقة هي الرقم.
function getFloorLabel(floorNumber) {
    return floorBandLabel(floorNumber);
}

function updateResidentApartmentOptions(preferredApartment = '') {
    const floorSelect = /** @type {any} */ (document.getElementById('residentFloor'));
    const apartmentSelect = /** @type {any} */ (document.getElementById('residentApartment'));
    if (!floorSelect || !apartmentSelect) return;
    const floorNumber = Number(floorSelect.value);
    const currentResident = state.residents.find(item => item.id === editingResidentId);
    const options = [];
    if (Number.isInteger(floorNumber) && floorNumber >= 1 && floorNumber <= state.floorCount
        && Number.isInteger(state.apartmentsPerFloor) && state.apartmentsPerFloor > 0) {
        const firstApartment = (floorNumber - 1) * state.apartmentsPerFloor + 1;
        for (let unit = 0; unit < state.apartmentsPerFloor; unit += 1) {
            const number = String(firstApartment + unit);
            const occupied = state.residents.some(item =>
                item.id !== editingResidentId && normalizeApartmentNumberKey(item.apartmentNumber) === normalizeApartmentNumberKey(number)
            );
            if (!occupied) options.push(number);
        }
    }
    const keepCurrentApartment = currentResident
        && normalizeApartmentDigits(currentResident.floor || '') === normalizeApartmentDigits(floorSelect.value || '');
    const currentApartment = normalizeApartmentDigits(preferredApartment || (keepCurrentApartment ? currentResident.apartmentNumber : '') || '');
    if (currentApartment && !options.includes(currentApartment)) options.unshift(currentApartment);
    apartmentSelect.innerHTML = '<option value="">اختر رقم الشقة</option>' +
        options.map(number => '<option value="' + esc(number) + '">شقة ' + esc(number) + '</option>').join('');
    if (currentApartment && options.includes(currentApartment)) apartmentSelect.value = currentApartment;
}

function populateResidentFloorOptions(currentFloor = '') {
    const select = /** @type {any} */ (document.getElementById('residentFloor'));
    if (!select) return;
    const floors = [];
    for (let floor = 1; floor <= state.floorCount; floor += 1) floors.push(String(floor));
    const selectedFloor = normalizeApartmentDigits(currentFloor || '');
    if (selectedFloor && !floors.includes(selectedFloor)) floors.unshift(selectedFloor);
    select.innerHTML = '<option value="">اختر الدور</option>' +
        floors.map(floor => {
            const label = /^\d+$/.test(floor) ? getFloorLabel(floor) : floor;
            return '<option value="' + esc(floor) + '">' + esc(label) + '</option>';
        }).join('');
    select.value = selectedFloor;
}

function toggleResidentTenantFields() {
    const enabled = /** @type {HTMLInputElement | null} */ (document.getElementById('residentIsRented'))?.checked === true;
    const fields = document.getElementById('residentTenantFields');
    fields?.classList.toggle('hidden', !enabled);
    const tenantName = /** @type {HTMLInputElement | null} */ (document.getElementById('residentTenantName'));
    if (tenantName) tenantName.required = enabled;
}

// A price above zero for an apartment with no explicit billing start month would make the system
// count from the apartment's creation date. Ask for the start month before saving instead.
function residentHasBillingStart(resident) {
    return /^\d{4}-(0[1-9]|1[0-2])(-01)?$/.test(String(resident?.billingStartMonth || '').trim());
}

function residentNeedsBillingStartForPrice(resident, effectiveMonthKey, newAmount) {
    if (!resident || !(Number(newAmount) > 0)) return false;
    if (residentHasBillingStart(resident)) return false;
    return true;
}

// Fills the apartment form's billing start with the current month (one tap to accept) and explains why.
function suggestResidentBillingStart() {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('residentBillingStart'));
    if (input) {
        if (!input.value) input.value = getLocalMonthKey();
        input.focus?.();
    }
    toast('الاشتراك محتاج شهر بداية المحاسبة. حطّينا الشهر الحالي كاقتراح، عدّله لو لازم واضغط حفظ تاني. ده مطلوب مرة واحدة بس للشقة دي.', 'info');
}

/** Empty box wording: the apartment is saved with no monthly subscription, and that has to be on screen. */
const RESIDENT_EMPTY_AMOUNT_HELP = 'فاضي = هيتحفظ صفر، والشقة مش هيكون عليها اشتراك شهري.';

/** Keep the note under the subscription box true to what an empty box saves on a new apartment. */
function syncResidentAmountHelp() {
    const amountInput = /** @type {any} */ (document.getElementById('residentAmount'));
    const amountHelp = /** @type {any} */ (document.getElementById('residentAmountHelp'));
    if (!amountInput || !amountHelp || editingResidentId) return;
    if (String(amountInput.value || '').trim() === '') {
        amountHelp.textContent = RESIDENT_EMPTY_AMOUNT_HELP;
        amountHelp.classList.remove('hidden');
        amountInput.setAttribute('aria-describedby', 'residentAmountHelp');
    } else {
        amountHelp.textContent = '';
        amountHelp.classList.add('hidden');
        if (amountInput.getAttribute('aria-describedby') === 'residentAmountHelp') amountInput.removeAttribute('aria-describedby');
    }
}

/** Wire the note once: the number field rewrites its own value on input, so the check runs a tick later. */
function wireResidentAmountHelp() {
    const amountInput = /** @type {any} */ (document.getElementById('residentAmount'));
    if (!amountInput || amountInput.dataset.emptyAmountHelpWired === '1') return;
    amountInput.dataset.emptyAmountHelpWired = '1';
    const run = () => window.setTimeout(syncResidentAmountHelp, 0);
    amountInput.addEventListener('input', run);
    amountInput.addEventListener('change', run);
}

function openResidentModal(mode, id, options = {}) {
    if (!requireManager()) return false;
    const isEdit = mode === 'edit';
    if (!isEdit && (!state.floorCount || !state.apartmentsPerFloor)) {
        toast('حدد عدد الأدوار وعدد الشقق في إعدادات العقار أولًا.', 'error', { label: 'افتح الإعدادات', onClick: () => openSettingsModal() });
        return false;
    }
    editingResidentId = isEdit ? id : null;
    const amountInput = /** @type {any} */ (document.getElementById('residentAmount'));
    const historyButton = /** @type {any} */ (document.getElementById('manageSubscriptionRatesBtn'));
    /** @type {any} */ (document.getElementById('residentModalTitle')).textContent = isEdit ? 'تعديل بيانات الشقة' : 'شقة جديدة';
    if (isEdit) {
        const resident = state.residents.find(item => item.id === id);
        if (resident) {
            /** @type {any} */ (document.getElementById('residentName')).value = resident.name || '';
            populateResidentFloorOptions(resident.floor || '');
            updateResidentApartmentOptions(resident.apartmentNumber || '');
            /** @type {any} */ (document.getElementById('residentPhone')).value = resident.phone || '';
            const rentedInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentIsRented'));
            if (rentedInput) rentedInput.checked = resident.isRented === true;
            const tenantNameInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentTenantName'));
            if (tenantNameInput) tenantNameInput.value = resident.tenantName || '';
            const tenantPhoneInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentTenantPhone'));
            if (tenantPhoneInput) tenantPhoneInput.value = resident.tenantPhone || '';
            const leaseStartInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentLeaseStart'));
            if (leaseStartInput) leaseStartInput.value = resident.leaseStart || '';
            const leaseEndInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentLeaseEnd'));
            if (leaseEndInput) leaseEndInput.value = resident.leaseEnd || '';
            const rentInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentRentAmount'));
            if (rentInput) rentInput.value = resident.rentAmount ?? '';
            const depositInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentDepositAmount'));
            if (depositInput) depositInput.value = resident.depositAmount ?? '';
            toggleResidentTenantFields();
            amountInput.value = getCurrentSubscriptionAmount(resident);
            amountInput.readOnly = false;
            amountInput.removeAttribute('aria-readonly');
            const amountHelp = /** @type {any} */ (document.getElementById('residentAmountHelp'));
            if (amountHelp) {
                amountHelp.textContent = 'يمكنك تعديل الاشتراك مباشرة؛ سيُسجّل التغيير من الشهر الحالي مع الاحتفاظ بالسجل السابق. لاختيار شهر سريان آخر استخدم سجل الاشتراك.';
                amountHelp.classList.remove('hidden');
            }
            historyButton?.classList.remove('hidden');
            /** @type {any} */ (document.getElementById('residentNotes')).value = resident.notes || '';
            const billingInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentBillingStart'));
            if (billingInput) billingInput.value = String(resident.billingStartMonth || '').slice(0, 7);
        }
    } else {
        /** @type {any} */ (document.getElementById('residentForm')).reset();
        {
            // New apartments must state when billing starts; default to the current month so it is one tap to accept.
            const newBillingInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentBillingStart'));
            const currentKey = typeof monthLabelToKey === 'function' ? monthLabelToKey(getCurrentMonth()) : '';
            if (newBillingInput && currentKey) newBillingInput.value = currentKey.slice(0, 7);
        }
        populateResidentFloorOptions();
        updateResidentApartmentOptions();
        toggleResidentTenantFields();
        // مفيش اشتراك افتراضي بيتكتب لوحده: الخانة بتفتح فاضية والمدير هو اللي بيكتب القيمة.
        amountInput.value = '';
        amountInput.readOnly = false;
        amountInput.removeAttribute('aria-readonly');
        /** @type {any} */ (document.getElementById('residentAmountHelp'))?.classList.add('hidden');
        wireResidentAmountHelp();
        syncResidentAmountHelp();
        historyButton?.classList.add('hidden');
    }
    if (options.showModal !== false) openModal('residentModal');
    return true;
}

function editResident(id) { openResidentModal('edit', id); }

function openAssistantResidentDraft(draft, options = {}) {
    if (!requireManager()) return false;
    const editing = draft?.type === 'resident_edit' && draft?.residentId;
    if (openResidentModal(editing ? 'edit' : 'create', editing ? draft.residentId : undefined, options) === false) return false;
    const name = /** @type {HTMLInputElement | null} */ (document.getElementById('residentName'));
    const apartment = /** @type {HTMLSelectElement | null} */ (document.getElementById('residentApartment'));
    const phone = /** @type {HTMLInputElement | null} */ (document.getElementById('residentPhone'));
    const tenantName = /** @type {HTMLInputElement | null} */ (document.getElementById('residentTenantName'));
    const amount = /** @type {HTMLInputElement | null} */ (document.getElementById('residentAmount'));
    const billingStart = /** @type {HTMLInputElement | null} */ (document.getElementById('residentBillingStart'));
    const leaseStart = /** @type {HTMLInputElement | null} */ (document.getElementById('residentLeaseStart'));
    const leaseEnd = /** @type {HTMLInputElement | null} */ (document.getElementById('residentLeaseEnd'));
    if (name && draft?.name) name.value = String(draft.name);
    if (apartment && draft?.apartmentNumber) {
        updateResidentApartmentOptions();
        apartment.value = String(draft.apartmentNumber);
    }
    if (phone && draft?.phone) phone.value = String(draft.phone);
    if (tenantName && draft?.tenantName) tenantName.value = String(draft.tenantName);
    const tenantPhone = /** @type {HTMLInputElement | null} */ (document.getElementById('residentTenantPhone'));
    if (tenantPhone && draft?.tenantPhone) tenantPhone.value = String(draft.tenantPhone);
    if (amount && draft?.amount) amount.value = String(draft.amount);
    if (leaseStart && draft?.leaseStart) leaseStart.value = String(draft.leaseStart);
    if (leaseEnd && draft?.leaseEnd) leaseEnd.value = String(draft.leaseEnd);
    if (billingStart && draft?.billingStartMonth) {
        const match = String(draft.billingStartMonth).match(/(20\d{2})$/);
        const month = typeof monthLabelToKey === 'function' ? monthLabelToKey(draft.billingStartMonth) : '';
        billingStart.value = month || (match ? `${match[1]}-01` : '');
    }
    return true;
}

/**
 * The note a manager reads. A distributed payment is stored as
 * «دفعة موزعة <code> (1/2)»; the code is ours, not theirs, so the screen and
 * every export show words instead.
 */
function paymentNoteForDisplay(note) {
    const text = String(note || '');
    const match = text.match(/^دفعة موزعة\s+[A-Z0-9]+\s+\((\d+)\/(\d+)\)(?:\s*·\s*([\s\S]*))?$/i);
    if (!match) return text;
    const [, part, total, rest] = match;
    const label = `دفعة موزعة على ${arMonthsLabel(total)} · الجزء ${toArabicDigits(part)} من ${toArabicDigits(total)}`;
    return rest ? `${label} · ${rest}` : label;
}

/** Switches the apartment file between its four tabs without rebuilding it. */
function setApartmentFileTab(key) {
    const panels = document.getElementById('aptFilePanels');
    if (!panels) return;
    const wanted = String(key || 'summary');
    panels.querySelectorAll('[data-tab]').forEach(panel => {
        if (panel instanceof HTMLElement) panel.hidden = panel.dataset.tab !== wanted;
    });
    const file = panels.closest('.apt-file');
    const tabs = file ? file.querySelectorAll('.apt-file-tabs button') : [];
    tabs.forEach(tab => {
        if (tab instanceof HTMLElement) tab.setAttribute('aria-selected', String((tab.getAttribute('data-args') || '').includes(`"${wanted}"`)));
    });
}

function buildResidentProfileHtml(resident) {
    const currentMonth = getCurrentMonth();
    const currentMonthDisplay = displayMonth(currentMonth);
    const currentAmount = typeof getMonthlyDueAmountForMonth === 'function'
        ? getMonthlyDueAmountForMonth(resident, currentMonth) : getSubscriptionAmountForMonth(resident, currentMonth);
    const currentPaid = getMonthlyDuePaidAmount(resident.id, currentMonth);
    const currentOutstanding = getMonthOutstanding(resident, currentMonth);
    const isOverdue = currentOutstanding > 0 && isSubscriptionMonthOverdue(currentMonth);
    const currentNoDue = typeof isMonthNoDue === 'function' && isMonthNoDue(resident, currentMonth);
    const paymentStatus = currentNoDue
        ? { label: 'لا مستحق', className: 'text-slate-300 bg-slate-500/10 border-slate-500/25' }
        : currentOutstanding <= 0
        ? { label: 'مسدد بالكامل', className: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' }
        : isOverdue
            ? { label: 'متأخر عن السداد', className: 'text-rose-400 bg-rose-500/10 border-rose-500/20' }
            : { label: 'داخل مهلة السداد', className: 'text-sky-400 bg-sky-500/10 border-sky-500/20' };
    const debt = calculateCumulativeDebt(resident.id);
    const currentAdjustment = Math.max(0, getSubscriptionAmountForMonth(resident, currentMonth) - currentAmount);
    const residentAdjustments = getResidentAdjustments(resident.id);
    const tenantHtml = resident.isRented === true ? `
        <section class="app-input border border-amber-500/20 rounded-2xl p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
                <h4 class="text-xs font-black">بيانات المستأجر</h4>
                <span class="text-xs text-amber-300">مؤجرة</span>
            </div>
            <div class="grid grid-cols-2 gap-2 text-xs">
                <div><p class="text-xs text-slate-500">اسم المستأجر</p><p class="font-bold mt-1 break-words">${esc(resident.tenantName || '—')}</p></div>
                <div><p class="text-xs text-slate-500">هاتف المستأجر</p><p class="font-bold mt-1 break-words">${esc(resident.tenantPhone || '—')}</p></div>
                <div><p class="text-xs text-slate-500">بداية الإيجار</p><p class="font-bold mt-1">${esc(resident.leaseStart ? formatDate(resident.leaseStart) : '—')}</p></div>
                <div><p class="text-xs text-slate-500">نهاية الإيجار</p><p class="font-bold mt-1">${esc(resident.leaseEnd ? formatDate(resident.leaseEnd) : '—')}</p></div>
                <div><p class="text-xs text-slate-500">قيمة الإيجار</p><p class="font-bold mt-1">${resident.rentAmount == null ? '—' : fmtMoney(resident.rentAmount)}</p></div>
                <div><p class="text-xs text-slate-500">التأمين</p><p class="font-bold mt-1">${resident.depositAmount == null ? '—' : fmtMoney(resident.depositAmount)}</p></div>
            </div>
        </section>` : '';
    const unpaidMonths = (debt.unpaidMonths || []).map(month => ({
        month,
        amount: getMonthOutstanding(resident, month)
    }));
    const recentPayments = state.income
        .filter(payment => payment.residentId === resident.id)
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
        .slice(0, 10);
    const rateHistory = (Array.isArray(resident.subscriptionRateHistory) ? resident.subscriptionRateHistory : [])
        .slice()
        .sort((a, b) => String(b.changedAt || '').localeCompare(String(a.changedAt || '')))
        .slice(0, 6);
    const phone = String(resident.phone || '').replace(/[^0-9+]/g, '');
    const residentArg = esc(JSON.stringify(String(resident.id)));
    const arrearsHtml = unpaidMonths.length
        ? unpaidMonths.slice(0, 12).map(item => `
            <div class="flex items-center justify-between gap-3 py-2 border-b border-slate-700/40 last:border-0">
                <span class="text-xs">${esc(displayMonth(item.month))}</span>
                <strong class="text-xs text-rose-400 shrink-0">${fmtMoney(item.amount)}</strong>
            </div>`).join('') + (unpaidMonths.length > 12
                ? `<p class="text-xs text-slate-500 pt-2">تم عرض أقدم ١٢ شهرًا من أصل ${arMonthsLabel(unpaidMonths.length)}.</p>`
                : '')
        : '<p class="text-xs text-emerald-400 text-center py-3">لا توجد متأخرات مستحقة.</p>';
    const paymentsHtml = recentPayments.length
        ? recentPayments.map(payment => `
            <article class="app-input border rounded-xl p-3 space-y-1">
                <div class="flex justify-between items-start gap-3">
                    <div class="min-w-0">
                        <p class="text-xs font-bold">${esc(displayMonth(payment.month || '—'))}</p>
                        <p class="text-xs text-slate-500">${esc(getIncomePaymentMethodLabel(payment.paymentMethod))} · ${esc(formatDate(payment.date) || '—')}</p>
                    </div>
                    <strong class="text-xs text-emerald-400 shrink-0">${fmtMoney(payment.amount)}</strong>
                </div>
                ${payment.notes ? `<p class="apt-file-pay-note">${esc(paymentNoteForDisplay(payment.notes))}</p>` : ''}
            </article>`).join('')
        : '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا توجد تحصيلات مسجلة للشقة.</p></div>';
    const ratesHtml = rateHistory.length
        ? rateHistory.map(change => `
            <div class="flex items-center justify-between gap-3 py-2 border-b border-slate-700/40 last:border-0">
                <div class="min-w-0">
                    <p class="text-xs font-bold">${esc(displayMonth(monthKeyToLabel(String(change.effectiveMonth || '').slice(0, 7))) || '—')}</p>
                    <p class="text-xs text-slate-500">${esc(formatDate(change.changedAt) || '—')}</p>
                </div>
                <div class="text-start shrink-0">
                    <p class="text-xs font-bold">${fmtMoney(change.newMonthlyAmount)}</p>
                    <p class="text-xs text-slate-500">${change.previousMonthlyAmount == null ? 'قيمة تأسيسية' : 'بدلًا من ' + fmtMoney(change.previousMonthlyAmount)}</p>
                </div>
            </div>`).join('')
        : '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا توجد تغييرات تاريخية مسجلة.</p></div>';
    const adjustmentsHtml = residentAdjustments.length
        ? residentAdjustments.slice(0, 6).map(adjustment => `
            <div class="flex items-start justify-between gap-3 py-2 border-b border-slate-700/40 last:border-0">
                <div class="min-w-0">
                    <p class="text-xs font-bold">${esc(displayMonth(adjustmentMonthKeyToLabel(String(adjustment.effectiveMonth || '').slice(0, 7))) || '—')}</p>
                    <p class="text-xs text-slate-500 break-words">${esc(getAdjustmentKindLabel(adjustment.kind))}${adjustment.reason ? ' · ' + esc(adjustment.reason) : ''}</p>
                </div>
                <strong class="text-xs text-amber-300 shrink-0">${fmtMoney(adjustment.amount)}</strong>
            </div>`).join('')
        : '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا توجد إعفاءات أو تخفيضات أو تسويات مسجلة.</p></div>';

    // A months table for the last six months, so the file shows the running
    // balance the way a manager reads it, not one figure at a time.
    const monthRows = (() => {
        // Cairo months, like every other month key in the app; the device clock could be a day behind.
        const now = appNow();
        const rows = [];
        for (let back = 5; back >= 0; back--) {
            const date = new Date(now.getFullYear(), now.getMonth() - back, 1);
            const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            // Before the apartment started being billed there is nothing due, so those months stay out.
            const billingStart = String(getResidentBillingStartKey(resident) || '').slice(0, 10);
            if (billingStart && `${key}-01` < billingStart) continue;
            const label = monthKeyToLabel(key);
            if (!label) continue;
            // The due is the net due (after a waiver or discount), so a forgiven month never shows a remainder.
            const grossDue = getSubscriptionAmountForMonth(resident, label);
            const due = typeof getMonthlyDueAmountForMonth === 'function' ? getMonthlyDueAmountForMonth(resident, label) : grossDue;
            // Three different things, three different notes: a waiver or discount, an agreed settlement, a prior balance.
            const waived = typeof getAdjustmentAmountForMonth === 'function' ? getAdjustmentAmountForMonth(resident.id, label) : 0;
            const settled = typeof getSettlementAdjustmentForMonth === 'function' && getSettlementAdjustmentForMonth(resident.id, label)
                ? Math.max(0, Math.round((grossDue - due) * 100) / 100) : 0;
            const prior = typeof getPriorBalanceAmountForMonth === 'function' ? getPriorBalanceAmountForMonth(resident.id, label) : 0;
            const paid = getMonthlyDuePaidAmount(resident.id, label);
            rows.push({ label: displayMonth(label), due, waived, settled, prior, paid, outstanding: Math.max(0, due - paid), adjusted: !(typeof isMonthNoDue === 'function' ? isMonthNoDue(resident, label) : due <= 0 && paid <= 0) });
        }
        return rows.reverse();
    })();
    const monthRowsHtml = monthRows.map(row => {
        const settled = row.outstanding <= 0;
        return `<tr>
            <td data-label="الشهر">${esc(row.label)}</td>
            <td class="ds-num" data-label="المستحق">${fmtMoney(row.due)}${row.waived > 0 ? `<br><small class="text-slate-500">بعد إعفاء/تخفيض ${fmtMoney(row.waived)}</small>` : ''}${row.settled > 0 ? `<br><small class="text-slate-500">بعد تسوية متفق عليها ${fmtMoney(row.settled)}</small>` : ''}</td>
            <td class="ds-num" data-label="المدفوع">${fmtMoney(row.paid)}${row.prior > 0 ? `<br><small class="text-slate-500">منه تسوية رصيد سابق ${fmtMoney(row.prior)}</small>` : ''}</td>
            <td data-label="الحالة">${settled
                ? (row.due <= 0 && row.paid <= 0 && !row.adjusted ? '<span class="apt-file-pill">لا مستحق</span>' : '<span class="apt-file-pill is-ok">مسدد</span>')
                : `<span class="apt-file-pill is-danger">متبقي ${fmtMoney(row.outstanding)}</span>`}</td>
        </tr>`;
    }).join('');

    return `
        <div class="apt-file">
            <div class="apt-file-hero">
                <div class="apt-file-hero-top">
                    <div class="min-w-0">
                        <h3 class="apt-file-name">${esc(resident.name || 'بدون اسم')}</h3>
                        <p class="apt-file-meta">${[
                            resident.apartmentNumber ? 'شقة ' + toArabicDigits(resident.apartmentNumber) : '',
                            resident.floor ? floorBandLabel(resident.floor) : '',
                            resident.phone || ''
                        ].filter(Boolean).map(esc).join(' · ') || '—'}</p>
                    </div>
                    <span class="apt-file-status">${esc(paymentStatus.label)}</span>
                </div>
                <div class="apt-file-big">
                    <span>المتبقي</span>
                    <strong class="num">${fmtNum(currentOutstanding)}</strong>
                    <em>ج.م من ${fmtNum(currentAmount)}</em>
                </div>
                <div class="apt-file-mini">
                    <div><span>الاشتراك</span><b class="num">${fmtMoney(currentAmount)}</b></div>
                    <div><span>المدفوع — ${esc(currentMonthDisplay)}</span><b class="num is-ok">${fmtMoney(currentPaid)}</b></div>
                    <div><span>إجمالي المتأخرات</span><b class="num${debt.totalDebt > 0 ? ' is-danger' : ''}">${fmtMoney(debt.totalDebt)}</b></div>
                </div>
            </div>

            <nav class="apt-file-tabs" role="tablist">
                <button type="button" role="tab" aria-selected="true" data-on="click" data-action="setApartmentFileTab" data-args='["summary"]'>الملخص</button>
                <button type="button" role="tab" aria-selected="false" data-on="click" data-action="setApartmentFileTab" data-args='["account"]'>الحساب</button>
                <button type="button" role="tab" aria-selected="false" data-on="click" data-action="setApartmentFileTab" data-args='["payments"]'>التحصيلات</button>
                <button type="button" role="tab" aria-selected="false" data-on="click" data-action="setApartmentFileTab" data-args='["unit"]'>الوحدة</button>
            </nav>

            <div class="apt-file-panels" id="aptFilePanels">
                <section class="apt-file-panel" data-tab="summary">
                    <div class="apt-file-figures">
                        <div><span>قيمة الاشتراك</span><strong class="num">${fmtMoney(currentAmount)}</strong><em>شهريًا</em></div>
                        <div><span>المدفوع — ${esc(currentMonthDisplay)}</span><strong class="num is-ok">${fmtMoney(currentPaid)}</strong><em>من ${fmtMoney(currentAmount)}</em></div>
                        <div><span>المتبقي — ${esc(currentMonthDisplay)}</span><strong class="num${Number(currentOutstanding) > 0 ? ' is-danger' : ' is-ok'}">${fmtMoney(currentOutstanding)}</strong><em>${Number(currentOutstanding) > 0 ? 'لسه ما اتدفعش' : 'تم السداد'}</em></div>
                        <div><span>إجمالي المتأخرات</span><strong class="num${debt.totalDebt > 0 ? ' is-danger' : ''}">${fmtMoney(debt.totalDebt)}</strong><em>${arMonthsLabel(debt.count)}</em></div>
                    </div>
                    ${currentAdjustment > 0 ? `<p class="apt-file-note">إعفاءات وتخفيضات وتسويات ${esc(currentMonthDisplay)}: ${fmtMoney(currentAdjustment)}</p>` : ''}
                    <h4 class="apt-file-heading">حساب الشهور</h4>
                    <div class="ds-table-wrap ds-table-wrap--cards" role="region" aria-label="حساب الشهور" tabindex="0">
                        <table class="ds-table ds-table--wrap ds-table--cards">
                            <thead><tr><th scope="col">الشهر</th><th scope="col" class="ds-num">المستحق</th><th scope="col" class="ds-num">المدفوع</th><th scope="col">الحالة</th></tr></thead>
                            <tbody>${monthRowsHtml}</tbody>
                        </table>
                    </div>
                </section>

                <section class="apt-file-panel" data-tab="account" hidden>
                    <div class="apt-file-list-head"><h4 class="apt-file-heading">الشهور المتأخرة</h4><strong class="num is-danger">${fmtMoney(debt.totalDebt)}</strong></div>
                    ${arrearsHtml}
                    <div class="apt-file-list-head"><h4 class="apt-file-heading">الإعفاءات والتخفيضات والتسويات</h4><span>${fmtNum(residentAdjustments.length)} تسجيل</span></div>
                    ${adjustmentsHtml}
                    <div class="apt-file-list-head"><h4 class="apt-file-heading">سجل تغييرات الاشتراك</h4><span>آخر ${fmtNum(rateHistory.length)}</span></div>
                    ${ratesHtml}
                    <div class="apt-file-actions">
                        <button type="button" data-on="click" data-action="openAdjustmentFromProfile" data-args='[${residentArg}]' class="apt-file-action"><i class="fa-solid fa-percent" aria-hidden="true"></i> إعفاء أو تخفيض</button>
                        <button type="button" data-on="click" data-action="openSubscriptionRatesFromProfile" data-args='[${residentArg}]' class="apt-file-action"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> سجل الاشتراك</button>
                        <button type="button" data-on="click" data-action="openResidentStatementFromProfile" data-args='[${residentArg}]' class="apt-file-action"><i class="fa-solid fa-file-invoice" aria-hidden="true"></i> كشف حساب</button>
                    </div>
                </section>

                <section class="apt-file-panel" data-tab="payments" hidden>
                    <div class="apt-file-list-head"><h4 class="apt-file-heading">آخر التحصيلات</h4><span>آخر ${fmtNum(recentPayments.length)}</span></div>
                    ${paymentsHtml}
                </section>

                <section class="apt-file-panel" data-tab="unit" hidden>
                    <div class="apt-file-grid">
                        <div><span>رقم الهاتف</span><b>${esc(resident.phone || 'غير مسجل')}</b></div>
                        <div><span>تاريخ إضافة الشقة</span><b>${esc(formatDate(resident.createdAt) || '—')}</b></div>
                        <div><span>بداية المحاسبة</span><b>${esc(displayMonth(monthKeyToLabel(getResidentBillingStartKey(resident))) || '—')}</b></div>
                    </div>
                    ${tenantHtml}
                    ${(() => {
                        const suspendedNote = typeof residentBillingStatusNote === 'function' ? residentBillingStatusNote(resident) : '';
                        if (!suspendedNote) return '';
                        const detail = typeof getResidentBillingPeriod === 'function' ? getResidentBillingPeriod(resident) : null;
                        return `<p class="apt-file-note">${esc(suspendedNote)}${detail && detail.note ? ' · ' + esc(detail.note) : ''}</p>`;
                    })()}
                    ${resident.notes ? `<p class="apt-file-note"><strong>ملاحظات:</strong> ${esc(resident.notes)}</p>` : ''}
                    <div class="apt-file-actions">
                        <button type="button" data-on="click" data-action="editResidentFromProfile" data-args='[${residentArg}]' class="apt-file-action"><i class="fa-solid fa-pen" aria-hidden="true"></i> تعديل بيانات الشقة</button>
                    </div>
                    <section class="resident-profile-danger">
                        <div class="resident-profile-danger-copy">
                            <h4>حذف الشقة</h4>
                            <p>حذف نهائي ولا يمكن التراجع عنه، ولا يُسمح به لشقة عليها تحصيلات أو تسويات. الشقة اللي مالكها مشي تُعلَّق بدل حذفها.</p>
                        </div>
                        <button type="button" data-on="click" data-action="deleteResident" data-args='[${residentArg}]' aria-label="حذف الشقة ${esc(typeof toArabicDigits === 'function' ? toArabicDigits(resident.apartmentNumber || '') : (resident.apartmentNumber || ''))}" class="resident-profile-danger-btn"><i class="fa-solid fa-trash ml-1"></i> حذف الشقة</button>
                    </section>
                </section>
            </div>

            <div class="apt-file-foot">
                <button type="button" data-on="click" data-action="openResidentIncomeFromProfile" data-args='[${residentArg}]' class="apt-file-pay"><i class="fa-solid fa-coins" aria-hidden="true"></i> تسجيل تحصيل</button>
                ${phone ? `<a class="apt-file-call" href="tel:${esc(phone)}" aria-label="الاتصال بـ ${esc(resident.name)}"><i class="fa-solid fa-phone" aria-hidden="true"></i> اتصال</a>` : ''}
                ${phone && debt.totalDebt > 0 ? `<button type="button" data-on="click" data-action="sendWhatsAppReminderFromProfile" data-args='[${residentArg}]' class="apt-file-call"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> تذكير</button>` : ''}
            </div>

        </div>`;
}

function openResidentProfile(residentId) {
    if (!requireManager()) return;
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) {
        toast('تعذر العثور على الشقة. حدّث البيانات ثم حاول مرة أخرى.', 'error');
        return;
    }
    const content = /** @type {any} */ (document.getElementById('residentProfileContent'));
    if (!content) {
        toast('تعذر فتح ملف الشقة. أعد تحميل الصفحة وحاول مرة أخرى.', 'error');
        return;
    }
    content.innerHTML = buildResidentProfileHtml(resident);
    openModal('residentProfileModal');
}

function openResidentIncomeFromProfile(residentId) {
    if (!requireManager()) return;
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) {
        toast('تعذر العثور على الشقة. حدّث البيانات ثم حاول مرة أخرى.', 'error');
        return;
    }
    if (typeof populateSelects === 'function') populateSelects();
    const residentSelect = /** @type {any} */ (document.getElementById('incomeResident'));
    const amountInput = /** @type {any} */ (document.getElementById('incomeAmount'));
    const monthSelect = /** @type {any} */ (document.getElementById('incomeMonth'));
    const paymentMethodSelect = /** @type {any} */ (document.getElementById('incomePaymentMethod'));
    const notesInput = /** @type {any} */ (document.getElementById('incomeNotes'));
    if (!residentSelect || !amountInput || !monthSelect || !paymentMethodSelect) {
        toast('تعذر تجهيز نموذج التحصيل. أعد تحميل الصفحة وحاول مرة أخرى.', 'error');
        return;
    }
    residentSelect.value = residentId;
    refreshIncomeMonthOptions(residentId, getCurrentMonth());
    monthSelect.value = getCurrentMonth();
    applyDefaultIncomePaymentMethod();
    const purposeSelect = /** @type {HTMLSelectElement} */ (document.getElementById('incomePurpose'));
    if (purposeSelect) purposeSelect.value = 'subscription';
    if (notesInput) notesInput.value = '';
    incomeSelectedMonths = new Set();
    incomeAmountManual = false;
    selectFirstUnpaidIncomeMonth(resident);
    renderIncomeMonthsGrid(resident);
    syncIncomeAmountFromSelection();
    syncIncomePurposeUi();
    syncIncomePurposeCashAccount('incomePurpose', 'incomeCashAccount', {
        resetUnlocked: true,
        hintId: 'incomePurposeCashHint'
    });
    renderIncomeResidentSummary();
    if (typeof previewIncomeAllocation === 'function') previewIncomeAllocation();
    closeModal('residentProfileModal');
    openModal('incomeModal');
}

function editResidentFromProfile(residentId) {
    if (!requireManager()) return;
    closeModal('residentProfileModal');
    editResident(residentId);
}

function openSubscriptionRatesFromProfile(residentId) {
    if (!requireManager()) return;
    closeModal('residentProfileModal');
    openSubscriptionRateModal(residentId);
}

function sendWhatsAppReminderFromProfile(residentId) {
    if (!requireManager()) return;
    closeModal('residentProfileModal');
    sendWhatsAppReminder(residentId);
}

function openResidentStatementFromProfile(residentId) {
    if (!requireManager()) return;
    closeModal('residentProfileModal');
    switchTab('reports');
    jumpToReportPanel('residentStatementCard');
    const select = /** @type {any} */ (document.getElementById('statementResidentSelect'));
    if (select) select.value = residentId;
    generateResidentStatement();
}

let adjustmentResidentId = null;
let editingAdjustmentId = null;
const ADJUSTMENT_KIND_LABELS = { waiver: 'إعفاء', discount: 'تخفيض', settlement: 'تسوية', prior_balance: 'تسوية رصيد سابق' };
const ADJUSTMENT_FORM_KINDS = ['waiver', 'discount', 'settlement', 'prior_balance'];
const PRIOR_BALANCE_DEFAULT_REASON = 'رصيد من فترة قبل التطبيق';

function isPriorBalanceEnabled() {
    return state.priorBalanceEnabled !== false;
}

/** Kinds the form may use right now: the prior balance only appears once its flag is on. */
function getAvailableAdjustmentKinds() {
    return ADJUSTMENT_FORM_KINDS.filter(kind => kind !== 'prior_balance' || isPriorBalanceEnabled());
}

function syncAdjustmentKindOptions() {
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentKind'));
    const option = select?.querySelector('option[value="prior_balance"]');
    if (!option) return;
    const enabled = isPriorBalanceEnabled();
    /** @type {HTMLOptionElement} */ (option).hidden = !enabled;
    /** @type {HTMLOptionElement} */ (option).disabled = !enabled;
}

/**
 * Checks a prior balance before it is saved. Returns { ok, message, maxAmount }.
 * The cap is the due after discounts (or the settlement amount) minus the cash already received.
 */
function validatePriorBalanceInput(resident, monthKey, amount, excludeId = '') {
    const label = adjustmentMonthKeyToLabel(monthKey);
    const maxAmount = getPriorBalanceMaxAmount(resident.id, label, excludeId);
    const fail = message => ({ ok: false, message, maxAmount });
    if (!isPriorBalanceEnabled()) return fail('تسوية الرصيد السابق غير مفعّلة.');
    const startKey = getIncomeBillingStartKey(resident);
    if (startKey && monthKey < startKey) return fail('لا يمكن تسجيل رصيد سابق قبل بداية محاسبة الشقة.');
    if (!(Number(amount) > 0)) return fail('المبلغ يجب أن يكون أكبر من صفر.');
    if (Math.round(getMonthlyDueAmountForMonth(resident, label) * 100) <= 0) return fail('لا يوجد اشتراك مستحق لهذا الشهر.');
    const duplicate = (Array.isArray(state.adjustments) ? state.adjustments : []).some(item =>
        item.residentId === resident.id && item.kind === 'prior_balance'
        && String(item.effectiveMonth).slice(0, 7) === monthKey && item.id !== excludeId);
    if (duplicate) return fail('يوجد رصيد سابق مسجل لهذا الشهر بالفعل. عدّله أو احذفه أولًا.');
    if (Math.round(Number(amount) * 100) > Math.round(maxAmount * 100)) {
        return fail(`الحد الأقصى للتسوية في هذا الشهر ${formatSubscriptionAmount(maxAmount)} ج.م (المستحق ناقص المدفوع نقدًا).`);
    }
    return { ok: true, message: '', maxAmount };
}

/**
 * A new subscription rate may not make a month cost less than a settlement in it, or less than a
 * prior balance plus cash. A discount or waiver larger than the rate counts as zero and is left alone.
 */
function getPriorBalanceRateConflict(resident, effectiveMonthKey, monthlyAmount) {
    if (!resident) return null;
    const effectiveDate = `${effectiveMonthKey}-01`;
    const rates = (Array.isArray(resident.subscriptionRates) ? resident.subscriptionRates : [])
        .filter(rate => rate.effectiveMonth !== effectiveDate)
        .concat([{ effectiveMonth: effectiveDate, monthlyAmount }])
        .sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
    const simulated = { ...resident, subscriptionRates: rates };
    const priorBalanceOn = isPriorBalanceEnabled();
    const ordered = (Array.isArray(state.adjustments) ? state.adjustments : [])
        .filter(adjustment => adjustment.residentId === resident.id)
        .sort((a, b) => String(a.effectiveMonth || '').localeCompare(String(b.effectiveMonth || '')));
    for (const adjustment of ordered) {
        const monthKey = String(adjustment.effectiveMonth).slice(0, 7);
        if (monthKey < effectiveMonthKey) continue;
        const label = adjustmentMonthKeyToLabel(monthKey);
        if (adjustment.kind === 'settlement') {
            // A settled month's due IS the settlement, so compare with the plain rate instead,
            // the same rule the backup check applies.
            const rateCents = Math.round((Number(getSubscriptionAmountForMonth(simulated, label)) || 0) * 100);
            if (Math.round(Number(adjustment.amount) * 100) > rateCents) {
                return { kind: 'settlement', label, due: rateCents / 100, amount: Number(adjustment.amount) };
            }
        } else if (adjustment.kind === 'prior_balance' && priorBalanceOn) {
            const dueCents = Math.round(getMonthlyDueAmountForMonth(simulated, label) * 100);
            const paidCents = Math.round((Number(adjustment.amount) + getMonthlyCashPaidAmount(resident.id, label)) * 100);
            if (paidCents > dueCents) return { kind: 'prior_balance', label, due: dueCents / 100, amount: Number(adjustment.amount) };
        }
    }
    return null;
}

function priorBalanceRateConflictMessage(conflict) {
    if (conflict.kind === 'settlement') {
        return `لا يمكن تغيير الاشتراك: يوجد تسوية بمبلغ ${formatSubscriptionAmount(conflict.amount)} ج.م في ${conflict.label} وهي أكبر من الاشتراك الجديد (${formatSubscriptionAmount(conflict.due)} ج.م). عدّل أو احذف التسوية أولًا.`;
    }
    return `التسوية أكبر من مستحق الشهر الجديد (${conflict.label}: ${formatSubscriptionAmount(conflict.due)} ج.م). عدّل أو احذف الرصيد السابق أولًا.`;
}

function getAdjustmentKindLabel(kind) {
    return ADJUSTMENT_KIND_LABELS[kind] || 'تسوية';
}

function adjustmentMonthKeyToLabel(monthKey) {
    const [year, month] = String(monthKey || '').split('-');
    const name = monthsNames[Number(month) - 1];
    return name && year ? `${name} ${year}` : String(monthKey || '');
}

function getResidentAdjustments(residentId) {
    return (Array.isArray(state.adjustments) ? state.adjustments : [])
        .filter(adjustment => adjustment.residentId === residentId)
        .sort((a, b) => String(b.effectiveMonth || '').localeCompare(String(a.effectiveMonth || '')));
}

function getAdjustmentMonthDue(resident, monthKey) {
    if (!resident || !isValidEffectiveMonth(monthKey)) return 0;
    return Number(getSubscriptionAmountForMonth(resident, adjustmentMonthKeyToLabel(monthKey))) || 0;
}

function getAdjustedTotalForMonth(residentId, monthKey, excludeId = null) {
    const prefix = `${monthKey}-01`;
    return getResidentAdjustments(residentId)
        .filter(adjustment => adjustment.effectiveMonth === prefix && adjustment.id !== excludeId
            && ['waiver', 'discount'].includes(adjustment.kind))
        .reduce((sum, adjustment) => {
            const amount = Number(adjustment.amount);
            return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
        }, 0) / 100;
}

function updateAdjustmentKindChange() {
    updateAdjustmentFormState();
    updateAdjustmentDueHint();
}

function updateAdjustmentDueHint() {
    const resident = state.residents.find(item => item.id === adjustmentResidentId);
    const hint = document.getElementById('adjustmentDueHint');
    const monthInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentMonth'));
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentAmount'));
    if (!resident || !hint || !monthInput) return;
    const monthKey = monthInput.value;
    if (!isValidEffectiveMonth(monthKey)) {
        hint.textContent = 'اختر شهر الاستحقاق.';
        hint.className = 'text-xs text-slate-400';
        return;
    }
    const dueCents = Math.round(getAdjustmentMonthDue(resident, monthKey) * 100);
    const existingCents = Math.round(getAdjustedTotalForMonth(resident.id, monthKey, editingAdjustmentId) * 100);
    if (String(/** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentKind'))?.value) === 'prior_balance') {
        const label = adjustmentMonthKeyToLabel(monthKey);
        const dueNow = getMonthlyDueAmountForMonth(resident, label);
        const cashPaid = getMonthlyCashPaidAmount(resident.id, label);
        const max = getPriorBalanceMaxAmount(resident.id, label, editingAdjustmentId || '');
        const typed = Number(amountInput?.value);
        const check = Number.isFinite(typed) && typed > 0 ? validatePriorBalanceInput(resident, monthKey, typed, editingAdjustmentId || '') : null;
        const remaining = Number.isFinite(typed) && typed > 0 ? Math.max(0, dueNow - cashPaid - typed) : null;
        hint.textContent = (check && !check.ok ? check.message + ' · ' : '')
            + `مستحق الشهر: ${formatSubscriptionAmount(dueNow)} · مدفوع نقدًا: ${formatSubscriptionAmount(cashPaid)} · الحد الأقصى للتسوية: ${formatSubscriptionAmount(max)}`
            + (remaining === null ? '' : ` · المتبقي بعد التسوية: ${formatSubscriptionAmount(remaining)}`);
        hint.className = check && !check.ok ? 'text-xs text-rose-400' : 'text-xs text-slate-400';
        return;
    }
    const entered = Number(amountInput?.value);
    const enteredCents = Number.isFinite(entered) && entered > 0 ? Math.round(entered * 100) : 0;
    const kind = String(/** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentKind'))?.value || 'waiver');
    if (kind === 'settlement') {
        const settlement = (state.adjustments || []).find(item => item.residentId === resident.id
            && item.effectiveMonth === `${monthKey}-01` && item.kind === 'settlement' && item.id !== editingAdjustmentId);
        const subscriptionPaidCents = Math.round(getPaidAmountForMonth(resident.id, adjustmentMonthKeyToLabel(monthKey)) * 100);
        const settlementPaidCents = editingAdjustmentId && typeof getSettlementPaidAmount === 'function'
            ? Math.round(getSettlementPaidAmount(editingAdjustmentId) * 100) : 0;
        // Product rule: user approved 2026-11-26 02:22 EET ("ما نحسبلوش مرتين")
        // and 02:38 EET ("موافقك يابطل").
        // Subscription payments no longer block a
        // settlement; they count toward it, so the agreement must at least cover them.
        const priorBalanceCents = Math.round(getPriorBalanceAmountForMonth(resident.id, adjustmentMonthKeyToLabel(monthKey)) * 100);
        const collectedCents = settlementPaidCents + subscriptionPaidCents + priorBalanceCents;
        const valid = !settlement && existingCents === 0
            && enteredCents > 0 && enteredCents >= collectedCents && enteredCents <= dueCents;
        hint.textContent = settlement
            ? 'يوجد اتفاق تسوية لهذا الشهر بالفعل.'
            : existingCents > 0
                ? 'لا يمكن إنشاء تسوية مع وجود إعفاء/تخفيض مسجل لهذا الشهر.'
                : enteredCents <= 0
                    ? `المتاح للتسوية: ${formatSubscriptionAmount((dueCents - collectedCents) / 100)} ج.م · أدخل مبلغًا أكبر من صفر.`
                    : enteredCents < collectedCents
                        ? `لا يمكن خفض الاتفاق عن إجمالي ما تم تحصيله (${formatSubscriptionAmount(collectedCents / 100)} ج.م).`
                        : enteredCents > dueCents
                            ? `مبلغ التسوية يتجاوز مستحق الشهر (${formatSubscriptionAmount(dueCents / 100)} ج.م).`
                            : `المتاح للتسوية: ${formatSubscriptionAmount((dueCents - collectedCents) / 100)} ج.م · المدفوع مسبقًا: ${formatSubscriptionAmount(collectedCents / 100)} ج.م · المتبقي بعد هذا المبلغ: ${formatSubscriptionAmount(Math.max(0, enteredCents - collectedCents) / 100)} ج.م`;
        hint.className = valid ? 'text-xs text-slate-400' : 'text-xs text-rose-400';
        return;
    }
    const remainingCents = dueCents - existingCents - enteredCents;
    hint.textContent = `مستحق ${adjustmentMonthKeyToLabel(monthKey)}: ${formatSubscriptionAmount(dueCents / 100)} ج.م · المسجل من إعفاءات وتخفيضات: ${formatSubscriptionAmount(existingCents / 100)} ج.م · المتبقي بعد هذا المبلغ: ${formatSubscriptionAmount(Math.max(0, remainingCents) / 100)} ج.م`;
    hint.className = remainingCents < 0 ? 'text-xs text-rose-400' : 'text-xs text-slate-400';
}

function updateAdjustmentFormState() {
    const editing = editingAdjustmentId
        ? (Array.isArray(state.adjustments) ? state.adjustments : []).find(item => item.id === editingAdjustmentId)
        : null;
    const title = document.getElementById('adjustmentFormTitle');
    const cancel = document.getElementById('adjustmentCancelEdit');
    const save = document.getElementById('adjustmentSaveButton');
    const kind = String(/** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentKind'))?.value || editing?.kind || 'waiver');
    const label = kind === 'prior_balance' ? 'تسوية الرصيد السابق' : kind === 'settlement' ? 'التسوية' : 'الإعفاء أو التخفيض';
    if (title) title.textContent = editing ? 'تعديل ' + label : 'تسجيل ' + label;
    const reasonInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentReason'));
    if (reasonInput && !editing && kind === 'prior_balance' && !reasonInput.value.trim()) reasonInput.value = PRIOR_BALANCE_DEFAULT_REASON;
    else if (reasonInput && !editing && kind !== 'prior_balance' && reasonInput.value === PRIOR_BALANCE_DEFAULT_REASON) reasonInput.value = '';
    if (cancel) cancel.classList.toggle('hidden', !editing);
    if (save) save.textContent = editing ? 'حفظ التعديل' : kind === 'prior_balance' ? 'حفظ تسوية الرصيد السابق' : kind === 'settlement' ? 'حفظ اتفاق التسوية' : 'حفظ الإعفاء/التخفيض';
}

function renderAdjustmentList(resident) {
    const body = document.getElementById('adjustmentListBody');
    if (!body) return;
    const list = getResidentAdjustments(resident.id).filter(item => item.kind !== 'prior_balance' || isPriorBalanceEnabled());
    const count = document.getElementById('adjustmentListCount');
    if (count) count.textContent = list.length ? `${fmtNum(list.length)} تسجيل` : '';
    // The nowrap column headers make the table wider than a phone, which pushed the
    // centred empty message partly out of view. With no rows the headers and min width are dropped.
    const tbl = body.closest('table');
    tbl?.querySelector('thead')?.classList.toggle('hidden', !list.length);
    if (!list.length) {
        body.innerHTML = '<tr><td colspan="5" class="ds-table-empty">لا توجد إعفاءات أو تخفيضات أو تسويات مسجلة.</td></tr>';
        return;
    }
    body.innerHTML = list.map(adjustment => {
        const monthKey = String(adjustment.effectiveMonth || '').slice(0, 7);
        const monthLabel = adjustmentMonthKeyToLabel(monthKey);
        const kindLabel = getAdjustmentKindLabel(adjustment.kind);
        const argument = esc(JSON.stringify(String(adjustment.id)));
        const settlementPaid = adjustment.kind === 'settlement' ? getSettlementPaidAmount(adjustment.id) : 0;
        const settlementRemaining = adjustment.kind === 'settlement'
            ? getSettlementRemainingAmount(adjustment) : 0;
        const amountCell = adjustment.kind === 'settlement'
            ? `<strong>${formatSubscriptionAmount(adjustment.amount)} ج.م</strong><span class="block ds-cell-muted">مدفوع ${formatSubscriptionAmount(settlementPaid)} · متبقٍ ${formatSubscriptionAmount(settlementRemaining)}</span>`
            : `${formatSubscriptionAmount(adjustment.amount)} ج.م`;
        return `<tr>
            <td data-label="الشهر">${esc(monthLabel || '—')}</td>
            <td data-label="النوع">${esc(kindLabel)}</td>
            <td class="ds-num font-bold" data-label="المبلغ">${amountCell}</td>
            <td class="ds-cell-wrap" data-label="السبب">${esc(adjustment.reason || '—')}</td>
            <td data-label="إجراءات">
                <button type="button" data-on="click" data-action="editAdjustment" data-args='[${argument}]' aria-label="تعديل ${esc(kindLabel)} شهر ${esc(monthLabel)}" class="icon-action rounded-lg text-sky-400 hover:text-sky-300 hover:bg-sky-500/10"><i class="fa-solid fa-pen"></i></button>
                <button type="button" data-on="click" data-action="deleteAdjustment" data-args='[${argument}]' aria-label="حذف ${esc(kindLabel)} شهر ${esc(monthLabel)}" class="icon-action rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"><i class="fa-solid fa-trash"></i></button>
            </td>
        </tr>`;
    }).join('');
}

function resetAdjustmentForm() {
    editingAdjustmentId = null;
    const form = /** @type {HTMLFormElement | null} */ (document.getElementById('adjustmentForm'));
    form?.reset();
    const kindSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentKind'));
    if (kindSelect) kindSelect.disabled = false;
    const monthInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentMonth'));
    if (monthInput) monthInput.disabled = false;
    if (monthInput) monthInput.value = getLocalMonthKey();
    updateAdjustmentFormState();
    updateAdjustmentDueHint();
}

function openAdjustmentModal(residentId, options = {}) {
    if (!requireManager()) return false;
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) {
        toast('تعذر العثور على الشقة. حدّث البيانات ثم حاول مرة أخرى.', 'error');
        return false;
    }
    adjustmentResidentId = resident.id;
    editingAdjustmentId = null;
    syncAdjustmentKindOptions();
    const form = /** @type {HTMLFormElement | null} */ (document.getElementById('adjustmentForm'));
    form?.reset();
    const kindSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentKind'));
    if (kindSelect) kindSelect.disabled = false;
    const monthInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentMonth'));
    if (monthInput) {
        monthInput.disabled = false;
        const createdMonth = getIncomeBillingStartKey(resident);
        if (createdMonth) monthInput.min = createdMonth;
        else monthInput.removeAttribute('min');
        monthInput.value = getLocalMonthKey();
    }
    const summary = document.getElementById('adjustmentResidentSummary');
    if (summary) {
        summary.textContent = `${resident.name} · ${formatApartmentLabelArabic(resident.apartmentNumber)} · الاشتراك الحالي ${formatSubscriptionAmount(getCurrentSubscriptionAmount(resident))} ج.م`;
    }
    renderAdjustmentList(resident);
    updateAdjustmentFormState();
    updateAdjustmentDueHint();
    if (options.showModal !== false) openModal('adjustmentModal');
    return true;
}

function openAssistantAdjustmentDraft(draft, options = {}) {
    if (!requireManager() || !draft?.resident?.id) return false;
    if (openAdjustmentModal(draft.resident.id, options) === false) return false;
    const kind = /** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentKind'));
    const month = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentMonth'));
    const amount = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentAmount'));
    const reason = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('adjustmentReason'));
    if (kind) kind.value = getAvailableAdjustmentKinds().includes(draft.kind) ? draft.kind : 'waiver';
    if (month && typeof monthLabelToKey === 'function') month.value = monthLabelToKey(draft.month)?.slice(0, 7) || month.value;
    if (amount) amount.value = String(draft.amount || '');
    if (reason) reason.value = draft.reason || 'أُعدّ بناءً على طلب المدير عبر عم عبده — اكتب أو راجع السبب قبل الحفظ.';
    updateAdjustmentFormState();
    updateAdjustmentDueHint();
    return true;
}

function openAdjustmentFromProfile(residentId) {
    if (!requireManager()) return;
    closeModal('residentProfileModal');
    openAdjustmentModal(residentId);
}

function editAdjustment(id) {
    if (!requireManager()) return;
    const adjustment = (Array.isArray(state.adjustments) ? state.adjustments : []).find(item => item.id === id);
    if (!adjustment || adjustment.residentId !== adjustmentResidentId) return;
    editingAdjustmentId = adjustment.id;
    const kindSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentKind'));
    if (kindSelect) kindSelect.value = getAvailableAdjustmentKinds().includes(adjustment.kind) ? adjustment.kind : 'waiver';
    const monthInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentMonth'));
    if (monthInput) monthInput.value = String(adjustment.effectiveMonth || '').slice(0, 7);
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentAmount'));
    if (amountInput) amountInput.value = String(Number(adjustment.amount) || '');
    const reasonInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentReason'));
    if (reasonInput) reasonInput.value = adjustment.reason || '';
    const hasPayments = adjustment.kind === 'settlement'
        && typeof getSettlementPaidAmount === 'function'
        && getSettlementPaidAmount(adjustment.id) > 0;
    if (kindSelect) kindSelect.disabled = hasPayments;
    if (monthInput) monthInput.disabled = hasPayments;
    updateAdjustmentFormState();
    updateAdjustmentDueHint();
    reasonInput?.focus();
}

function cancelAdjustmentEdit() {
    if (!requireManager()) return;
    resetAdjustmentForm();
}

async function handleAdjustmentSubmit(event) {
    if (!requireManager()) return;
    event.preventDefault();
    if (!crudAssistantOperationReady('adjustment')) return;
    const resident = state.residents.find(item => item.id === adjustmentResidentId);
    if (!resident) {
        toast('تعذر العثور على الشقة. أعد فتح نافذة الإعفاء والتخفيض.', 'error');
        return;
    }
    const kindSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentKind'));
    const monthInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentMonth'));
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentAmount'));
    const reasonInput = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentReason'));
    const kind = String(kindSelect?.value || '');
    const monthKey = String(monthInput?.value || '');
    const amount = Number(amountInput?.value);
    const reason = String(reasonInput?.value || '').trim();

    if (!getAvailableAdjustmentKinds().includes(kind)) {
        toast('اختر نوع الإعفاء أو التخفيض أو التسوية.', 'error');
        return;
    }
    if (!isValidEffectiveMonth(monthKey)) {
        toast('اختر شهرًا صحيحًا للاستحقاق.', 'error');
        return;
    }
    const createdMonth = getIncomeBillingStartKey(resident);
    if (createdMonth && monthKey < createdMonth) {
        toast('لا يمكن تسجيل تسوية أو إعفاء قبل بداية محاسبة الشقة.', 'error');
        return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
        toast('المبلغ يجب أن يكون أكبر من صفر.', 'error');
        return;
    }
    if (!reason) {
        toast('اكتب سبب الإجراء.', 'error');
        return;
    }

    const dueCents = Math.round(getAdjustmentMonthDue(resident, monthKey) * 100);
    if (dueCents <= 0) {
        toast('لا يوجد اشتراك مستحق لهذا الشهر.', 'error');
        return;
    }
    const editedRow = editingAdjustmentId
        ? (Array.isArray(state.adjustments) ? state.adjustments : []).find(item => item.id === editingAdjustmentId)
        : null;
    if (editedRow && (editedRow.kind === 'prior_balance') !== (kind === 'prior_balance')) {
        toast('لا يمكن تغيير نوع الرصيد السابق. احذفه وسجّله من جديد.', 'error');
        return;
    }
    if (kind === 'prior_balance') {
        const check = validatePriorBalanceInput(resident, monthKey, amount, editingAdjustmentId || '');
        if (!check.ok) {
            toast(check.message, 'error');
            return;
        }
    }
    const effectiveMonth = `${monthKey}-01`;
    const amountCents = Math.round(amount * 100);
    const existingSettlement = (Array.isArray(state.adjustments) ? state.adjustments : []).find(item =>
        item.residentId === resident.id && item.effectiveMonth === effectiveMonth
        && item.kind === 'settlement' && item.id !== editingAdjustmentId
    );
    const existingDiscounts = Math.round(getAdjustedTotalForMonth(resident.id, monthKey, editingAdjustmentId) * 100);
    const subscriptionPaidCents = Math.round(getPaidAmountForMonth(resident.id, adjustmentMonthKeyToLabel(monthKey)) * 100);
    const editing = editingAdjustmentId
        ? (Array.isArray(state.adjustments) ? state.adjustments : []).find(item => item.id === editingAdjustmentId)
        : null;
    const editingSettlementPaidCents = editing?.kind === 'settlement' && typeof getSettlementPaidAmount === 'function'
        ? Math.round(getSettlementPaidAmount(editing.id) * 100) : 0;

    if (editing?.kind === 'settlement' && editingSettlementPaidCents > 0
        && (kind !== 'settlement' || effectiveMonth !== editing.effectiveMonth)) {
        toast('لا يمكن تغيير نوع أو شهر تسوية بدأ سدادها. عدّل المبلغ فقط.', 'error');
        return;
    }
    if (kind === 'prior_balance') {
        // Validated above: it may sit next to a waiver, discount or settlement.
    } else if (kind === 'settlement') {
        if (existingSettlement) {
            toast('يوجد اتفاق تسوية لهذا الشهر بالفعل.', 'error');
            return;
        }
        if (existingDiscounts > 0) {
            toast('لا يمكن إنشاء تسوية مع وجود إعفاء/تخفيض مسجل لهذا الشهر.', 'error');
            return;
        }
        // Earlier subscription payments count toward the agreement (approved 2026-11-26).
        const priorBalanceCents = Math.round(getPriorBalanceAmountForMonth(resident.id, adjustmentMonthKeyToLabel(monthKey)) * 100);
        const minSettlementCents = editingSettlementPaidCents + subscriptionPaidCents + priorBalanceCents;
        if (amountCents < minSettlementCents || amountCents > dueCents) {
            toast(`مبلغ التسوية يجب أن يكون بين ${formatSubscriptionAmount(minSettlementCents / 100)} و${formatSubscriptionAmount(dueCents / 100)} ج.م.`, 'error');
            return;
        }
    } else {
        if (existingSettlement) {
            toast('يوجد اتفاق تسوية لهذا الشهر؛ لا يمكن إضافة إعفاء أو تخفيض معه.', 'error');
            return;
        }
        if (existingDiscounts + amountCents > dueCents) {
            toast(`مجموع الإعفاءات والتخفيضات يتجاوز مستحق الشهر (${formatSubscriptionAmount(dueCents / 100)} ج.م). `, 'error');
            return;
        }
        // The month must still cover what was already paid, including a prior balance.
        const priorBalanceCents = Math.round(getPriorBalanceAmountForMonth(resident.id, adjustmentMonthKeyToLabel(monthKey)) * 100);
        if (priorBalanceCents > 0 && dueCents - existingDiscounts - amountCents < priorBalanceCents + subscriptionPaidCents) {
            toast('الخصم يجعل المستحق أقل من الرصيد السابق والمدفوع نقدًا لهذا الشهر.', 'error');
            return;
        }
    }

    const assistantRequestId = crudBeginAssistantOperationCommit('adjustment');
    if (assistantRequestId === false) return;
    const previousState = cloneStateSnapshot();
    const label = adjustmentMonthKeyToLabel(monthKey);
    state.adjustments = Array.isArray(state.adjustments) ? state.adjustments : [];
    if (editingAdjustmentId) {
        const target = state.adjustments.find(item => item.id === editingAdjustmentId);
        if (!target || target.residentId !== resident.id) {
            toast('تعذر العثور على الإجراء المطلوب تعديله. أعد فتح النافذة.', 'error');
            return;
        }
        target.kind = kind;
        target.effectiveMonth = effectiveMonth;
        target.amount = amountCents / 100;
        target.reason = reason;
        logAction('تعديل ' + getAdjustmentKindLabel(kind), crudAssistantAuditDetails(`${resident.name} - شقة ${resident.apartmentNumber} - ${label} - ${formatSubscriptionAmount(target.amount)} ج.م${kind === 'prior_balance' ? ` - السبب: ${reason}` : ''}`));
    } else {
        state.adjustments.push({
            id: generateId(),
            residentId: resident.id,
            effectiveMonth,
            kind,
            amount: amountCents / 100,
            reason,
            createdAt: new Date().toISOString()
        });
        logAction('إضافة ' + getAdjustmentKindLabel(kind), crudAssistantAuditDetails(`${resident.name} - شقة ${resident.apartmentNumber} - ${label} - ${formatSubscriptionAmount(amountCents / 100)} ج.م${kind === 'prior_balance' ? ` - السبب: ${reason}` : ''}`));
    }

    if (!await saveWithRollback(previousState, assistantRequestId)) {
        if (assistantRequestId) markAssistantOperationSaveUncertain(assistantRequestId);
        return;
    }
    if (assistantRequestId) completeAssistantOperation(assistantRequestId);
    toast(editingAdjustmentId
        ? 'تم تحديث الإجراء.'
        : kind === 'prior_balance'
            ? 'تم حفظ تسوية الرصيد السابق. الخزنة لم تتأثر.'
            : kind === 'settlement'
            ? 'تم حفظ اتفاق التسوية. سجّل الدفعات عليه من غرض «سداد تسوية».'
            : 'تم حفظ الإعفاء أو التخفيض وخصمه من المستحق.', 'success');
    resetAdjustmentForm();
    renderAdjustmentList(resident);
}
async function deleteAdjustment(id, requestId = null) {
    if (!requireManager()) return;
    const adjustment = (Array.isArray(state.adjustments) ? state.adjustments : []).find(item => item.id === id);
    const assistantConfirmed = Boolean(requestId && typeof assistantOperationRequestId === 'function'
        && assistantOperationRequestId('adjustment_delete') === requestId);
    if (!adjustment || (adjustment.residentId !== adjustmentResidentId && !assistantConfirmed)) return;
    const monthLabel = adjustmentMonthKeyToLabel(String(adjustment.effectiveMonth || '').slice(0, 7));
    if (adjustment.kind === 'settlement' && typeof getSettlementPaidAmount === 'function'
        && getSettlementPaidAmount(adjustment.id) > 0) {
        toast('لا يمكن حذف تسوية سُجلت عليها دفعات. احذف حركاتها أولًا وفق إجراءات التصحيح.', 'error');
        return;
    }
    const assistantRequestId = requestId ? crudBeginAssistantDelete('adjustment_delete', requestId) : null;
    if (requestId && assistantRequestId !== requestId) return;
    if (!requestId && adjustment.kind === 'prior_balance') {
        if ((await confirmRecordDeletion(`تسوية الرصيد السابق لشهر ${monthLabel} — هيرجع المتبقي ${formatSubscriptionAmount(adjustment.amount)} ج.م كمتأخرات`)) !== true) return;
    } else if (!requestId && (await confirmRecordDeletion(`${getAdjustmentKindLabel(adjustment.kind)} شهر ${monthLabel} بقيمة ${formatSubscriptionAmount(adjustment.amount)} ج.م`)) !== true) return;
    const previousState = cloneStateSnapshot();
    state.adjustments = (Array.isArray(state.adjustments) ? state.adjustments : []).filter(item => item.id !== id);
    const resident = state.residents.find(item => item.id === adjustment.residentId);
    const details = `${resident ? resident.name : adjustment.residentId} - ${getAdjustmentKindLabel(adjustment.kind)} ${monthLabel} - ${formatSubscriptionAmount(adjustment.amount)} ج.م${adjustment.kind === 'prior_balance' ? ` - السبب: ${adjustment.reason || '—'}` : ''}`;
    logAction('حذف ' + getAdjustmentKindLabel(adjustment.kind), assistantRequestId ? crudAssistantAuditDetails(details) : details);
    if (!await saveWithRollback(previousState, assistantRequestId)) {
        if (assistantRequestId) markAssistantOperationSaveUncertain(assistantRequestId);
        return;
    }
    if (assistantRequestId) completeAssistantOperation(assistantRequestId);
    toast('تم حذف الإجراء.', 'success');
    if (editingAdjustmentId === id) resetAdjustmentForm();
    if (resident) renderAdjustmentList(resident);
    updateAdjustmentDueHint();
}

function validateResidentRequiredFields() {
    // App-styled required-field messages (the form is novalidate so the browser bubble never shows).
    const checks = [
        ['residentName', 'اكتب اسم المالك.'],
        ['residentApartment', 'اختر رقم الشقة.']
    ];
    for (const [id, message] of checks) {
        const field = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
        if (field && !String(field.value || '').trim()) {
            field.setAttribute('aria-invalid', 'true');
            field.addEventListener('input', () => field.removeAttribute('aria-invalid'), { once: true });
            field.addEventListener('change', () => field.removeAttribute('aria-invalid'), { once: true });
            toast(message, 'error');
            field.focus();
            return false;
        }
    }
    return validateResidentPhoneFields(false);
}

const RESIDENT_PHONE_HINT = 'اكتب رقمًا مصريًا (01012345678) أو دوليًا بكود الدولة (+966562913998)';

/** رقم قديم محفوظ بلا تغيير لا يمنع تعديل باقي بيانات الشقة. */
function isUnchangedResidentPhone(fieldId, value) {
    const resident = editingResidentId ? state.residents.find(item => item.id === editingResidentId) : null;
    if (!resident) return false;
    const stored = fieldId === 'residentTenantPhone' ? resident.tenantPhone : resident.phone;
    const a = latinIdentifierDigits(value).trim();
    return !!a && a === latinIdentifierDigits(stored || '').trim();
}

/** Write check for the resident form: strict rules for a new or changed number; an unchanged old number only needs to stay readable by the lenient login normalizer. */
function isResidentPhoneWriteOk(fieldId, value) {
    if (!normalizeOwnerPhone(value)) return false;
    if (typeof analyzePhone !== 'function') return true;
    return analyzePhone(value).ok || isUnchangedResidentPhone(fieldId, value);
}

function residentPhoneReason(value) {
    const why = typeof phoneProblemText === 'function' ? phoneProblemText(value) : '';
    return why ? ': ' + why : '';
}

/** تنبيهات لا تمنع الحفظ: رقم مسجل لشقة أخرى، أو كود دولة غير معروف. */
function getResidentPhoneWarnings(phone, tenantPhone, residents, excludeId) {
    if (typeof analyzePhone !== 'function' || typeof findPhoneDuplicates !== 'function') return [];
    const warnings = [];
    for (const [value, label] of [[phone, 'رقم المالك'], [tenantPhone, 'رقم المستأجر']]) {
        if (!value) continue;
        const found = findPhoneDuplicates(value, residents, excludeId);
        if (found.length) warnings.push(label + ' مسجل أيضًا لشقة ' + [...new Set(found.map(item => item.apartment))].join('، ') + '. تأكد إنه مقصود.');
        else if (analyzePhone(value).warning === 'unknownCode') warnings.push(label + ': كود الدولة غير معروف عندنا، راجع الرقم.');
    }
    return warnings;
}

/** يتحقق من هاتف المالك وهاتف المستأجر، ويسمّي الحقل في الرسالة ويضع المؤشر عليه. */
function validateResidentPhoneFields(requireOwnerPhone) {
    const isRented = /** @type {HTMLInputElement | null} */ (document.getElementById('residentIsRented'))?.checked === true;
    const checks = [
        { id: 'residentPhone', label: 'هاتف المالك', active: true },
        { id: 'residentTenantPhone', label: 'هاتف المستأجر', active: isRented }
    ];
    for (const { id, label, active } of checks) {
        const field = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
        if (!field || !active) continue;
        const value = String(field.value || '').trim();
        const required = id === 'residentPhone' && requireOwnerPhone;
        let message = '';
        if (!value && required) message = 'أدخل ' + label + ' لإنشاء حساب المالك. ' + RESIDENT_PHONE_HINT;
        else if (value && !isResidentPhoneWriteOk(id, value)) message = label + ' غير صحيح' + (residentPhoneReason(value) || '. ' + RESIDENT_PHONE_HINT);
        if (!message) continue;
        field.setAttribute('aria-invalid', 'true');
        field.addEventListener('input', () => field.removeAttribute('aria-invalid'), { once: true });
        toast(message, 'error');
        field.focus();
        return false;
    }
    return true;
}

function saveResidentAndProvisionOwner() {
    if (!requireManager()) return;
    const form = /** @type {any} */ (document.getElementById('residentForm'));
    if (!validateResidentRequiredFields()) return;
    if (!validateResidentPhoneFields(true)) return;
    ownerProvisionRequested = true;
    form.requestSubmit();
}

function isValidEffectiveMonth(value) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ''));
}

function getSubscriptionAmountForMonthKey(resident, monthKey) {
    const history = Array.isArray(resident?.subscriptionRates) ? resident.subscriptionRates : [];
    if (!isValidEffectiveMonth(monthKey)) {
        return Number(resident?.monthlyAmount ?? state.defaultSubscription) || 0;
    }
    const rates = history
        .filter(rate => /^\d{4}-(0[1-9]|1[0-2])-01$/.test(String(rate.effectiveMonth || ''))
            && String(rate.effectiveMonth).slice(0, 7) <= monthKey)
        .sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
    if (rates.length) return Number(rates[rates.length - 1].monthlyAmount) || 0;
    return history.length ? 0 : Number(resident?.monthlyAmount ?? state.defaultSubscription) || 0;
}
function getLocalMonthKey(date = appNow()) {
    const value = date && typeof date.getTime === 'function' ? date : new Date(date);
    if (!Number.isFinite(value.getTime())) return '';
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`;
}

function getCurrentSubscriptionAmount(resident, date = appNow()) {
    return getSubscriptionAmountForMonthKey(resident, getLocalMonthKey(date));
}


let subscriptionRateResidentId = null;

function escapeSubscriptionHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function formatSubscriptionAmount(value) {
    return new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        .format(Number(value) || 0);
}

function renderSubscriptionRateHistory(resident) {
    const body = /** @type {any} */ (document.getElementById('subscriptionRateHistoryBody'));
    if (!body) return;
    const history = Array.isArray(resident.subscriptionRateHistory) ? resident.subscriptionRateHistory : [];
    // جدول الـDS بيتظبط على عرض الشاشة، فمفيش عرض أدنى ثابت؛ بنخفي رأس الجدول بس وهو فاضي
    // عشان رسالة «لا يوجد سجل» تبان في نص الكارت مش بره الشاشة.
    const historyTable = body.closest('table');
    if (historyTable && historyTable.tHead) historyTable.tHead.hidden = history.length === 0;
    if (!history.length) {
        body.innerHTML = '<tr><td colspan="5" class="ds-table-empty">لا يوجد سجل تاريخي بعد.</td></tr>';
        return;
    }
    body.innerHTML = [...history]
        .sort((a, b) => String(b.changedAt).localeCompare(String(a.changedAt)))
        .map(change => {
            const previous = change.previousMonthlyAmount == null
                ? '—'
                : formatSubscriptionAmount(change.previousMonthlyAmount);
            const recordedAt = change.changedAt
                ? new Date(change.changedAt).toLocaleString('ar-EG')
                : '—';
            const type = change.changeType === 'baseline' ? 'قيمة تأسيسية' : 'تغيير';
            const actor = change.changedBy ? 'المدير' : 'النظام';
            return `<tr>
                <td data-label="شهر السريان">${escapeSubscriptionHtml(String(change.effectiveMonth || '').slice(0, 7))}</td>
                <td class="ds-num" data-label="القيمة السابقة">${previous}</td>
                <td class="ds-num font-bold" data-label="القيمة الجديدة">${formatSubscriptionAmount(change.newMonthlyAmount)}</td>
                <td data-label="تاريخ التسجيل">${escapeSubscriptionHtml(recordedAt)}</td>
                <td data-label="النوع">${type} · ${actor}</td>
            </tr>`;
        }).join('');
}

function openEditingSubscriptionRates() {
    openSubscriptionRateModal(editingResidentId);
}

function openSubscriptionRateModal(residentId) {
    if (!requireManager()) return;
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) return;
    subscriptionRateResidentId = resident.id;
    /** @type {any} */ (document.getElementById('subscriptionRateResidentSummary')).textContent =
        `${resident.name} · ${formatApartmentLabelArabic(resident.apartmentNumber)} · القيمة الحالية ${formatSubscriptionAmount(getCurrentSubscriptionAmount(resident))}`;
    const monthInput = /** @type {any} */ (document.getElementById('subscriptionRateEffectiveMonth'));
    monthInput.value = getLocalMonthKey();
    const createdMonth = getIncomeBillingStartKey(resident);
    if (createdMonth) monthInput.min = createdMonth;
    else monthInput.removeAttribute('min');
    /** @type {any} */ (document.getElementById('subscriptionRateAmount')).value = getCurrentSubscriptionAmount(resident);
    const startWrap = document.getElementById('subscriptionRateBillingStartWrap');
    const startInput = /** @type {HTMLInputElement | null} */ (document.getElementById('subscriptionRateBillingStart'));
    startWrap?.classList.add('hidden');
    if (startInput) { startInput.value = ''; startInput.required = false; }
    renderSubscriptionRateHistory(resident);
    openModal('subscriptionRateModal');
}

async function addSubscriptionRateChange(event) {
    if (!requireManager()) return;
    event.preventDefault();
    const resident = state.residents.find(item => item.id === subscriptionRateResidentId);
    if (!resident) {
        toast('تعذر العثور على الشقة. أعد فتح سجل الاشتراك.', 'error');
        return;
    }
    const effectiveMonth = /** @type {any} */ (document.getElementById('subscriptionRateEffectiveMonth')).value.trim();
    const monthlyAmount = Number(/** @type {any} */ (document.getElementById('subscriptionRateAmount')).value);
    if (!isValidEffectiveMonth(effectiveMonth)) {
        toast('اختر شهرًا صحيحًا لتطبيق الاشتراك.', 'error');
        return;
    }
    if (!Number.isFinite(monthlyAmount) || monthlyAmount < 0) {
        toast('قيمة الاشتراك يجب أن تكون صفرًا أو أكثر.', 'error');
        return;
    }
    // No price above zero without a billing start month (see residentNeedsBillingStartForPrice).
    let chosenBillingStart = '';
    if (residentNeedsBillingStartForPrice(resident, effectiveMonth, monthlyAmount)) {
        const startWrap = document.getElementById('subscriptionRateBillingStartWrap');
        const startInput = /** @type {HTMLInputElement | null} */ (document.getElementById('subscriptionRateBillingStart'));
        chosenBillingStart = String(startInput?.value || '').trim();
        if (!isValidEffectiveMonth(chosenBillingStart)) {
            startWrap?.classList.remove('hidden');
            if (startInput) { startInput.required = true; startInput.value = effectiveMonth; startInput.focus(); }
            toast('الحساب يبدأ من شهر كام؟ حطّينا الشهر المقترح، اضغط حفظ تاني لو مناسب. ده مطلوب مرة واحدة بس للشقة دي.', 'info');
            return;
        }
    }
    const createdMonth = chosenBillingStart || getIncomeBillingStartKey(resident);
    if (createdMonth && effectiveMonth < createdMonth) {
        toast('لا يمكن تطبيق الاشتراك قبل بداية محاسبة الشقة.', 'error');
        return;
    }

    const effectiveDate = effectiveMonth + '-01';
    const existingRate = (resident.subscriptionRates || []).find(rate => rate.effectiveMonth === effectiveDate);
    const previousAmount = existingRate
        ? Number(existingRate.monthlyAmount) || 0
        : getSubscriptionAmountForMonthKey(resident, effectiveMonth);
    if (Math.round(previousAmount * 100) === Math.round(monthlyAmount * 100)) {
        toast('لا يوجد تغيير في قيمة الاشتراك لهذا الشهر.', 'info');
        return;
    }

    const rateConflict = getPriorBalanceRateConflict(resident, effectiveMonth, monthlyAmount);
    if (rateConflict) {
        toast(priorBalanceRateConflictMessage(rateConflict), 'error');
        return;
    }
    if (chosenBillingStart) {
        // Moving the start past a month that already carries a payment would hide that payment from the
        // annual summary, the apartments report and the statement. Refuse it with one shared message.
        const startConflict = typeof getBillingStartPaymentConflict === 'function'
            ? getBillingStartPaymentConflict(resident, `${chosenBillingStart}-01`, resident.billingStartMonth || '')
            : null;
        if (startConflict) { toast(billingStartPaymentConflictMessage(startConflict), 'error'); return; }
    }
    const previousState = cloneStateSnapshot();
    resident.subscriptionRates = Array.isArray(resident.subscriptionRates) ? resident.subscriptionRates : [];
    resident.subscriptionRates = resident.subscriptionRates.filter(rate => rate.effectiveMonth !== effectiveDate);
    resident.subscriptionRates.push({ effectiveMonth: effectiveDate, monthlyAmount });
    resident.subscriptionRates.sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
    if (chosenBillingStart) {
        resident.billingStartMonth = `${chosenBillingStart}-01`;
        ensureSubscriptionRateFromBillingStart(resident);
        logAction('تعديل بداية المحاسبة', `${resident.name} - شقة ${resident.apartmentNumber}: ${monthKeyToLabel(resident.billingStartMonth)}`);
    }
    resident.monthlyAmount = getCurrentSubscriptionAmount(resident);
    logAction('تغيير قيمة الاشتراك', `${resident.name} - ${fmtNumRaw(previousAmount)} إلى ${fmtNumRaw(monthlyAmount)} بدءًا من ${monthKeyToLabel(effectiveMonth) || effectiveMonth}`);

    if (!await saveWithRollback(previousState)) return;
    try {
        if (typeof reloadResidentSubscriptionRateHistory === 'function') {
            await reloadResidentSubscriptionRateHistory(resident.id);
        }
    } catch (error) {
        console.error('Could not refresh subscription rate history:', error);
    }
    renderSubscriptionRateHistory(resident);
    const amountInput = /** @type {any} */ (document.getElementById('residentAmount'));
    if (amountInput && editingResidentId === resident.id) amountInput.value = resident.monthlyAmount;
    const summary = /** @type {any} */ (document.getElementById('subscriptionRateResidentSummary'));
    if (summary) {
        summary.textContent = `${resident.name} · ${formatApartmentLabelArabic(resident.apartmentNumber)} · القيمة الحالية ${formatSubscriptionAmount(getCurrentSubscriptionAmount(resident))}`;
    }
    toast('تم حفظ تغيير الاشتراك وإضافته إلى السجل التاريخي.', 'success');
}

// ---- Apartment suspension («تعليق الشقة»): status, reason, a free note, and an optional return month.
// A suspension can be open (no return date): the apartment stays out of billing until it is brought back.
let suspendResidentId = null;

// Writes the period list back on the resident and keeps billingStatus on the period that decides the
// apartment's state now (cards, sheet, settings and reports read it).
function setResidentBillingPeriods(resident, periods) {
    const clean = (periods || []).filter(Boolean).slice().sort((a, b) => a.sinceMonth.localeCompare(b.sinceMonth));
    resident.billingPeriods = clean;
    resident.billingStatus = getResidentBillingPeriod({ billingPeriods: clean });
}

// Two suspension periods must never cover the same month: that would free it twice.
function billingPeriodOverlaps(resident, period) {
    const end = period.reviewMonth || '9999-12-01';
    return getResidentBillingPeriods(resident).some(other =>
        other.sinceMonth !== period.sinceMonth
        && other.sinceMonth < end
        && period.sinceMonth < (other.reviewMonth || '9999-12-01'));
}

function openResidentSuspendModal(residentId) {
    if (!requireManager()) return;
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) return;
    suspendResidentId = resident.id;
    const current = getResidentBillingPeriod(resident);
    const sinceInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentSuspendSince'));
    const reviewInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentSuspendReview'));
    const reasonSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('residentSuspendReason'));
    const noteInput = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('residentSuspendNote'));
    const summary = document.getElementById('residentSuspendSummary');
    const resume = document.getElementById('residentSuspendResume');
    if (summary) summary.textContent = `${resident.name || '—'} · ${formatApartmentLabelArabic(resident.apartmentNumber)}`;
    if (sinceInput) sinceInput.value = current ? current.sinceMonth.slice(0, 7) : getLocalMonthKey();
    if (reviewInput) {
        reviewInput.value = current && current.reviewMonth ? current.reviewMonth.slice(0, 7) : '';
        reviewInput.min = sinceInput?.value || '';
    }
    if (reasonSelect) reasonSelect.value = current ? current.reason : 'vacant';
    if (noteInput) noteInput.value = current ? current.note : '';
    // «إرجاع الشقة» appears whenever a period is still open, still to start, or running now: something to close.
    const todayKey = `${getLocalMonthKey()}-01`;
    const openPeriod = getResidentBillingPeriods(resident).find(period =>
        !period.reviewMonth || period.reviewMonth > todayKey || period.sinceMonth > todayKey);
    resume?.classList.toggle('hidden', !openPeriod);
    openModal('residentSuspendModal');
}

function syncResidentSuspendReviewMin() {
    const sinceInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentSuspendSince'));
    const reviewInput = /** @type {HTMLInputElement | null} */ (document.getElementById('residentSuspendReview'));
    if (sinceInput && reviewInput) reviewInput.min = sinceInput.value;
}

// رسالة فشل الحفظ: بتقول السبب المفهوم بدل «جرّب تاني»، ومن غير أي تفاصيل تقنية للمستخدم.
function residentBillingStatusErrorMessage(error, nextStatus) {
    const text = `${(error && error.code) || ''} ${(error && error.message) || ''}`.toLowerCase();
    const returning = !nextStatus;
    if (text.includes('resident_suspension_overlap')) {
        return 'فيه فترة تعليق تانية بتتقاطع مع الشهور دي. عدّل الشهر أو ارجّع الفترة القديمة الأول.';
    }
    if (text.includes('resident_billing_status_months_check') || text.includes('23514')) {
        return returning
            ? 'مش قادر أرجّع الشقة نشطة في نفس شهر التعليق. جرّب ترجّعها من الشهر اللي بعده.'
            : 'شهر الرجوع لازم يكون بعد شهر التعليق. عدّل التاريخ وجرّب تاني.';
    }
    if (text.includes('invalid_resident_billing_status') || text.includes('22023')) {
        return 'بيانات التعليق مش مظبوطة. راجع الشهور والسبب وجرّب تاني.';
    }
    if (text.includes('manager_only') || text.includes('42501')) {
        return 'حفظ حالة الشقة متاح لمدير المبنى بس.';
    }
    if (text.includes('resident_not_in_building') || text.includes('building_not_found') || text.includes('p0002')) {
        return 'الشقة مش موجودة في المبنى الحالي. حدّث الصفحة وجرّب تاني.';
    }
    if (text.includes('no_active_building') || text.includes('billing_status_not_saved')) {
        return 'الاتصال بالمبنى اتقطع. حدّث الصفحة وجرّب تاني.';
    }
    return 'حالة الشقة ما اتحفظتش. حدّث الصفحة وجرّب تاني.';
}

// Writes the suspension through its own RPC (the snapshot never carries it), then records it in the audit log.
async function applyResidentBillingStatusChange(residentId, nextStatus, options = {}) {
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) return false;
    try {
        await setResidentBillingStatusRemote(residentId, nextStatus, options);
    } catch (error) {
        console.error('Could not save apartment billing status:', error);
        toast(residentBillingStatusErrorMessage(error, nextStatus), 'error');
        return false;
    }
    const returnMonth = options.returnMonth || null;
    if (nextStatus) {
        setResidentBillingPeriods(resident, getResidentBillingPeriods(resident)
            .filter(period => period.sinceMonth !== nextStatus.sinceMonth)
            .concat(nextStatus));
    } else {
        setResidentBillingPeriods(resident, closeResidentBillingPeriods(getResidentBillingPeriods(resident), returnMonth));
    }
    const label = nextStatus
        ? `معلّقة من ${monthKeyToLabel(nextStatus.sinceMonth)}${nextStatus.reviewMonth ? ` حتى ${monthKeyToLabel(nextStatus.reviewMonth)}` : ' (من غير ميعاد رجوع)'} · ${RESIDENT_SUSPEND_REASONS[nextStatus.reason]}`
        : `نشطة من ${monthKeyToLabel(returnMonth)}`;
    logAction('تغيير حالة الشقة', `${resident.name} - شقة ${resident.apartmentNumber}: ${label}`);
    await saveWithRollback(cloneStateSnapshot());
    return true;
}

// نص تحذير التعليق: كل سجل مالي جوّه الفترة بسطره، وسقف ٨ سطور مع عدد الباقي،
// وبعدهم الخلاصة: الفلوس مسجّلة، مش محسوبة على شهر، ومفيش ترحيل تلقائي.
function suspendPeriodWarningText(records, next) {
    const lines = records.slice(0, 8).map(item =>
        `• ${monthKeyToLabel(item.key)}: ${item.what} ${formatSubscriptionAmount(item.amount)} ج.م`);
    if (records.length > 8) {
        const rest = arabicCount(records.length - 8, { zero: '', one: 'سجل آخر', two: 'سجلان آخران', few: 'سجلات أخرى', many: 'سجلًا آخر' });
        if (rest) lines.push(`• و${rest}`);
    }
    const window = next.reviewMonth
        ? `من ${monthKeyToLabel(next.sinceMonth)} قبل ${monthKeyToLabel(next.reviewMonth)}`
        : `من ${monthKeyToLabel(next.sinceMonth)}`;
    return `في فترة التعليق (${window}) سجلات مالية على الشقة:\n${lines.join('\n')}\n\n`
        + 'الشهر المعلّق مش مستحق، فالمبالغ دي هتفضل مسجلة لكن مش هتتحسب لأي شهر، ومعاينة التوزيع هتنقلها لشهور تانية. '
        + 'مفيش ترحيل تلقائي؛ قرار المحاسبة ليك.\nتكمّل التعليق؟';
}

async function saveResidentSuspend(event) {
    event.preventDefault();
    if (!requireManager()) return;
    const resident = state.residents.find(item => item.id === suspendResidentId);
    if (!resident) { toast('تعذر العثور على الشقة. أعد فتح النافذة.', 'error'); return; }
    const since = String(/** @type {HTMLInputElement | null} */ (document.getElementById('residentSuspendSince'))?.value || '').trim();
    const review = String(/** @type {HTMLInputElement | null} */ (document.getElementById('residentSuspendReview'))?.value || '').trim();
    const reason = String(/** @type {HTMLSelectElement | null} */ (document.getElementById('residentSuspendReason'))?.value || '');
    const note = String(/** @type {HTMLTextAreaElement | null} */ (document.getElementById('residentSuspendNote'))?.value || '').trim();
    if (!isValidEffectiveMonth(since)) { toast('اختر الشهر الذي يبدأ منه التعليق.', 'error'); return; }
    if (review && (!isValidEffectiveMonth(review) || review <= since)) { toast('شهر الرجوع لازم يكون بعد شهر البداية، أو سيبه فاضي وتفضل معلّقة.', 'error'); return; }
    if (!Object.prototype.hasOwnProperty.call(RESIDENT_SUSPEND_REASONS, reason)) { toast('اختر سبب التعليق.', 'error'); return; }
    if (note.length > 500) { toast('الملاحظات أطول من 500 حرف.', 'error'); return; }
    const next = normalizeBillingStatus({ status: 'suspended', sinceMonth: `${since}-01`, reviewMonth: review ? `${review}-01` : null, reason, note });
    if (!next) { toast('بيانات التعليق غير صحيحة.', 'error'); return; }
    if (billingPeriodOverlaps(resident, next)) {
        toast('فيه فترة تعليق تانية بتتقاطع مع الشهور دي. عدّل الشهر أو ارجّع الفترة القديمة الأول.', 'error');
        return;
    }
    // الشهر المعلّق مش مستحق، فأي سجل مالي جوّه الفترة (دفعة، تسوية، خصم، إعفاء) بيفضل مسجّل
    // من غير شهر يحسب عليه. التحذير لازم يعدّهم كلهم مش الدفعات بس، وإلا رقم المحاسبة بيضيع
    // من غير ما حد يشوفه. مفيش ترحيل تلقائي للفلوس: التحذير بيشرح وبعدها القرار للمدير.
    const periodRecords = typeof getSuspendPeriodRecords === 'function'
        ? getSuspendPeriodRecords(resident, next.sinceMonth, next.reviewMonth)
        : [];
    if (periodRecords.length) {
        const warning = suspendPeriodWarningText(periodRecords, next);
        // التحذير بيتعرض في نافذة التطبيق المنسّقة (زي أي تأكيد مالي تاني)، مش في صندوق
        // المتصفح: سطر لكل سجل، والمدير بيقراه جوّه التطبيق بنفس شكل باقي الشاشات.
        const confirmed = typeof appConfirmRecord === 'function'
            ? await appConfirmRecord({
                title: 'قبل التعليق: سجلات مالية في الفترة',
                message: warning,
                acceptLabel: 'كمّل التعليق',
                tone: 'neutral',
                focusCancel: true
            })
            : (typeof confirm === 'function' ? confirm(warning) : false);
        if (!confirmed) return;
    }
    if (await applyResidentBillingStatusChange(resident.id, next)) {
        closeModal('residentSuspendModal');
        renderAll();
        toast(next.reviewMonth
            ? 'تم تعليق الشقة. هترجع نشطة في شهر الرجوع.'
            : 'تم تعليق الشقة. هتفضل معلّقة لحد ما ترجّعها بنفسك.', 'success');
    }
}

async function resumeResidentSuspend() {
    if (!requireManager()) return;
    const resident = state.residents.find(item => item.id === suspendResidentId);
    if (!resident) return;
    // Returning closes the open period at this month: everything before it stays free, nothing is back-charged.
    const returnMonth = `${getLocalMonthKey()}-01`;
    if (await applyResidentBillingStatusChange(resident.id, null, { returnMonth })) {
        closeModal('residentSuspendModal');
        renderAll();
        toast(`رجعت الشقة نشطة من ${displayMonth(monthKeyToLabel(returnMonth))}. الشهور اللي كانت معلّقة مش عليها مستحقات.`, 'success');
    }
}

async function handleResidentSubmit(e) {
    if (!requireManager()) return;
    e.preventDefault();
    if (!validateResidentRequiredFields()) return;
    if (!crudAssistantOperationReady('resident')) return;
    const previousState = cloneStateSnapshot();
    const shouldProvisionOwner = ownerProvisionRequested;
    ownerProvisionRequested = false;
    const name = /** @type {any} */ (document.getElementById('residentName')).value.trim();
    const apartmentNumber = normalizeApartmentDigits(/** @type {any} */ (document.getElementById('residentApartment')).value);
    const floor = normalizeApartmentDigits(/** @type {any} */ (document.getElementById('residentFloor')).value);
    const phone = latinIdentifierDigits(/** @type {any} */ (document.getElementById('residentPhone')).value.trim());
    const amountInput = /** @type {any} */ (document.getElementById('residentAmount')).value.trim();
    // الخانة فاضية = صفر، والنص اللي تحت الخانة بيقول كده. مفيش رقم افتراضي بيتحفظ من غير ما المدير يشوفه.
    const monthlyAmount = amountInput === '' ? 0 : Number(amountInput);
    const notes = /** @type {any} */ (document.getElementById('residentNotes')).value.trim();
    const isRented = /** @type {HTMLInputElement | null} */ (document.getElementById('residentIsRented'))?.checked === true;
    const tenantName = String(/** @type {HTMLInputElement | null} */ (document.getElementById('residentTenantName'))?.value || '').trim();
    const tenantPhone = latinIdentifierDigits(String(/** @type {HTMLInputElement | null} */ (document.getElementById('residentTenantPhone'))?.value || '').trim());
    const leaseStart = /** @type {HTMLInputElement | null} */ (document.getElementById('residentLeaseStart'))?.value || null;
    const leaseEnd = /** @type {HTMLInputElement | null} */ (document.getElementById('residentLeaseEnd'))?.value || null;
    const rentValue = String(/** @type {HTMLInputElement | null} */ (document.getElementById('residentRentAmount'))?.value || '').trim();
    const depositValue = String(/** @type {HTMLInputElement | null} */ (document.getElementById('residentDepositAmount'))?.value || '').trim();
    const rentAmount = rentValue === '' ? null : Number(rentValue);
    const depositAmount = depositValue === '' ? null : Number(depositValue);
    const billingStartValue = String(/** @type {any} */ (document.getElementById('residentBillingStart'))?.value || '').trim();
    if (billingStartValue && !isValidEffectiveMonth(billingStartValue)) {
        toast('اختر شهرًا صحيحًا لبداية المحاسبة.', 'error');
        return;
    }
    // A new apartment bills from the month it is created in; the field stays editable for a different start.
    const billingStartMonth = typeof resolveResidentBillingStart === 'function'
        ? resolveResidentBillingStart(billingStartValue, !editingResidentId)
        : (billingStartValue ? `${billingStartValue}-01` : null);
    if (!name || !apartmentNumber || (state.floorCount > 0 && !floor)) { toast('الاسم والدور ورقم الشقة مطلوبة.', 'error'); return; }
    const existingResident = state.residents.find(item => item.id === editingResidentId);
    if (editingResidentId && !existingResident) {
        toast('تعذر العثور على الشقة. أعد تحميل البيانات ثم حاول مرة أخرى.', 'error');
        return;
    }
    // تعديل بيانات مالك موجود: تأكيد بالبيانات اللي بتتغيّر فعلاً، والافتراضي إلغاء.
    if (existingResident && typeof appConfirmRecord === 'function') {
        const changes = [];
        if (name !== String(existingResident.name || '')) {
            changes.push(`الاسم من «${String(existingResident.name || '')}» إلى «${name}»`);
        }
        if (apartmentNumber !== String(existingResident.apartmentNumber || '')) {
            changes.push(`رقم الشقة من ${toArabicDigits(existingResident.apartmentNumber || '')} إلى ${toArabicDigits(apartmentNumber)}`);
        }
        if (phone !== latinIdentifierDigits(String(existingResident.phone || ''))) {
            changes.push('رقم الموبايل');
        }
        if (changes.length) {
            const confirmed = await appConfirmRecord({
                title: 'تأكيد تعديل بيانات المالك',
                message: `تعديل بيانات شقة ${toArabicDigits(apartmentNumber)}: ${changes.join('، ')}.`,
                acceptLabel: 'احفظ التعديل',
                tone: 'neutral',
                focusCancel: true
            });
            if (confirmed !== true) return;
        }
    }

    const unchangedLegacyLocation = existingResident
        && normalizeApartmentDigits(existingResident.floor || '') === floor
        && normalizeApartmentDigits(existingResident.apartmentNumber || '') === apartmentNumber;
    const floorNumber = Number(floor);
    const apartmentValue = Number(apartmentNumber);
    if (!unchangedLegacyLocation && (!Number.isInteger(floorNumber) || floorNumber < 1
        || floorNumber > state.floorCount || !Number.isInteger(apartmentValue)
        || apartmentValue < (floorNumber - 1) * state.apartmentsPerFloor + 1
        || apartmentValue > floorNumber * state.apartmentsPerFloor)) {
        toast('رقم الشقة لا يتوافق مع الدور المحدد.', 'error');
        return;
    }
    if (!Number.isFinite(monthlyAmount) || monthlyAmount < 0) { toast('قيمة الاشتراك يجب أن تكون صفراً أو أكثر','error'); return; }
    if (isRented && !tenantName) { toast('أدخل اسم المستأجر للشقة المؤجرة.', 'error'); return; }
    if (tenantName.length > 200 || tenantPhone.length > 60) { toast('بيانات المستأجر أطول من الحد المسموح.', 'error'); return; }
    if (leaseStart && leaseEnd && leaseEnd < leaseStart) { toast('نهاية الإيجار لا يمكن أن تسبق بدايته.', 'error'); return; }
    if ((rentAmount !== null && (!Number.isFinite(rentAmount) || rentAmount < 0))
        || (depositAmount !== null && (!Number.isFinite(depositAmount) || depositAmount < 0))) {
        toast('قيمة الإيجار والتأمين يجب أن تكون صفرًا أو أكثر.', 'error');
        return;
    }
    const tenantDetails = {
        isRented,
        tenantName: isRented ? tenantName : '',
        tenantPhone: isRented ? tenantPhone : '',
        leaseStart: isRented ? leaseStart : null,
        leaseEnd: isRented ? leaseEnd : null,
        rentAmount: isRented ? rentAmount : null,
        depositAmount: isRented ? depositAmount : null
    };
    if ((shouldProvisionOwner || phone) && !(phone && isResidentPhoneWriteOk('residentPhone', phone))) { toast('هاتف المالك غير صحيح. ' + RESIDENT_PHONE_HINT, 'error'); return; }
    if (isRented && tenantPhone && !isResidentPhoneWriteOk('residentTenantPhone', tenantPhone)) { toast('هاتف المستأجر غير صحيح. ' + RESIDENT_PHONE_HINT, 'error'); return; }
    const normalizedApartment = normalizeApartmentNumberKey(apartmentNumber);
    if (state.residents.some(r => r.id !== editingResidentId && normalizeApartmentNumberKey(r.apartmentNumber) === normalizedApartment)) {
        toast('رقم الشقة مسجل بالفعل','error'); return;
    }
    const phoneSaveWarnings = getResidentPhoneWarnings(phone, isRented ? tenantPhone : '', state.residents, editingResidentId);
    const assistantRequestId = crudBeginAssistantOperationCommit('resident');
    if (assistantRequestId === false) return;
    let targetResidentId;
    let ownerChangeRequested = false;
    if (editingResidentId) {
        const r = state.residents.find(x => x.id === editingResidentId);
        if (r) {
            const previousAmount = getCurrentSubscriptionAmount(r);
            const previousBillingStart = r.billingStartMonth || '';
            const nextBillingStart = billingStartMonth || '';
            const startConflict = typeof getBillingStartPaymentConflict === 'function'
                ? getBillingStartPaymentConflict(r, nextBillingStart, previousBillingStart)
                : null;
            if (startConflict) { toast(billingStartPaymentConflictMessage(startConflict), 'error'); return; }
            const subscriptionChanged = Math.round(previousAmount * 100) !== Math.round(monthlyAmount * 100);
            if (!billingStartValue && residentNeedsBillingStartForPrice(r, getLocalMonthKey(), monthlyAmount)) {
                suggestResidentBillingStart();
                return;
            }
            const rateConflict = subscriptionChanged ? getPriorBalanceRateConflict(r, getLocalMonthKey(), monthlyAmount) : null;
            if (rateConflict) {
                toast(priorBalanceRateConflictMessage(rateConflict), 'error');
                return;
            }
            const previousOwnerPhone = String(r.phone || '').trim();
            const previousOwnerUserId = r.userId || null;
            Object.assign(r, { name, apartmentNumber, floor, phone, notes, billingStartMonth, ...tenantDetails });
            if (previousOwnerUserId && previousOwnerPhone && previousOwnerPhone !== String(phone || '').trim()) {
                // Same apartment, different number: the old account must not be reused, or the
                // new person inherits the previous owner's notifications and push subscriptions.
                ownerChangeRequested = confirm('الشقة دي كانت مربوطة بحساب مالك بالرقم القديم. لو المالك اتغيّر، هنفصل الحساب القديم عن الشقة وننشئ حساب لصاحب الرقم الجديد. نغيّر المالك؟');
            }
            if (nextBillingStart !== previousBillingStart) {
                const backfilled = ensureSubscriptionRateFromBillingStart(r);
                let details = `${name} - شقة ${apartmentNumber}: ${billingStartMonth ? monthKeyToLabel(billingStartMonth) : 'من تاريخ الإضافة'}`;
                if (backfilled !== null) details += ` · سعر تاريخي ${fmtNumRaw(backfilled)} ج.م`;
                logAction('تعديل بداية المحاسبة', crudAssistantAuditDetails(details));
            }
            if (subscriptionChanged) {
                const effectiveMonth = getLocalMonthKey();
                const effectiveDate = effectiveMonth + '-01';
                r.subscriptionRates = Array.isArray(r.subscriptionRates) ? r.subscriptionRates : [];
                r.subscriptionRates = r.subscriptionRates.filter(rate => rate.effectiveMonth !== effectiveDate);
                r.subscriptionRates.push({ effectiveMonth: effectiveDate, monthlyAmount });
                r.subscriptionRates.sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
                r.monthlyAmount = getCurrentSubscriptionAmount(r);
                logAction('تغيير قيمة الاشتراك', crudAssistantAuditDetails(`${name} - ${fmtNumRaw(previousAmount)} إلى ${fmtNumRaw(monthlyAmount)} بدءًا من ${monthKeyToLabel(effectiveMonth) || effectiveMonth}`));
            } else {
                r.monthlyAmount = monthlyAmount;
                if (nextBillingStart === previousBillingStart) {
                    logAction('تعديل شقة', crudAssistantAuditDetails(`${name} - شقة ${apartmentNumber}`));
                }
            }
            targetResidentId = r.id;
        }
    } else {
        const createdAt = new Date();
        // The stored timestamp stays the real instant; the month the price starts from is read
        // on the Cairo clock, so a device in another timezone cannot start it a month early.
        const rateMonthKey = residentFirstRateMonthKey(billingStartMonth);
        const resident = {
            id: generateId(), name, apartmentNumber, floor, phone, monthlyAmount, notes, ...tenantDetails,
            createdAt: createdAt.toISOString(),
            billingStartMonth,
            subscriptionRates: [{ effectiveMonth: rateMonthKey, monthlyAmount }]
        };
        state.residents.push(resident);
        targetResidentId = resident.id;
        logAction('إضافة شقة', crudAssistantAuditDetails(`${name} - شقة ${apartmentNumber}`));
    }
    if (!await saveWithRollback(previousState, assistantRequestId)) {
        if (assistantRequestId) markAssistantOperationSaveUncertain(assistantRequestId);
        return;
    }
    if (assistantRequestId) completeAssistantOperation(assistantRequestId);
    closeModal('residentModal'); renderAll();
    toast(editingResidentId ? 'تم التعديل' : 'تمت الإضافة', 'success');
    phoneSaveWarnings.forEach(message => toast(message, 'info'));
    if (shouldProvisionOwner && targetResidentId) await provisionOwnerAccess(targetResidentId, { changeOwner: ownerChangeRequested });
}

/**
 * حساب مالك موجود بالفعل على رقم الشقة دي: مالك واحد عنده أكتر من شقة.
 * بيرجع الشقق اللي الحساب ده مربوط بيها، أو null لو الشقة ليها حسابها الخاص.
 * عرض/تأكيد بس — الربط نفسه بيحصل في manage-owner-access بعد موافقة المدير.
 * @param {{ id?: string, phone?: string, userId?: string|null }|undefined} resident
 * @param {Array<{ id: string, phone?: string, userId?: string|null, apartmentNumber?: string }>} residents
 * @returns {{ userId: string, apartments: string[] }|null}
 */
function findOwnerAccountForResident(resident, residents) {
    if (!resident || resident.userId || typeof analyzePhone !== 'function') return null;
    const target = analyzePhone(resident.phone).e164;
    if (!target) return null;
    const shared = (residents || []).filter(item => item && item.id !== resident.id && item.userId
        && analyzePhone(item.phone).e164 === target);
    if (!shared.length) return null;
    return {
        userId: String(shared[0].userId),
        apartments: shared.map(item => String(item.apartmentNumber || '').trim()).filter(Boolean)
    };
}

async function getOwnerProvisioningErrorCode(error, data) {
    if (typeof data?.error === 'string') return data.error;
    const response = error?.context;
    if (!response || typeof response.clone !== 'function') return '';
    try {
        const body = await response.clone().json();
        return typeof body?.error === 'string' ? body.error : '';
    } catch {
        return '';
    }
}

async function provisionOwnerAccess(residentId, options = {}) {
    if (!requireManager()) return;
    if (typeof requireOnlineForWrite === 'function' && !requireOnlineForWrite()) return;
    const messages = {
        invalid_phone: 'رقم الجوال غير صحيح. استخدم رقمًا مصريًا مثل 01012345678 أو رقمًا دوليًا يبدأ بـ +.',
        phone_already_linked: 'رقم الجوال مربوط بحساب مالك آخر.',
        phone_account_create_failed: 'تعذر إنشاء حساب لهذا الرقم؛ ربما له حساب سابق. راجع المدير.',
        manager_only: 'إنشاء حساب المالك متاح للمدير فقط.',
        resident_not_found: 'تعذر العثور على الشقة في هذا المبنى. أعد تحميل الصفحة وحاول مرة أخرى.',
        membership_snapshot_failed: 'تعذر التحقق من ارتباط الحساب بالمبنى قبل التعديل. لم يتم إصدار الرمز.',
        profile_snapshot_failed: 'تعذر حفظ حالة حساب المالك السابقة. لم يتم إصدار الرمز.',
        account_has_conflicting_role: 'هذا الحساب مرتبط بدور مدير أو بدور آخر في المبنى، ولا يمكن ربطه كمالك.',
        provisioning_compensation_failed: 'تعذر التراجع الكامل عن خطوات إنشاء الحساب. أوقف إعادة المحاولة وراجع حالة الحساب والشقة.',
        audit_log_save_failed: 'تعذر تسجيل عملية إصدار PIN. لم يتم إصدار الرمز.',
        auth_update_status_unknown: 'تعذر تأكيد تحديث PIN. أعد إصدار الرمز من نفس الشقة لإنشاء رمز جديد للحساب المرتبط.',
        server_configuration_error: 'إعدادات وظيفة Supabase غير مكتملة. راجع إعدادات الخادم.',
        profile_lookup_failed: 'تعذر التحقق من حساب المالك الحالي. حاول لاحقًا أو راجع المدير.',
        profile_link_lookup_failed: 'تعذر التحقق من ارتباط الحساب الحالي. لم يتم تغيير الحساب؛ حاول لاحقًا.',
        profile_save_failed: 'تعذر حفظ ملف حساب المالك في Supabase. لم يُعرض أي كود.',
        membership_save_failed: 'تعذر ربط حساب المالك بالمبنى. لم يُعرض أي كود.',
        resident_link_failed: 'تعذر ربط الحساب بالشقة. لم يُعرض أي كود.',
        auth_update_failed: 'تعذر تحديث بيانات دخول المالك. راجع المدير قبل إعادة المحاولة.',
        previous_owner_release_failed: 'تعذر فصل حساب المالك السابق عن الشقة، فلم يتم تغيير المالك. أعد المحاولة أو راجع الإعدادات.',
        account_release_failed: 'اتحذفت الشقة، لكن حساب المالك المرتبط بيها لم يُحذف. راجع الإعدادات لحذفه.',
        account_still_linked: 'حساب المالك ده لسه مرتبط بشقة تانية، فمش هيتحذف. احذف الشقق الباقية الأول.',
        account_not_owner_login: 'الحساب ده مش حساب مالك شقة، فمش هيتحذف من هنا.',
        phone_not_registered: 'مفيش حساب مالك بالرقم ده. استخدم «إنشاء حساب المالك».',
        resident_has_other_owner: 'الشقة دي مربوطة بحساب مالك تاني. لو المالك اتغيّر، غيّره من تعديل الشقة الأول.',
        no_existing_unit: 'الحساب ده مش مربوط بأي شقة، فمفيش حاجة نربطها بيه. استخدم «إنشاء حساب المالك».',
        link_failed: 'تعذر ربط الشقة بالحساب. لم يتغيّر أي شيء؛ حاول تاني.',
        account_link_lookup_failed: 'تعذر التحقق من شقق الحساب الحالي. حاول تاني.'
    };
    const residentsList = typeof state !== 'undefined' && Array.isArray(state.residents) ? state.residents : [];
    const targetResident = residentsList.find(item => item.id === residentId);
    const sharedAccount = !(options && options.changeOwner) && typeof findOwnerAccountForResident === 'function'
        ? findOwnerAccountForResident(targetResident, residentsList)
        : null;
    let data;
    try {
        const body = { resident_id: residentId };
        if (options && options.changeOwner) {
            body.action = 'change_owner';
        } else if (sharedAccount) {
            // نفس الرقم على شقة تانية = مالك واحد بأكتر من شقة، مش حساب جديد. القرار هنا
            // صريح ومكتوب للمدير، ومحدش بيتحوّل لحساب حد تاني بالغلط.
            const linkedUnits = [...new Set(sharedAccount.apartments)]
                .map(apartment => typeof formatApartmentLabelArabic === 'function' ? formatApartmentLabelArabic(apartment) : `شقة ${apartment}`)
                .join('، ');
            const thisUnit = typeof formatApartmentLabelArabic === 'function'
                ? formatApartmentLabelArabic(targetResident?.apartmentNumber)
                : `شقة ${targetResident?.apartmentNumber || ''}`;
            const confirmed = confirm(`الرقم ده مربوط بحساب مالك على ${linkedUnits} — نربط ${thisUnit} بنفس الحساب؟\nهيدخل برقمه السري المعتاد ويلاقي الشقتين، وكل شقة حسابها لوحدها.`);
            if (!confirmed) return;
            body.action = 'link_existing_owner';
        }
        // إعادة إصدار PIN لحساب مرتبط بتلغي رمز المالك الحالي فورًا، فبنسأل قبلها. الإلغاء = مفيش نداء ولا تغيير.
        if (!body.action && targetResident && targetResident.userId) {
            const unitLabel = typeof formatApartmentLabelArabic === 'function'
                ? formatApartmentLabelArabic(targetResident.apartmentNumber)
                : `شقة ${targetResident.apartmentNumber || ''}`;
            const reissueMessage = `هيتلغي رمز دخول المالك الحالي على ${unitLabel} فورًا، وهيتعمل رمز مؤقت جديد. المالك مش هيقدر يدخل بالرمز القديم.`;
            // نفس نافذة التأكيد الموحّدة اللي DS.confirm بيروحلها جوه التطبيق.
            const reissueConfirmed = typeof appConfirmRecord === 'function'
                ? await appConfirmRecord({
                    title: 'تأكيد إعادة إصدار رمز دخول مؤقت',
                    message: reissueMessage,
                    acceptLabel: 'إعادة إصدار رمز دخول مؤقت'
                })
                : confirm(reissueMessage);
            if (!reissueConfirmed) return;
        }
        // إنشاء حساب مالك جديد بيعمل حساب دخول على السيرفر ورمز مؤقت بيتسلّم مرة واحدة،
        // فبنسأل قبلها. الإلغاء = مفيش نداء ولا حساب جديد.
        if (!body.action && targetResident && !targetResident.userId) {
            const unitLabel = typeof formatApartmentLabelArabic === 'function'
                ? formatApartmentLabelArabic(targetResident.apartmentNumber)
                : `شقة ${targetResident.apartmentNumber || ''}`;
            const createMessage = `هنعمل حساب دخول جديد لمالك ${unitLabel} بالرقم ${targetResident.phone || ''}. هيظهر رمز مؤقت هنا مرة واحدة، وتبعته للمالك بنفسك.`;
            const createConfirmed = typeof appConfirmRecord === 'function'
                ? await appConfirmRecord({
                    title: 'تأكيد إنشاء حساب المالك',
                    message: createMessage,
                    acceptLabel: 'إنشاء حساب المالك'
                })
                : confirm(createMessage);
            if (!createConfirmed) return;
        }
        const linking = body.action === 'link_existing_owner';
        // زر الإجراء بيتقفل ويبان عليه التحميل وقت النداء، عشان ضغطتين ورا بعض ميعملوش طلبين
        // و(في حالة إعادة الإصدار) رمزين. لو DS مش محمّل بنكمّل عادي.
        const triggerButton = typeof document !== 'undefined'
            ? [...document.querySelectorAll('[data-action="provisionOwnerAccess"]')]
                .find(node => String(/** @type {HTMLElement} */ (node).dataset.args || '').includes(String(residentId)))
            : null;
        const callManageOwnerAccess = () => supabaseClient.functions.invoke('manage-owner-access', { body });
        const ds = typeof window !== 'undefined' ? window.DS : null;
        const result = triggerButton && ds && typeof ds.busy === 'function'
            ? await ds.busy(triggerButton, callManageOwnerAccess)
            : await callManageOwnerAccess();
        data = result.data;
        if (result.error || (linking ? data?.ok !== true : !data?.temporary_pin)) {
            const errorCode = await getOwnerProvisioningErrorCode(result.error, data);
            const status = result.error?.context?.status;
            console.error('Owner provisioning failed:', errorCode || result.error?.message || 'unknown error');
            const fallback = status
                ? `وصل الطلب إلى Supabase لكنه رُفض (HTTP ${status}). راجع الخطأ أو أعد المحاولة لاحقًا.`
                : 'تعذر الاتصال بـ Supabase. تحقق من الإنترنت ثم أعد المحاولة.';
            toast(messages[errorCode] || fallback, 'error');
            return;
        }
        // الشقة نفسها هي اللي اتغيّرت (user_id/phone). تحديثها هي بس بدل تحميل الحالة كلها
        // بيخلّي الرمز يظهر أسرع بنفس البيانات اللي اللوحة بتقراها.
        if (linking) {
            const linked = typeof refreshResidentAfterOwnerAccess === 'function'
                ? await refreshResidentAfterOwnerAccess(residentId)
                : await loadState();
            if (linked !== true) {
                toast('تم ربط الشقة، لكن تعذر تحديث البيانات. أعد تحميل الصفحة للتأكد من الحساب.', 'error');
                return;
            }
            renderAll();
            if (typeof renderSettingsOwnerAccess === 'function') renderSettingsOwnerAccess();
            toast(data?.already_linked
                ? 'الشقة مربوطة بالحساب ده بالفعل.'
                : 'تم ربط الشقة بحساب المالك. نفس الرقم السري بيفتح الشقتين، وكل شقة حسابها لوحدها.', 'success');
            return;
        }
        // الرمز وصل في رد الدالة نفسه، ومفيش قراءة تانية بتغيّره: بيتعرض فورًا،
        // وتحديث الشقة ورسم الشاشات بيمشي بعده في الخلفية بدل ما يحبس الرمز.
        showOwnerTempPin(targetResident, data);
        const refresh = typeof refreshResidentAfterOwnerAccess === 'function'
            ? refreshResidentAfterOwnerAccess(residentId)
            : loadState();
        Promise.resolve(refresh).then(ok => {
            if (ok !== true) {
                toast('تم إصدار الرمز، لكن تعذر تحديث الشقة في الشاشة. أعد تحميل الصفحة قبل إعادة الإصدار.', 'error');
                return;
            }
            renderAll();
            if (typeof renderSettingsOwnerAccess === 'function') renderSettingsOwnerAccess();
        }, () => {
            toast('تم إصدار الرمز، لكن تعذر تحديث الشقة في الشاشة. أعد تحميل الصفحة قبل إعادة الإصدار.', 'error');
        });
    } catch (error) {
        console.error('Owner provisioning refresh failed:', error);
        toast('تم إنشاء الحساب لكن تعذر تحديث البيانات. أعد تحميل الصفحة قبل متابعة العمل.', 'error');
    }
}

// الرمز المعروض هو اللي رجع من الدالة في نفس النداء (data.temporary_pin)، مش قيمة محفوظة.
function showOwnerTempPin(resident, data) {
    const phoneDisplay = /** @type {any} */ (document.getElementById('ownerTempPinPhone'));
    if (!phoneDisplay) return;
    phoneDisplay.textContent = data.phone;
    phoneDisplay.dataset.phone = data.phone;
    phoneDisplay.dataset.apartmentNumber = resident?.apartmentNumber || '';
    phoneDisplay.dataset.ownerName = resident?.name || '';
    phoneDisplay.dataset.buildingName = state.buildingName || '';
    /** @type {any} */ (document.getElementById('ownerTempPinValue')).value = data.temporary_pin;
    const modal = /** @type {any} */ (document.getElementById('ownerTempPinModal'));
    setModalVisibility(modal, true);
}

const MANZIL_APP_URL = 'https://manzilsystem.github.io/Manzil/';

// رسالة واتساب للمالك عند إنشاء رمز دخول مؤقت: خطوات الدخول الأول وما يظهر في البوابة فعلًا.
// No title and no gender: the message never guesses who is reading it, and the name is left out
// entirely so nothing has to be assumed about the owner.
function buildOwnerTempPinMessage(pin, apartmentNumber, buildingName) {
    const building = String(buildingName || '').trim();
    const apartment = String(apartmentNumber || '').trim();
    const apartmentLabel = apartment && typeof toArabicDigits === 'function' ? toArabicDigits(apartment) : apartment;
    const place = [building, apartmentLabel ? `شقة ${apartmentLabel}` : ''].filter(Boolean).join('، ');
    return [
        'أهلًا بحضرتك 👋',
        `تم تجهيز دخولك لتطبيق منزل${place ? ` — ${place}` : ''}.`,
        '',
        '🔑 رمز الدخول المؤقت:',
        pin,
        '⚠️ متشاركهوش مع أي حد.',
        '',
        '📲 أول مرة تدخل، اتبع الخطوات دي بالترتيب:',
        `1️⃣ افتح الرابط: ${MANZIL_APP_URL}`,
        '2️⃣ اختار «مالك الشقة».',
        '3️⃣ اكتب رقم الموبايل المسجل للشقة (نفس الرقم اللي وصلتك عليه الرسالة دي).',
        '4️⃣ في خانة الرقم السري اكتب الرمز المؤقت اللي فوق.',
        '5️⃣ هيطلب منك رقم سري جديد من ٦ أرقام — اختاره وافتكره، وده اللي هتدخل بيه بعد كده.',
        '',
        'هتلاقي في التطبيق (للعرض فقط):',
        '💰 المدفوع والمتبقي من اشتراكك وأي متأخرات',
        '🧾 طرق السداد وموعد الاستحقاق',
        '📜 إيصالات السداد وسجل الدفعات',
        '🔔 إشعارات حسابك',
        '📢 إعلانات العمارة',
        '',
        '📞 لو الرمز مشتغلش أو حصلت أي مشكلة، كلم مدير العمارة.'
    ].join('\n');
}

function sendOwnerTempPinOnWhatsApp() {
    const phoneDisplay = /** @type {any} */ (document.getElementById('ownerTempPinPhone'));
    const pin = /** @type {any} */ (document.getElementById('ownerTempPinValue'))?.value.trim() || '';
    const storedPhone = String(phoneDisplay?.dataset.phone || '');
    // Normalize Egyptian 01XXXXXXXXX to 20XXXXXXXXXX and keep international numbers as digits.
    const phoneDigits = typeof cleanPhone === 'function' ? cleanPhone(storedPhone) : storedPhone.replace(/\D/g, '');
    const apartmentNumber = String(phoneDisplay?.dataset.apartmentNumber || '').trim();
    const ownerName = String(phoneDisplay?.dataset.ownerName || '').trim();
    const buildingName = String(phoneDisplay?.dataset.buildingName || '').trim();
    if (!/^[1-9]\d{7,14}$/.test(phoneDigits)) {
        toast('رقم المالك المسجل غير صالح؛ انسخ الرمز وأرسله يدويًا.', 'error');
        return;
    }
    if (!/^\d{8}$/.test(pin)) {
        toast('لا يوجد PIN مؤقت صالح من 8 أرقام لإرساله.', 'error');
        return;
    }
    const message = buildOwnerTempPinMessage(pin, apartmentNumber, buildingName);
    const url = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
    // نفس الجارد بتاع التذاكر والإيصالات: ضغطتين بسرعة ما بيفتحوش تابين وما بيبعتوش الرمز مرتين.
    if (typeof openWhatsAppWithLog === 'function') {
        openWhatsAppWithLog({
            kind: 'temp_pin', phone: phoneDigits, url, apartment: apartmentNumber,
            ownerName, label: 'رمز الدخول'
        });
        return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    toast('فتحنا واتساب على رقم المالك المسجل. راجع الرسالة واضغط «إرسال».', 'success');
}

async function copyOwnerTempPin() {
    const input = /** @type {any} */ (document.getElementById('ownerTempPinValue'));
    input.select();
    let copied = false;
    try {
        await navigator.clipboard.writeText(input.value);
        copied = true;
    } catch {
        try { copied = document.execCommand('copy'); } catch {}
    }
    toast(copied ? 'تم نسخ الرمز. شاركه مع المالك مباشرةً.' : 'تعذر نسخ الرمز؛ حدده وانسخه يدويًا.', copied ? 'success' : 'error');
}

function closeOwnerTempPinModal() {
    const input = /** @type {any} */ (document.getElementById('ownerTempPinValue'));
    input.value = '';
    const modal = /** @type {any} */ (document.getElementById('ownerTempPinModal'));
    setModalVisibility(modal, false);
}

// الإغلاق بالغلط (ضغطة بره المودال أو Esc) بيضيّع رمز بيتعرض مرة واحدة، فبنسأل قبله.
// زرار X مقصود، فبيقفل على طول زي باقي المودالات.
async function confirmCloseOwnerTempPinModal() {
    const input = /** @type {any} */ (document.getElementById('ownerTempPinValue'));
    const shown = String(input && input.value ? input.value : '').trim();
    if (!shown) { closeOwnerTempPinModal(); return; }
    const message = 'الرمز المؤقت بيظهر مرة واحدة بس. لو قفلت النافذة هتحتاج تعمل رمز جديد للمالك.';
    const confirmed = typeof appConfirmRecord === 'function'
        ? await appConfirmRecord({
            title: 'تأكيد إغلاق نافذة الرمز',
            message,
            acceptLabel: 'إغلاق وإلغاء الرمز'
        })
        : confirm(message);
    if (confirmed) closeOwnerTempPinModal();
}

async function deleteResident(id, requestId = null) {
    if (!requireManager()) return;
    const r = state.residents.find(x => x.id === id); if (!r) return;
    if (state.income.some(payment => payment.residentId === id)) {
        toast('لا يمكن حذف شقة لها تحصيلات مسجلة؛ احتفظ بالسجل المالي ولا تحذف بياناتها.', 'error');
        return;
    }
    if ((Array.isArray(state.adjustments) ? state.adjustments : []).some(item => item.residentId === id)) {
        toast('لا يمكن حذف شقة لها إعفاءات أو تسويات مسجلة؛ احتفظ بالسجل المالي ولا تحذف بياناتها.', 'error');
        return;
    }
    const assistantRequestId = requestId ? crudBeginAssistantDelete('resident_delete', requestId) : null;
    if (requestId && assistantRequestId !== requestId) return;
    if (!requestId && (await confirmRecordDeletion(`شقة ${r.name} (رقم ${toArabicDigits(r.apartmentNumber)})`)) !== true) return;
    const previousState = cloneStateSnapshot();
    state.residents = state.residents.filter(x => x.id !== id);
    const details = `${r.name} - شقة ${r.apartmentNumber}`;
    logAction('حذف شقة', assistantRequestId ? crudAssistantAuditDetails(details) : details);
    if (!await saveWithRollback(previousState, assistantRequestId)) {
        if (assistantRequestId) markAssistantOperationSaveUncertain(assistantRequestId);
        return;
    }
    if (assistantRequestId) completeAssistantOperation(assistantRequestId);
    toast('تم حذف الشقة بنجاح', 'success');
    if (r.userId) await releaseOwnerAccountAfterApartmentDeletion(r.userId);
}

/* حذف الشقة مش بيمسح حساب المالك، فالحساب يفضل موجود والرقم يفضل محجوز.
   بنطلب من الوظيفة تمسحه، وهي بترفض لو الحساب لسه مرتبط بشقة تانية. */
async function releaseOwnerAccountAfterApartmentDeletion(userId) {
    if (!userId) return;
    try {
        const result = await supabaseClient.functions.invoke('manage-owner-access', {
            body: { action: 'release_owner_account', user_id: String(userId) }
        });
        if (result.error) {
            const errorCode = await getOwnerProvisioningErrorCode(result.error, result.data);
            console.error('Owner account release failed:', errorCode || result.error?.message || 'unknown error');
            if (errorCode !== 'account_still_linked') {
                toast('اتحذفت الشقة، لكن حساب المالك المرتبط بيها لم يُحذف تلقائيًا. تقدر تحذفه من الإعدادات.', 'info');
            }
        }
    } catch (error) {
        console.error('Owner account release failed:', error);
        toast('اتحذفت الشقة، لكن حساب المالك المرتبط بيها لم يُحذف تلقائيًا. تقدر تحذفه من الإعدادات.', 'info');
    }
}

function getIncomePurposeCashHint(purpose, forEdit) {
    const code = crudIncomePurposeFormCode(purpose);
    if (code === 'development') return 'غرض التطوير يُودع في صندوق التطوير فقط.';
    if (code === 'emergency') return 'غرض الصيانة الطارئة يُودع في صندوق الصيانة الطارئة فقط.';
    if (code === 'other' && !forEdit) return 'غرض «أخرى» يُكتب بالتفصيل في الملاحظات، ويمكن اختيار الصندوق المستلم.';
    if (forEdit) return 'يمكنك تعديل الصندوق مع الحفاظ على تاريخ التحصيل.';
    if (crudIncomePurposeLocked(purpose)) {
        return 'غرض «' + crudIncomePurposeLabel(purpose) + '» يُودع في الخزنة الرئيسية.';
    }
    return 'يمكنك اختيار الصندوق المستلم لهذا الغرض.';
}

function syncIncomePurposeCashAccount(purposeSelectId, cashAccountSelectId, options = {}) {
    const purposeSelect = /** @type {HTMLSelectElement} */ (document.getElementById(purposeSelectId));
    const cashAccountSelect = /** @type {HTMLSelectElement} */ (document.getElementById(cashAccountSelectId));
    const purpose = crudIncomePurpose(purposeSelect?.value);
    if (!cashAccountSelect) return purpose;
    const locked = purpose === 'development' || purpose === 'emergency'
        || (!options.forEdit && crudIncomePurposeLocked(purpose));
    if (locked || options.resetUnlocked) {
        cashAccountSelect.value = crudIncomePurposeCashAccount(purpose);
    }
    cashAccountSelect.disabled = locked;
    if (typeof cashAccountSelect.setAttribute === 'function') {
        cashAccountSelect.setAttribute('aria-disabled', locked ? 'true' : 'false');
    }
    const hint = document.getElementById(options.hintId || '');
    if (hint) hint.textContent = getIncomePurposeCashHint(purpose, options.forEdit === true);
    return purpose;
}

function getIncomeSettlementFromForm() {
    const id = String(/** @type {HTMLSelectElement | null} */ (document.getElementById('incomeSettlementSelect'))?.value || '');
    return (Array.isArray(state.adjustments) ? state.adjustments : []).find(item =>
        item.id === id && item.kind === 'settlement'
    ) || null;
}

function refreshIncomeSettlementOptions(residentId, preferredId = '') {
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeSettlementSelect'));
    const hint = document.getElementById('incomeSettlementHint');
    if (!select) return [];
    const options = (Array.isArray(state.adjustments) ? state.adjustments : [])
        .filter(item => item.residentId === residentId && item.kind === 'settlement')
        .map(item => ({ adjustment: item, remaining: getSettlementRemainingAmount(item) }))
        .filter(item => item.remaining > 0)
        .sort((a, b) => String(a.adjustment.effectiveMonth || '').localeCompare(String(b.adjustment.effectiveMonth || '')));
    select.innerHTML = '<option value="">اختر تسوية مفتوحة</option>' + options.map(({ adjustment, remaining }) => {
        const month = adjustmentMonthKeyToLabel(String(adjustment.effectiveMonth || '').slice(0, 7));
        return '<option value="' + crudHtmlEscape(adjustment.id) + '">'
            + crudHtmlEscape(month + ' · متبقٍ ' + formatSubscriptionAmount(remaining) + ' ج.م · ' + (adjustment.reason || '')) + '</option>';
    }).join('');
    const selected = options.find(item => item.adjustment.id === preferredId) || options[0];
    select.value = selected ? selected.adjustment.id : '';
    select.disabled = options.length === 0;
    if (hint) hint.textContent = options.length
        ? 'اختر اتفاق التسوية، وسيُحدد شهره والمبلغ المتبقي تلقائيًا.'
        : 'لا توجد تسويات مفتوحة لهذه الشقة. سجّل اتفاق التسوية أولًا من الإعفاءات والتخفيضات والتسويات.';
    return options;
}

function handleIncomeSettlementChange() {
    const adjustment = getIncomeSettlementFromForm();
    const resident = getIncomeResidentFromForm();
    const monthSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeMonth'));
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeAmount'));
    const hint = document.getElementById('incomeSettlementHint');
    if (!adjustment || !resident) {
        if (monthSelect) monthSelect.disabled = false;
        if (amountInput) amountInput.max = '';
        if (hint && resident) hint.textContent = 'اختر اتفاق تسوية مفتوحًا.';
        previewIncomeAllocation();
        return;
    }
    const month = monthKeyToLabel(String(adjustment.effectiveMonth || '').slice(0, 7));
    refreshIncomeMonthOptions(resident.id, month);
    if (monthSelect) {
        monthSelect.value = month;
        monthSelect.disabled = true;
    }
    const remaining = getSettlementRemainingAmount(adjustment);
    const paid = getSettlementPaidAmount(adjustment.id);
    if (amountInput) {
        amountInput.max = remaining.toFixed(2);
        if (!incomeAmountManual || Number(amountInput.value) > remaining) {
            amountInput.value = remaining > 0 ? remaining.toFixed(2) : '';
            incomeAmountManual = false;
        }
    }
    if (hint) hint.textContent = 'المبلغ المتفق عليه: ' + formatSubscriptionAmount(adjustment.amount)
        + ' ج.م · المدفوع: ' + formatSubscriptionAmount(paid)
        + ' ج.م · المتبقي: ' + formatSubscriptionAmount(remaining) + ' ج.م';
    previewIncomeAllocation();
}

function handleIncomePurposeChange() {
    const purpose = syncIncomePurposeCashAccount('incomePurpose', 'incomeCashAccount', {
        resetUnlocked: true,
        hintId: 'incomePurposeCashHint'
    });
    syncIncomePurposeUi();
    const resident = getIncomeResidentFromForm();
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeAmount'));
    if (purpose !== 'settlement') amountInput?.removeAttribute('max');
    if (purpose === 'subscription' && resident) {
        const monthSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeMonth'));
        if (monthSelect) monthSelect.disabled = false;
        if (!incomeSelectedMonths.size) selectFirstUnpaidIncomeMonth(resident);
        renderIncomeMonthsGrid(resident);
        if (!incomeAmountManual) syncIncomeAmountFromSelection();
    } else if (purpose === 'settlement') {
        refreshIncomeSettlementOptions(resident?.id || '');
        handleIncomeSettlementChange();
    } else {
        const monthSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeMonth'));
        if (monthSelect) monthSelect.disabled = false;
        refreshIncomeMonthOptions(resident?.id || '', getCurrentMonth());
        if (monthSelect && !monthSelect.value) monthSelect.value = getCurrentMonth();
        previewIncomeAllocation();
    }
    renderIncomeResidentSummary();
    previewIncomeAllocation();
}

function handleIncomeEditPurposeChange() {
    syncIncomePurposeCashAccount('incomeEditPurpose', 'incomeEditCashAccount', {
        forEdit: true,
        resetUnlocked: true,
        hintId: 'incomeEditPurposeHint'
    });
}

function crudIncomeMonthLabels(resident, includeMonths = []) {
    if (typeof getIncomeMonthLabels === 'function') return getIncomeMonthLabels(resident, includeMonths);
    if (typeof getActiveBuildingMonths === 'function') return getActiveBuildingMonths();
    return [getCurrentMonth()];
}

function crudApartmentLabel(value) {
    if (typeof formatApartmentLabel === 'function') return formatApartmentLabel(value);
    const raw = String(value ?? '').trim();
    if (!raw) return 'شقة —';
    return /^شقة(?:\s|$)/.test(raw) ? raw : `شقة ${raw}`;
}

function crudHtmlEscape(value) {
    return typeof esc === 'function' ? esc(value) : String(value ?? '');
}

function crudIncomeMonthOptionLabel(resident, month) {
    return typeof getIncomeMonthOptionLabel === 'function' ? displayMonth(getIncomeMonthOptionLabel(resident, month)) : displayMonth(month);
}

function refreshIncomeMonthOptions(residentId, preferredMonth = '') {
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('incomeMonth'));
    if (!select) return;
    const resident = state.residents.find(item => item.id === residentId) || null;
    const currentMonth = getCurrentMonth();
    const previous = preferredMonth || select.value || currentMonth;
    const labels = crudIncomeMonthLabels(resident, [previous]);
    select.innerHTML = labels
        .map(month => `<option value="${crudHtmlEscape(month)}">${crudHtmlEscape(crudIncomeMonthOptionLabel(resident, month))}</option>`)
        .join('');
    if (labels.includes(previous)) select.value = previous;
    else if (labels.includes(currentMonth)) select.value = currentMonth;
    else if (labels.length) select.value = labels[labels.length - 1];
}

let incomeSelectedMonths = new Set();
let incomeAmountManual = false;

function getIncomeResidentFromForm() {
    const residentId = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeResident'))?.value || '';
    return state.residents.find(item => item.id === residentId) || null;
}

function getSelectedIncomeMonths() {
    const grid = document.getElementById('incomeMonthsGrid');
    if (!grid || typeof grid.querySelectorAll !== 'function') {
        const fallback = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeMonth'))?.value || '';
        return fallback ? [fallback] : [];
    }
    return Array.from(grid.querySelectorAll('input[data-income-month]:checked'))
        .map(input => input.getAttribute('data-income-month') || '')
        .filter(Boolean);
}

function getIncomeBillingStartKey(resident) {
    return (getResidentBillingStartKey(resident) || '').slice(0, 7);
}

function getIncomePickerLabel() {
    const picker = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeMonthPicker'));
    return monthKeyToLabel(picker?.value || '');
}

function syncIncomeMonthPicker(resident, monthLabel = '') {
    const picker = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeMonthPicker'));
    if (!picker) return;
    const label = monthLabel || getSelectedIncomeMonths()[0] || getCurrentMonth();
    const key = monthLabelToKey(label);
    if (key) picker.value = key.slice(0, 7);
    updateIncomeMonthPickerHint(resident);
}

function getIncomeMonthPickerStatus(resident, monthLabel) {
    const key = monthLabelToKey(monthLabel);
    const picker = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeMonthPicker'));
    if (!resident || !key || !picker?.value) return null;
    if (key.slice(0, 7) !== String(picker.value).slice(0, 7)) return null;
    return {
        key,
        due: getSubscriptionAmountForMonth(resident, monthLabel),
        paid: getMonthlyDuePaidAmount(resident.id, monthLabel),
        adjusted: typeof getAdjustmentAmountForMonth === 'function'
            ? getAdjustmentAmountForMonth(resident.id, monthLabel)
            : 0,
        outstanding: getMonthOutstanding(resident, monthLabel)
    };
}

function updateIncomeMonthPickerHint(resident = null) {
    const hint = document.getElementById('incomeMonthPickerHint');
    if (!hint) return;
    const target = resident || getIncomeResidentFromForm();
    if (!target) {
        hint.className = 'text-xs text-slate-500';
        hint.textContent = 'اختر الشقة أولًا لعرض حالة الشهر.';
        return;
    }
    const picker = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeMonthPicker'));
    const key = String(picker?.value || '');
    const label = monthKeyToLabel(key);
    if (!label) {
        hint.className = 'text-xs text-slate-500';
        hint.textContent = 'اختر شهر التحصيل من الكلندر.';
        return;
    }
    const createdKey = getIncomeBillingStartKey(target);
    if (createdKey && key < createdKey) {
        hint.className = 'text-xs text-rose-300';
        hint.textContent = `هذا الشهر قبل بداية محاسبة الشقة (${displayMonth(monthKeyToLabel(createdKey))}). اختر الشهر لتأكيد تعديل بداية المحاسبة.`;
        return;
    }
    const status = getIncomeMonthPickerStatus(target, label);
    if (!status) return;
    const parts = [
        `مستحق ${fmtMoney(status.due)}`,
        `مدفوع ${fmtMoney(status.paid)}`
    ];
    if (status.adjusted > 0) parts.push(`إعفاء/تخفيض/تسوية ${fmtMoney(status.adjusted)}`);
    parts.push(`متبقٍ ${fmtMoney(status.outstanding)}`);
    if (status.outstanding <= 0) {
        hint.className = 'text-xs text-emerald-300';
        hint.textContent = `${parts.join(' · ')} — الشهر مسدد بالكامل.`;
    } else {
        hint.className = 'text-xs text-slate-400';
        hint.textContent = parts.join(' · ');
    }
}

function ensureSubscriptionRateFromBillingStart(resident) {
    const startKey = getResidentBillingStartKey(resident);
    if (!startKey) return null;
    const rates = Array.isArray(resident.subscriptionRates) ? resident.subscriptionRates : [];
    const earliestRate = rates
        .filter(rate => /^\d{4}-\d{2}-01$/.test(String(rate.effectiveMonth || '')))
        .sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth))[0];
    if (!earliestRate || earliestRate.effectiveMonth <= startKey) return null;
    const amount = Math.max(0, Number(earliestRate.monthlyAmount) || 0);
    resident.subscriptionRates = rates
        .concat({ effectiveMonth: startKey, monthlyAmount: amount })
        .sort((a, b) => String(a.effectiveMonth).localeCompare(String(b.effectiveMonth)));
    return amount;
}

async function adjustResidentBillingStart(resident, monthKey) {
    const startConflict = typeof getBillingStartPaymentConflict === 'function'
        ? getBillingStartPaymentConflict(resident, `${monthKey}-01`, resident.billingStartMonth || '')
        : null;
    if (startConflict) { toast(billingStartPaymentConflictMessage(startConflict), 'error'); return false; }
    const previousState = cloneStateSnapshot();
    resident.billingStartMonth = `${monthKey}-01`;
    const backfilled = ensureSubscriptionRateFromBillingStart(resident);
    let details = `${resident.name} - شقة ${resident.apartmentNumber}: ${monthKeyToLabel(monthKey)}`;
    if (backfilled !== null) details += ` · سعر تاريخي ${fmtNumRaw(backfilled)} ج.م`;
    logAction('تعديل بداية المحاسبة', details);
    if (!await saveWithRollback(previousState)) return false;
    updateIncomeMonthPickerHint(resident);
    return true;
}

async function handleIncomeMonthPickerChange() {
    const resident = getIncomeResidentFromForm();
    const picker = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeMonthPicker'));
    const key = String(picker?.value || '');
    const label = monthKeyToLabel(key);
    if (!resident || !label) {
        updateIncomeMonthPickerHint(resident);
        return;
    }
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeAmount'));
    const billingStartKey = getIncomeBillingStartKey(resident);
    if (billingStartKey && key < billingStartKey) {
        const [fromYear, fromMonth] = key.split('-').map(Number);
        const [toYear, toMonth] = billingStartKey.split('-').map(Number);
        const addedMonths = Math.max(0, (toYear - fromYear) * 12 + (toMonth - fromMonth));
        const monthly = Number(resident.monthlyAmount) || 0;
        const addedText = monthly > 0
            ? `\nسيضيف ذلك ${arMonthsLabel(addedMonths)}، أي نحو ${fmtMoney(addedMonths * monthly)} متأخرات على الشقة.`
            : `\nسيضيف ذلك ${arMonthsLabel(addedMonths)} متأخرات على الشقة.`;
        const confirmed = confirm(`الشهر المختار ${displayMonth(label)} قبل بداية محاسبة الشقة (${displayMonth(monthKeyToLabel(billingStartKey))}).${addedText}\nهل تريد تعديل بداية المحاسبة إلى ${displayMonth(label)} لتحصيله؟`);
        if (!confirmed) {
            incomeSelectedMonths = new Set();
            incomeAmountManual = false;
            renderIncomeMonthsGrid(resident);
            if (amountInput) amountInput.value = '';
            previewIncomeAllocation();
            updateIncomeMonthPickerHint(resident);
            return;
        }
        if (!await adjustResidentBillingStart(resident, key)) return;
        toast(`تم تعديل بداية المحاسبة إلى ${displayMonth(label)}.`, 'success');
        renderIncomeResidentSummary();
    }
    const outstanding = getMonthOutstanding(resident, label);
    incomeSelectedMonths = outstanding > 0 ? new Set([label]) : new Set();
    incomeAmountManual = false;
    renderIncomeMonthsGrid(resident);
    if (outstanding > 0) {
        syncIncomeAmountFromSelection();
    } else {
        if (amountInput) amountInput.value = '';
        toast('الشهر المختار مسدد بالكامل — اختر شهرًا غير مسدد.', 'info');
    }
    previewIncomeAllocation();
    updateIncomeMonthPickerHint(resident);
}

function getIncomeMonthStatus(resident, month) {
    const key = monthLabelToKey(month);
    const currentKey = getLocalMonthKey();
    const outstanding = getMonthOutstanding(resident, month);
    const settlement = resident && typeof getSettlementAdjustmentForMonth === 'function'
        ? getSettlementAdjustmentForMonth(resident.id, month) : null;
    const settlementPaid = settlement && typeof getSettlementPaidAmount === 'function'
        ? getSettlementPaidAmount(settlement.id) : 0;
    const monthKey = key ? key.slice(0, 7) : '';
    const future = Boolean(monthKey && monthKey > currentKey);
    const late = Boolean(monthKey && monthKey < currentKey)
        || (typeof isSubscriptionMonthOverdue === 'function' && isSubscriptionMonthOverdue(month));
    return {
        key,
        outstanding,
        late,
        future,
        disabled: outstanding <= 0 || Boolean(settlement),
        status: settlement
            ? outstanding <= 0 ? 'التسوية مسددة' : settlementPaid > 0 ? 'تسوية جزئية' : 'تسوية قائمة'
            : outstanding <= 0 ? 'مسدد' : future ? 'قادم' : late ? 'متأخر' : 'مستحق'
    };
}

function selectFirstUnpaidIncomeMonth(resident) {
    if (!resident) return;
    const labels = typeof getIncomeCollectionMonthLabels === 'function'
        ? getIncomeCollectionMonthLabels(resident, 12)
        : [];
    const first = labels.find(month => getMonthOutstanding(resident, month) > 0
        && !(typeof getSettlementAdjustmentForMonth === 'function'
            && getSettlementAdjustmentForMonth(resident.id, month)));
    incomeSelectedMonths = new Set(first ? [first] : []);
    syncIncomeMonthPicker(resident, first || getCurrentMonth());
}

function renderIncomeMonthsGrid(resident) {
    const grid = document.getElementById('incomeMonthsGrid');
    if (!grid) return;
    if (!resident) {
        incomeSelectedMonths.clear();
        grid.innerHTML = '<p class="text-xs text-slate-500">اختر الشقة أولًا لعرض الشهور.</p>';
        return;
    }
    const labels = typeof getIncomeCollectionMonthLabels === 'function'
        ? getIncomeCollectionMonthLabels(resident, 12, getIncomePickerLabel() ? [getIncomePickerLabel()] : [])
        : [];
    const payable = new Set(labels.filter(month => getMonthOutstanding(resident, month) > 0
        && !(typeof getSettlementAdjustmentForMonth === 'function'
            && getSettlementAdjustmentForMonth(resident.id, month))));
    incomeSelectedMonths = new Set(Array.from(incomeSelectedMonths).filter(month => payable.has(month)));
    grid.innerHTML = labels.map(month => {
        const info = getIncomeMonthStatus(resident, month);
        const checked = incomeSelectedMonths.has(month) && !info.disabled;
        const badgeClass = info.disabled
            ? 'text-slate-500 border-slate-700/60'
            : info.late
                ? 'text-amber-300 border-amber-500/40'
                : info.future
                    ? 'text-sky-300 border-sky-500/30'
                    : 'text-emerald-300 border-emerald-500/30';
        const settlement = typeof getSettlementAdjustmentForMonth === 'function'
            ? getSettlementAdjustmentForMonth(resident.id, month) : null;
        const due = settlement ? Number(settlement.amount) || 0 : getSubscriptionAmountForMonth(resident, month);
        // Product rule: user approved 2026-11-26 02:22 EET ("ما نحسبلوش مرتين")
        // and 02:38 EET ("موافقك يابطل").
        // Earlier subscription payments count too.
        const paid = getMonthlyDuePaidAmount(resident.id, month);
        return `<label class="income-month-row flex items-start gap-2 rounded-xl border px-2.5 py-2 text-xs ${info.disabled ? 'border-slate-800/60 opacity-60' : 'border-slate-700/60'}">
            <input type="checkbox" data-income-month="${crudHtmlEscape(month)}" ${checked ? 'checked' : ''} ${info.disabled ? 'disabled' : ''} data-on="change" data-action="handleIncomeMonthToggle" data-pass="element" aria-label="${crudHtmlEscape(`${displayMonth(month)} ${info.status}`)}" class="mt-0.5 h-4 w-4 accent-emerald-500">
            <span class="flex-1 min-w-0">
                <span class="font-bold">${crudHtmlEscape(displayMonth(month))}</span>
                <span class="mx-1 rounded-full border px-1.5 py-0.5 text-xs ${badgeClass}">${info.status}</span>
                <span class="block text-xs text-slate-500">مستحق ${fmtNum(due)} · مدفوع ${fmtNum(paid)} · متبقٍ ${fmtNum(info.outstanding)}</span>
            </span>
        </label>`;
    }).join('');
}

function handleIncomeMonthToggle(input) {
    const month = input?.getAttribute?.('data-income-month') || '';
    if (!month) return;
    if (input.checked) incomeSelectedMonths.add(month);
    else incomeSelectedMonths.delete(month);
    const selected = Array.from(incomeSelectedMonths)
        .sort((a, b) => (monthLabelToKey(a) || '').localeCompare(monthLabelToKey(b) || ''));
    if (selected.length) syncIncomeMonthPicker(getIncomeResidentFromForm(), selected[0]);
    else updateIncomeMonthPickerHint(getIncomeResidentFromForm());
    if (!incomeAmountManual) syncIncomeAmountFromSelection();
    previewIncomeAllocation();
}

function syncIncomeAmountFromSelection() {
    const resident = getIncomeResidentFromForm();
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeAmount'));
    if (!resident || !amountInput) return;
    const totalCents = getSelectedIncomeMonths().reduce(
        (sum, month) => sum + Math.round(getMonthOutstanding(resident, month) * 100),
        0
    );
    amountInput.value = totalCents > 0 ? String(totalCents / 100) : '';
    incomeAmountManual = false;
}

function handleIncomeAmountInput() {
    incomeAmountManual = true;
    previewIncomeAllocation();
}

function applyIncomeMonthQuickAction(action) {
    const resident = getIncomeResidentFromForm();
    if (!resident) {
        toast('اختر الشقة أولًا.', 'error');
        return;
    }
    const labels = typeof getIncomeCollectionMonthLabels === 'function'
        ? getIncomeCollectionMonthLabels(resident, 12)
        : [];
    const unpaid = labels.filter(month => getMonthOutstanding(resident, month) > 0);
    const currentKey = getLocalMonthKey();
    const currentMonth = getCurrentMonth();
    if (action === 'clear') {
        incomeSelectedMonths.clear();
    } else if (action === 'current') {
        incomeSelectedMonths = new Set(unpaid.includes(currentMonth) ? [currentMonth] : []);
        if (!unpaid.includes(currentMonth)) toast('الشهر الحالي مسدد بالكامل.', 'info');
    } else if (action === 'arrears') {
        const arrears = unpaid.filter(month => {
            const key = monthLabelToKey(month);
            return Boolean(key && key.slice(0, 7) < currentKey)
                || (typeof isSubscriptionMonthOverdue === 'function' && isSubscriptionMonthOverdue(month));
        });
        incomeSelectedMonths = new Set(arrears);
        if (!arrears.length) toast('لا توجد متأخرات مستحقة.', 'info');
    } else if (action === 'two' || action === 'three') {
        const count = action === 'two' ? 2 : 3;
        incomeSelectedMonths = new Set(unpaid.slice(0, count));
        if (!unpaid.length) toast('لا توجد شهور مستحقة.', 'info');
    }
    incomeAmountManual = false;
    const ordered = Array.from(incomeSelectedMonths)
        .sort((a, b) => (monthLabelToKey(a) || '').localeCompare(monthLabelToKey(b) || ''));
    if (ordered.length) syncIncomeMonthPicker(resident, ordered[0]);
    else updateIncomeMonthPickerHint(resident);
    renderIncomeMonthsGrid(resident);
    syncIncomeAmountFromSelection();
    previewIncomeAllocation();
}

function syncIncomePurposeUi() {
    const purpose = crudIncomePurpose(/** @type {HTMLSelectElement | null} */ (document.getElementById('incomePurpose'))?.value);
    const isSubscription = purpose === 'subscription';
    const isSettlement = purpose === 'settlement';
    const monthsWrap = document.getElementById('incomeMonthsWrap');
    const registrationWrap = document.getElementById('incomeNonSubscriptionMonthWrap');
    const settlementWrap = document.getElementById('incomeSettlementWrap');
    if (monthsWrap?.classList && typeof monthsWrap.classList.toggle === 'function') {
        monthsWrap.classList.toggle('hidden', !isSubscription);
    }
    if (registrationWrap?.classList && typeof registrationWrap.classList.toggle === 'function') {
        registrationWrap.classList.toggle('hidden', isSubscription);
    }
    if (settlementWrap?.classList && typeof settlementWrap.classList.toggle === 'function') {
        settlementWrap.classList.toggle('hidden', !isSettlement);
    }
}

function renderIncomeResidentSummary() {
    const box = document.getElementById('incomeResidentSummary');
    if (!box) return;
    const residentId = /** @type {HTMLSelectElement} */ (document.getElementById('incomeResident'))?.value || '';
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) {
        box.innerHTML = '';
        box.classList.add('hidden');
        return;
    }
    const summary = typeof getResidentCollectionSummary === 'function' ? getResidentCollectionSummary(resident) : null;
    const debt = summary?.debt || { count: 0, totalDebt: 0 };
    const purpose = crudIncomePurpose(/** @type {HTMLSelectElement} */ (document.getElementById('incomePurpose'))?.value);
    const cashAccountCode = /** @type {HTMLSelectElement} */ (document.getElementById('incomeCashAccount'))?.value || 'main';
    const lastPayment = summary?.lastPayment;
    const lastPaymentText = lastPayment
        ? `${formatDate(lastPayment.date)} · ${fmtMoney(lastPayment.amount)} · ${crudIncomePurposeLabel(lastPayment.purposeCode)}`
        : 'لا توجد دفعات سابقة';
    const statusClass = debt.count > 0
        ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
        : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30';
    const statusText = debt.count > 0 ? `متأخر ${fmtMoney(debt.totalDebt)}` : 'منتظم';
    box.innerHTML = `
        <div class="flex items-center justify-between gap-2">
            <p class="font-bold text-slate-200">${crudHtmlEscape((typeof formatApartmentLabelArabic === 'function' ? formatApartmentLabelArabic(resident.apartmentNumber) : formatApartmentLabel(resident.apartmentNumber)))} · ${crudHtmlEscape(resident.name || '—')}</p>
            <span class="rounded-full border px-2 py-0.5 text-xs font-bold ${statusClass}">${statusText}</span>
        </div>
        <p class="text-slate-400">الاشتراك الحالي: ${fmtMoney(summary?.currentSubscription || 0)} · مستحق هذا الشهر: ${fmtMoney(summary?.currentOutstanding || 0)}</p>
        <p class="text-slate-400">المتأخرات: ${fmtMoney(debt.totalDebt)} (${arMonthsLabel(debt.count)}) · آخر دفعة: ${crudHtmlEscape(lastPaymentText)}</p>
        <p class="text-emerald-300">الغرض: ${crudHtmlEscape(crudIncomePurposeLabel(purpose))} · الصندوق: ${crudHtmlEscape(crudCashAccountLabel(cashAccountCode))}</p>`;
    box.classList.remove('hidden');
}

function handleIncomeResidentChange() {
    const resident = getIncomeResidentFromForm();
    const purpose = crudIncomePurpose(/** @type {HTMLSelectElement | null} */ (document.getElementById('incomePurpose'))?.value);
    incomeSelectedMonths = new Set();
    incomeAmountManual = false;
    const monthSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeMonth'));
    if (monthSelect) monthSelect.disabled = false;
    refreshIncomeMonthOptions(resident?.id || '', getCurrentMonth());
    if (monthSelect) monthSelect.value = getCurrentMonth();
    if (purpose === 'settlement') {
        refreshIncomeSettlementOptions(resident?.id || '');
        handleIncomeSettlementChange();
    } else {
        selectFirstUnpaidIncomeMonth(resident);
        renderIncomeMonthsGrid(resident);
        if (!resident) {
            const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeAmount'));
            if (amountInput) amountInput.value = '';
        } else if (purpose === 'subscription') {
            syncIncomeAmountFromSelection();
        }
    }
    renderIncomeResidentSummary();
    previewIncomeAllocation();
}

function setIncomeNoteSuggestion(text) {
    const input = /** @type {HTMLTextAreaElement} */ (document.getElementById('incomeNotes'));
    if (!input) return;
    const current = String(input.value || '').trim();
    input.value = current ? `${current} · ${text}` : text;
    if (typeof input.focus === 'function') input.focus();
    previewIncomeAllocation();
}

const INCOME_LAST_METHOD_KEY = 'manzil.lastIncomePaymentMethod';

function rememberIncomePaymentMethod(method) {
    try { localStorage.setItem(INCOME_LAST_METHOD_KEY, String(method || '')); } catch (error) { /* storage unavailable */ }
}

function applyDefaultIncomePaymentMethod() {
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomePaymentMethod'));
    if (!select) return;
    let last = '';
    try { last = String(localStorage.getItem(INCOME_LAST_METHOD_KEY) || ''); } catch (error) { last = ''; }
    const available = Array.from(select.options || []).map(option => option.value).filter(Boolean);
    const pick = [last, 'cash'].find(method => method && available.includes(method)) || '';
    select.value = pick;
}

function showIncomeFieldError(fieldId, message, step) {
    if (step && step !== incomeWizardStep) setIncomeWizardStep(step);
    showFormFieldError(fieldId, message);
}

function toggleIncomeOtherMonth(force) {
    const box = document.getElementById('incomeOtherMonthBox');
    const link = document.getElementById('incomeOtherMonthLink');
    if (!box) return;
    const show = typeof force === 'boolean' ? force : box.classList.contains('hidden');
    if (show) box.classList.remove('hidden'); else box.classList.add('hidden');
    if (link) link.setAttribute('aria-expanded', show ? 'true' : 'false');
    if (show) {
        const picker = document.getElementById('incomeMonthPicker');
        if (picker && typeof picker.focus === 'function') picker.focus();
    }
}

function getIncomeFutureMonthsAhead(allocation) {
    const now = appNow();
    const nowIndex = now.getFullYear() * 12 + now.getMonth();
    let ahead = 0;
    for (const item of (allocation?.allocations || [])) {
        const key = typeof monthLabelToKey === 'function' ? monthLabelToKey(item.month) : '';
        if (!key) continue;
        const [year, month] = key.split('-').map(Number);
        ahead = Math.max(ahead, year * 12 + (month - 1) - nowIndex);
    }
    return ahead;
}

function resetIncomeFormFields() {
    /** @type {HTMLFormElement} */ (document.getElementById('incomeForm'))?.reset();
    clearFormFieldErrors('incomeForm');
    const residentSelect = /** @type {HTMLSelectElement} */ (document.getElementById('incomeResident'));
    if (residentSelect) residentSelect.value = '';
    const purposeSelect = /** @type {HTMLSelectElement} */ (document.getElementById('incomePurpose'));
    if (purposeSelect) purposeSelect.value = 'subscription';
    const settlementSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeSettlementSelect'));
    if (settlementSelect) {
        settlementSelect.innerHTML = '<option value="">اختر تسوية مفتوحة</option>';
        settlementSelect.value = '';
        settlementSelect.disabled = true;
    }
    const monthSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeMonth'));
    if (monthSelect) monthSelect.disabled = false;
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeAmount'));
    if (amountInput) amountInput.max = '';
    const settlementHint = document.getElementById('incomeSettlementHint');
    if (settlementHint) settlementHint.textContent = 'اختر اتفاقًا لتحديد المبلغ المتبقي.';
    incomeSelectedMonths = new Set();
    incomeAmountManual = false;
    refreshIncomeMonthOptions('', getCurrentMonth());
    const currentMonth = getCurrentMonth();
    if (monthSelect?.options && Array.from(monthSelect.options).some(option => option.value === currentMonth)) {
        monthSelect.value = currentMonth;
    }
    const monthPicker = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeMonthPicker'));
    if (monthPicker) monthPicker.value = getLocalMonthKey();
    const monthPickerHint = document.getElementById('incomeMonthPickerHint');
    if (monthPickerHint) {
        monthPickerHint.textContent = '';
        monthPickerHint.className = 'text-xs text-slate-500';
    }
    syncIncomePurposeUi();
    syncIncomePurposeCashAccount('incomePurpose', 'incomeCashAccount', {
        resetUnlocked: true,
        hintId: 'incomePurposeCashHint'
    });
    applyDefaultIncomePaymentMethod();
    toggleIncomeOtherMonth(false);
    renderIncomeMonthsGrid(null);
    clearIncomeExtraLines();
    renderIncomeResidentSummary();
    for (const id of ['incomeOutstandingHint', 'incomeSelectionHint', 'incomeMonthsSummary']) {
        const hint = document.getElementById(id);
        if (hint) hint.textContent = '';
    }
    /** @type {HTMLElement} */ (document.getElementById('incomeAllocationPreview'))?.classList.add('hidden');
}


let incomeWizardStep = 1;
const INCOME_WIZARD_LABELS = ['الشقة والغرض', 'المبلغ والتوزيع', 'الدفع والمراجعة'];

function validateIncomeWizardStep(step) {
    const value = id => String((/** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null} */ (document.getElementById(id)))?.value || '').trim();
    if (step === 1 && !value('incomeResident')) {
        showIncomeFieldError('incomeResident', 'اختر الشقة أولًا.', 1); return false;
    }
    if (step === 2) {
        const amount = Number(value('incomeAmount'));
        const purpose = value('incomePurpose') || 'subscription';
        if (purpose === 'subscription' && !getSelectedIncomeMonths().length) {
            showIncomeFieldError('incomeMonthsGrid', 'اختر شهرًا واحدًا على الأقل.', 2); return false;
        }
        if (purpose !== 'subscription' && !value('incomeMonth')) {
            showIncomeFieldError('incomeMonth', 'اختر شهر تسجيل التحصيل.', 2); return false;
        }
        // A refused amount (past numeric(12,2) or a third decimal) stops here with the inline note,
        // not three steps later as a failed distribution.
        if (typeof exceedsMoneyCeiling === 'function') {
            const panel = document.getElementById('incomeWizardStep2');
            const fields = panel ? Array.from(panel.querySelectorAll('input[data-number-field][step="0.01"]')) : [];
            const refused = fields.find(field => /** @type {HTMLInputElement} */ (field).value !== '' && (exceedsMoneyCeiling(/** @type {HTMLInputElement} */ (field).value) || exceedsTwoDecimals(/** @type {HTMLInputElement} */ (field).value)));
            if (refused) {
                refreshNumberFieldValidity(/** @type {HTMLInputElement} */ (refused));
                /** @type {HTMLInputElement} */ (refused).focus();
                return false;
            }
        }
        if (!Number.isFinite(amount) || amount <= 0) { showIncomeFieldError('incomeAmount', 'أدخل المبلغ المدفوع (أكبر من صفر).', 2); return false; }
        const validation = validateIncomeExtraLines(getIncomeExtraLines());
        if (!validation.valid) { toast(validation.message, 'error'); return false; }
    }
    return true;
}

function setIncomeWizardStep(step, moveFocus = false) {
    incomeWizardStep = Math.max(1, Math.min(3, Number(step) || 1));
    for (let index = 1; index <= 3; index++) {
        const panel = document.getElementById('incomeWizardStep' + index);
        if (panel?.classList && typeof panel.classList.toggle === 'function') panel.classList.toggle('hidden', index !== incomeWizardStep);
    }
    const progress = document.getElementById('incomeWizardProgress');
    const dots = document.getElementById('incomeWizardStepDots');
    const back = document.getElementById('incomeWizardBack');
    const next = document.getElementById('incomeWizardNext');
    const submit = document.getElementById('incomeSubmitButton');
    if (progress) progress.textContent = 'الخطوة ' + toArabicDigits(incomeWizardStep) + ' من ٣ · ' + INCOME_WIZARD_LABELS[incomeWizardStep - 1];
    if (dots) dots.innerHTML = [1, 2, 3]
        .map(index => '<span class="income-step-dot' + (index <= incomeWizardStep ? ' is-on' : '') + '"></span>')
        .join('');
    if (back?.classList && typeof back.classList.toggle === 'function') back.classList.toggle('hidden', incomeWizardStep === 1);
    if (next?.classList && typeof next.classList.toggle === 'function') next.classList.toggle('hidden', incomeWizardStep === 3);
    if (submit?.classList && typeof submit.classList.toggle === 'function') submit.classList.toggle('hidden', incomeWizardStep !== 3);
    if (incomeWizardStep === 3) previewIncomeAllocation();
    // The navigation control that triggered the change may have just been hidden;
    // move focus into the newly visible step so it never falls outside the dialog.
    if (moveFocus) {
        const panel = document.getElementById('incomeWizardStep' + incomeWizardStep);
        const firstControl = /** @type {HTMLElement | null} */ (panel?.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'));
        if (firstControl && firstControl.offsetParent !== null && typeof firstControl.focus === 'function') firstControl.focus();
    }
}

function changeIncomeWizardStep(direction) {
    if (direction > 0 && !validateIncomeWizardStep(incomeWizardStep)) return;
    setIncomeWizardStep(incomeWizardStep + direction, true);
}

function openNewIncomeModal(options = {}) {
    if (!requireManager()) return false;
    if (typeof populateSelects === 'function') populateSelects();
    resetIncomeFormFields();
    setIncomeWizardStep(1);
    if (options.showModal !== false) openModal('incomeModal');
    return true;
}

function openAssistantIncomeDraft(draft, options = {}) {
    if (!requireManager()) return false;
    if (openNewIncomeModal(options) === false) return false;
    if (!draft?.resident?.id) return true;
    const residentSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeResident'));
    if (!residentSelect) return false;
    const residentId = draft.resident?.id || '';
    if (residentId) {
        residentSelect.value = residentId;
        handleIncomeResidentChange();
    }
    const purposeSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomePurpose'));
    const purpose = draft.purpose || 'subscription';
    if (purposeSelect) purposeSelect.value = purpose;
    handleIncomePurposeChange();
    const paymentMethodSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomePaymentMethod'));
    if (paymentMethodSelect && draft.paymentMethod) paymentMethodSelect.value = draft.paymentMethod;
    const cashAccountSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeCashAccount'));
    if (cashAccountSelect && draft.cashAccountCode) cashAccountSelect.value = draft.cashAccountCode;
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeAmount'));
    if (amountInput) amountInput.value = String(draft.amount || '');
    const notesInput = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('incomeNotes'));
    if (notesInput) notesInput.value = draft.notes || 'أُعدّ بناءً على طلب المدير عبر عم عبده — راجع البيانات قبل الحفظ.';
    if (purpose === 'subscription' && residentId) {
        const targetMonth = String(draft.month || '');
        const checkbox = /** @type {HTMLInputElement | undefined} */ (Array.from(document.querySelectorAll('#incomeMonthsGrid input[data-income-month]'))
            .find(input => input.getAttribute('data-income-month') === targetMonth));
        if (checkbox && !checkbox.disabled) {
            incomeSelectedMonths = new Set([targetMonth]);
            checkbox.checked = true;
            handleIncomeMonthToggle(checkbox);
            if (amountInput) amountInput.value = String(draft.amount || '');
        }
    } else {
        const monthSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeMonth'));
        if (monthSelect && draft.month) monthSelect.value = draft.month;
    }
    handleIncomeAmountInput();
    setIncomeWizardStep(!residentId || purpose === 'settlement' ? 1 : Number(draft.amount) > 0 ? 3 : 2);
    return true;
}

function previewIncomeAllocation() {
    const purpose = syncIncomePurposeCashAccount('incomePurpose', 'incomeCashAccount', {
        hintId: 'incomePurposeCashHint'
    });
    const isSubscription = purpose === 'subscription';
    const isSettlement = purpose === 'settlement';
    const settlement = isSettlement ? getIncomeSettlementFromForm() : null;
    syncIncomePurposeUi();
    const monthLabel = document.getElementById('incomeMonthLabel');
    const monthSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('incomeMonth'));
    if (monthLabel) monthLabel.textContent = isSubscription ? 'شهر بداية التوزيع' : isSettlement ? 'شهر التسوية' : 'شهر تسجيل التحصيل';
    if (monthSelect && typeof monthSelect.setAttribute === 'function') {
        monthSelect.setAttribute('aria-label', isSubscription ? 'شهر بداية التوزيع' : isSettlement ? 'شهر التسوية' : 'شهر تسجيل التحصيل');
    }
    const preview = /** @type {any} */ (document.getElementById('incomeAllocationPreview'));
    const summary = /** @type {any} */ (document.getElementById('incomeAllocationSummary'));
    const rows = /** @type {any} */ (document.getElementById('incomeAllocationRows'));
    const submit = /** @type {any} */ (document.getElementById('incomeSubmitButton'));
    if (!preview || !summary || !rows) return;

    const residentId = /** @type {any} */ (document.getElementById('incomeResident'))?.value || '';
    const amount = (typeof acceptedMoneyFieldAmount === 'function' ? acceptedMoneyFieldAmount('incomeAmount') : Number(/** @type {any} */ (document.getElementById('incomeAmount'))?.value));
    const selectedMonths = isSubscription ? getSelectedIncomeMonths() : [];
    const registrationMonth = /** @type {any} */ (monthSelect)?.value || '';
    const month = isSubscription ? (selectedMonths[0] || registrationMonth || getCurrentMonth()) : registrationMonth;
    const notes = String(/** @type {any} */ (document.getElementById('incomeNotes'))?.value || '').trim();
    const resident = state.residents.find(item => item.id === residentId) || null;
    const currentKey = typeof monthLabelToKey === 'function' ? monthLabelToKey(getCurrentMonth()) : null;
    const monthKeyOf = label => (typeof monthLabelToKey === 'function' ? monthLabelToKey(label) : null);
    const selectedTotalCents = resident
        ? selectedMonths.reduce((sum, item) => sum + Math.round(getMonthOutstanding(resident, item) * 100), 0)
        : 0;
    const selectedMonthLate = selectedMonths.some(label => {
        const key = monthKeyOf(label);
        return Boolean(key && currentKey && key < currentKey);
    });
    const outstandingHint = document.getElementById('incomeOutstandingHint');
    const selectionHint = document.getElementById('incomeSelectionHint');
    const monthsSummary = document.getElementById('incomeMonthsSummary');
    if (monthsSummary) {
        monthsSummary.textContent = selectedMonths.length
            ? `${arMonthsLabel(selectedMonths.length)} · مستحق ${fmtMoneyExact(selectedTotalCents / 100)} ج.م`
            : '';
    }
    if (selectionHint) {
        if (!resident || !isSubscription) {
            selectionHint.textContent = '';
        } else if (!selectedMonths.length) {
            selectionHint.textContent = 'اختر شهرًا واحدًا على الأقل من قائمة شهور السداد.';
        } else {
            selectionHint.textContent = `المحدد: ${arMonthsLabel(selectedMonths.length)} · المستحق ${fmtMoneyExact(selectedTotalCents / 100)} ج.م · المدفوع الآن ${Number.isFinite(amount) ? fmtNum(amount) : 0} ج.م`;
        }
    }
    if (outstandingHint) {
        if (!resident || !isSubscription) {
            outstandingHint.textContent = '';
        } else {
            const debt = typeof calculateCumulativeDebt === 'function' ? calculateCumulativeDebt(resident.id) : { count: 0, totalDebt: 0 };
            const parts = [];
            if (selectedMonths.length) {
                parts.push(`${selectedMonthLate ? 'ضمن المحدد شهور متأخرة — ' : ''}مستحق الشهور المحددة: ${fmtMoneyExact(selectedTotalCents / 100)} ج.م`);
            }
            if (debt.count > 0) parts.push(`متأخرات حالية: ${fmtMoney(debt.totalDebt)} (${arMonthsLabel(debt.count)})`);
            outstandingHint.textContent = parts.join(' · ');
        }
    }
    const wizardSummary = document.getElementById('incomeWizardSummary');
    if (wizardSummary) {
        const residentName = resident ? (resident.name || (typeof formatApartmentLabelArabic === 'function' ? formatApartmentLabelArabic(resident.apartmentNumber) : formatApartmentLabel(resident.apartmentNumber))) : 'لم يتم اختيار المالك';
        const method = (/** @type {HTMLSelectElement | null} */ (document.getElementById('incomePaymentMethod')))?.selectedOptions?.[0]?.textContent || 'لم تحدد طريقة الدفع';
        const cashbox = crudCashAccountLabel((/** @type {HTMLSelectElement | null} */ (document.getElementById('incomeCashAccount')))?.value || 'main');
        const base = Number.isFinite(amount) && amount > 0 ? amount : 0;
        const extrasTotal = getIncomeExtraLines().reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
        wizardSummary.textContent = residentName + ' · ' + crudIncomePurposeLabel(purpose) + ' · ' + fmtNum(base + extrasTotal) + ' ج.م · ' + method + ' · ' + cashbox;
    }
    const extraLines = getIncomeExtraLines();
    const extraValidation = validateIncomeExtraLines(extraLines);
    const hasExtras = extraLines.length > 0;
    const mixedTotal = document.getElementById('incomeMixedTotal');
    const ready = Boolean(residentId && Number.isFinite(amount) && amount > 0
        && (isSubscription ? selectedMonths.length : month));
    const baseCents = Number.isFinite(amount) ? Math.round(amount * 100) : 0;
    const collectedCents = ready && extraValidation.valid ? baseCents + extraValidation.totalCents : 0;
    const setSubmitLabel = label => {
        if (submit && !incomeSaving) submit.textContent = label;
    };
    if (mixedTotal) {
        if (ready && hasExtras) {
            mixedTotal.textContent = extraValidation.valid
                ? `إجمالي الدفعة: ${fmtMoneyExact(collectedCents / 100)} ج.م`
                : extraValidation.message;
            mixedTotal.classList.remove('hidden');
        } else {
            mixedTotal.textContent = '';
            mixedTotal.classList.add('hidden');
        }
    }
    renderIncomeResidentSummary();
    if (!ready) {
        preview.classList.add('hidden');
        if (submit) submit.disabled = false;
        setSubmitLabel('حفظ التحصيل وتوزيعه');
        return;
    }
    setSubmitLabel(hasExtras ? 'حفظ الدفعة المختلطة' : 'حفظ التحصيل وتوزيعه');

    const extraRowsHtml = extraLines.map(line => {
        const label = CRUD_EXTRA_INCOME_PURPOSES.includes(line.purpose)
            ? crudIncomePurposeLabel(line.purpose)
            : 'غرض غير صالح';
        const validAmount = Number.isFinite(line.amount) && line.amount > 0;
        return `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>${esc(label)} · ${esc(crudCashAccountLabel(line.cashAccountCode))}</span><strong class="${validAmount ? 'text-emerald-400' : 'text-rose-400'}">${dsAmountHtml(line.amount, { exact: false })}</strong></div>`;
    }).join('');
    const totalRowsHtml = hasExtras && extraValidation.valid
        ? `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/60 pt-1.5"><span>إجمالي الدفعة</span><strong>${dsAmountHtml(collectedCents / 100, { exact: true })}</strong></div>`
        : '';

    const cashAccountCode = /** @type {any} */ (document.getElementById('incomeCashAccount'))?.value || 'main';
    const accountBalance = typeof getCashAccountBalance === 'function' ? getCashAccountBalance(cashAccountCode) : 0;
    const balanceAfter = accountBalance + (Number.isFinite(amount) ? amount : 0);
    const cashRowsHtml = `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>رصيد ${esc(crudCashAccountLabel(cashAccountCode))} قبل التحصيل</span><strong>${dsAmountHtml(accountBalance, { exact: false })}</strong></div>`
        + `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>${hasExtras ? 'الرصيد بعد إضافة البند الأساسي' : 'الرصيد بعد التحصيل'}</span><strong class="text-emerald-400">${dsAmountHtml(balanceAfter, { exact: false })}</strong></div>`;
    const notesRowHtml = `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>ملاحظات الدفع</span><strong class="text-left">${esc(notes || '—')}</strong></div>`;

    if (isSettlement) {
        preview.classList.remove('hidden');
        const remaining = settlement ? getSettlementRemainingAmount(settlement) : 0;
        const paid = settlement ? getSettlementPaidAmount(settlement.id) : 0;
        const validAmount = Boolean(settlement && Number.isFinite(amount) && amount > 0
            && Math.round(amount * 100) <= Math.round(remaining * 100) && !hasExtras);
        summary.textContent = !settlement
            ? 'اختر اتفاق تسوية مفتوحًا.'
            : hasExtras
                ? 'لا يمكن دمج بنود إضافية مع سداد التسوية.'
                : !validAmount
                    ? 'المبلغ أكبر من المتبقي في اتفاق التسوية (' + fmtNum(remaining) + ' ج.م).'
                    : 'سيتم تسجيل دفعة نقدية على اتفاق التسوية لشهر ' + month + '.';
        rows.innerHTML = settlement
            ? `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>اتفاق التسوية</span><strong>${esc(month)} · ${esc(settlement.reason || '')}</strong></div>`
                + `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>المبلغ المتفق عليه</span><strong>${dsAmountHtml(settlement.amount, { exact: false })}</strong></div>`
                + `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>المدفوع سابقًا</span><strong>${dsAmountHtml(paid, { exact: false })}</strong></div>`
                + `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>المتبقي بعد الدفعة</span><strong class="text-emerald-400">${dsAmountHtml(Math.max(0, remaining - (Number.isFinite(amount) ? amount : 0)), { exact: false })}</strong></div>`
                + `<div class="flex justify-between items-center gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>الصندوق المستلم</span><strong class="cash-account-tag">${esc(crudCashAccountLabel(cashAccountCode))}</strong></div>`
                + cashRowsHtml + notesRowHtml
            : '';
        if (submit) submit.disabled = !validAmount;
        setSubmitLabel('تسجيل دفعة التسوية');
        return;
    }

    if (!isSubscription) {
        preview.classList.remove('hidden');
        summary.textContent = hasExtras
            ? `بند أساسي «${crudIncomePurposeLabel(purpose)}» بمبلغ ${fmtMoneyExact(amount)} ج.م في ${crudCashAccountLabel(cashAccountCode)}، مع ${arItemsExtraLabel(extraLines.length)}. إجمالي الدفعة ${fmtMoneyExact(collectedCents / 100)} ج.م.`
            : `سيُسجل تحصيل «${crudIncomePurposeLabel(purpose)}» بمبلغ ${fmtMoney(amount)} في ${crudCashAccountLabel(cashAccountCode)} دون توزيعه على أشهر الاشتراك.`;
        rows.innerHTML = `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>الغرض</span><strong>${esc(crudIncomePurposeLabel(purpose))}</strong></div>`
            + `<div class="flex justify-between items-center gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>الصندوق المستلم</span><strong class="cash-account-tag">${esc(crudCashAccountLabel(cashAccountCode))}</strong></div>`
            + extraRowsHtml + cashRowsHtml + notesRowHtml + totalRowsHtml;
        if (submit) submit.disabled = hasExtras && !extraValidation.valid;
        return;
    }

    const allocation = typeof calculateIncomeAllocationPreview === 'function'
        ? calculateIncomeAllocationPreview(residentId, amount, month, 120, '', selectedMonths)
        : null;
    preview.classList.remove('hidden');
    if (!allocation) {
        summary.textContent = 'تعذر حساب توزيع المبلغ. أعد تحميل الصفحة وحاول مرة أخرى.';
        rows.innerHTML = '';
        if (submit) submit.disabled = true;
        return;
    }
    const debtBefore = resident && typeof calculateCumulativeDebt === 'function'
        ? calculateCumulativeDebt(resident.id).totalDebt
        : 0;
    const overduePaid = /** @type {Array<{ month: string, amount: number, amountCents: number }>} */ (allocation.allocations).reduce((sum, item) => {
        const key = monthKeyOf(item.month);
        const overdue = (typeof isSubscriptionMonthOverdue === 'function' && isSubscriptionMonthOverdue(item.month))
            || Boolean(key && currentKey && key < currentKey);
        return sum + (overdue ? item.amount : 0);
    }, 0);
    const prepaidCents = /** @type {Array<{ month: string, amount: number, amountCents: number }>} */ (allocation.allocations).reduce((sum, item) => {
        const key = monthKeyOf(item.month);
        return sum + (key && currentKey && key > currentKey ? item.amountCents : 0);
    }, 0);
    const debtAfter = Math.max(0, debtBefore - overduePaid);
    const debtRowsHtml = `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>${selectedMonthLate || overduePaid > 0 ? 'المتأخرات بعد الدفعة' : 'المتأخرات الحالية'}</span><strong class="${debtAfter > 0 ? 'text-amber-300' : 'text-emerald-400'}">${fmtMoney(Math.max(0, debtAfter))}</strong></div>`;
    if (allocation.invalidStart) {
        summary.textContent = 'لا يمكن اختيار شهر قبل بداية محاسبة الشقة.';
        rows.innerHTML = '';
        if (submit) submit.disabled = true;
        return;
    }
    if (allocation.invalid || !allocation.allocations.length) {
        summary.textContent = selectedMonths.length
            ? 'الشهور المختارة مسددة بالكامل. اختر شهورًا أخرى من القائمة.'
            : 'اختر شهرًا واحدًا على الأقل من قائمة شهور السداد.';
        rows.innerHTML = '';
        if (submit) submit.disabled = true;
        return;
    }

    const prepaidRowsHtml = prepaidCents > 0
        ? `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>منها دفعة مقدمة</span><strong class="text-sky-300">${dsAmountHtml(prepaidCents / 100, { exact: true })}</strong></div>`
        : '';
    summary.textContent = allocation.remainingCents > 0
        ? `تم توزيع ${fmtNum(allocation.totalAllocated)} من ${fmtMoney(amount)}. المتبقي ${fmtMoney(allocation.remainingAmount)} أكبر من المستحق في الشهور المختارة والشهور الـ١٢ التالية؛ قلّل المبلغ أو أضف شهورًا.`
        : `سيتم توزيع ${fmtMoney(allocation.totalAllocated)} على ${arMonthsLabel(allocation.allocations.length)}${prepaidCents > 0 ? '، منها دفعة مقدمة' : ''}.`
            + (selectedMonthLate ? ' الدفعة تشمل شهورًا متأخرة.' : '')
            + (hasExtras ? ` إجمالي الدفعة ${fmtMoneyExact(collectedCents / 100)} ج.م.` : '');
    rows.innerHTML = allocation.allocations.map(item => {
        const key = monthKeyOf(item.month);
        const late = Boolean(key && currentKey && key < currentKey);
        const future = Boolean(key && currentKey && key > currentKey);
        const badge = late
            ? ' <span class="text-amber-300">· متأخر</span>'
            : future
                ? ' <span class="text-sky-300">· دفعة مقدمة</span>'
                : '';
        return `<div class="flex justify-between gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>${esc(displayMonth(item.month))}${badge}</span><strong class="text-emerald-400">${dsAmountHtml(item.amount, { exact: false })}</strong></div>`;
    }).join('') + extraRowsHtml
        + `<div class="flex justify-between items-center gap-3 text-xs border-t border-slate-700/40 pt-1.5"><span>الصندوق المستلم</span><strong class="cash-account-tag">${esc(crudCashAccountLabel(cashAccountCode))}</strong></div>`
        + cashRowsHtml + debtRowsHtml + prepaidRowsHtml + notesRowHtml + totalRowsHtml;
    if (submit) submit.disabled = allocation.remainingCents > 0 || (hasExtras && !extraValidation.valid);
}

async function handleIncomeSubmit(e) {
    if (!requireManager() || incomeSaving) return;
    e.preventDefault();
    if (!crudAssistantOperationReady('income')) return;
    if (!validateIncomeWizardStep(1) || !validateIncomeWizardStep(2)) return;
    const purpose = syncIncomePurposeCashAccount('incomePurpose', 'incomeCashAccount', {
        hintId: 'incomePurposeCashHint'
    });
    const isSubscription = purpose === 'subscription';
    const selectedMonths = isSubscription ? getSelectedIncomeMonths() : [];
    const registrationMonth = /** @type {any} */ (document.getElementById('incomeMonth'))?.value || '';
    const paymentMethod = /** @type {any} */ (document.getElementById('incomePaymentMethod')).value;
    return submitIncomePayment({
        residentId: /** @type {any} */ (document.getElementById('incomeResident')).value,
        amount: Number(/** @type {any} */ (document.getElementById('incomeAmount')).value),
        notes: /** @type {any} */ (document.getElementById('incomeNotes')).value,
        paymentMethod,
        purpose,
        settlementAdjustment: purpose === 'settlement' ? getIncomeSettlementFromForm() : null,
        selectedMonths,
        month: isSubscription ? (selectedMonths[0] || registrationMonth || getCurrentMonth()) : registrationMonth,
        cashAccountCode: /** @type {any} */ (document.getElementById('incomeCashAccount'))?.value || 'main',
        extraLines: getIncomeExtraLines()
    }, { assistantFromChat: e?.assistantFromChat === true });
}

/**
 * نواة تسجيل التحصيل: بتاخد القيم جاهزة، ومابتقراش من الفورم.
 * مسارين بيندهوا عليها: `handleIncomeSubmit` (المدير بيسجل من الشاشة) وقبول بلاغ
 * المالك (القيم جاية من البلاغ). الفحوصات والحفظ والخزنة كلها هنا — مفيش كود موازي.
 */
async function submitIncomePayment(input, options = {}) {
    const residentId = input.residentId;
    const amount = Number(input.amount);
    const notes = String(input.notes || '').trim();
    const paymentMethod = input.paymentMethod;
    const purpose = input.purpose;
    const settlementAdjustment = input.settlementAdjustment || null;
    const settlementAdjustmentId = settlementAdjustment?.id || null;
    const selectedMonths = Array.isArray(input.selectedMonths) ? input.selectedMonths : [];
    const isSubscription = purpose === 'subscription';
    let month = input.month || '';
    if (settlementAdjustment) month = monthKeyToLabel(String(settlementAdjustment.effectiveMonth || '').slice(0, 7));
    const cashAccountCode = input.cashAccountCode || 'main';
    const extraLines = Array.isArray(input.extraLines) ? input.extraLines : [];
    const assistantFromChat = options.assistantFromChat === true;
    // قبول بلاغ المالك بيسجل الدفعة من غير ما يفتح إيصال في وش المدير.
    const openReceipt = options.openReceipt !== false;
    const paymentMethodEnabled = typeof isIncomePaymentMethodEnabled === 'function'
        ? isIncomePaymentMethodEnabled(paymentMethod)
        : Object.prototype.hasOwnProperty.call(INCOME_PAYMENT_METHOD_LABELS, paymentMethod);
    const missing = !residentId ? ['incomeResident', 'اختر الشقة.', 1]
        : !CRUD_INCOME_PURPOSES.includes(purpose) ? ['incomePurpose', 'اختر غرض التحصيل.', 1]
        : (purpose === 'settlement' && (!settlementAdjustment || settlementAdjustment.residentId !== residentId)) ? ['incomeSettlementSelect', 'اختر اتفاق التسوية.', 1]
        : (isSubscription && !selectedMonths.length) ? ['incomeMonthsGrid', 'اختر شهرًا واحدًا على الأقل من شهور السداد.', 2]
        : (!isSubscription && !month) ? ['incomeMonth', 'اختر شهر تسجيل التحصيل.', 2]
        : (!Number.isFinite(amount) || amount <= 0) ? ['incomeAmount', 'أدخل المبلغ المدفوع (أكبر من صفر).', 2]
        : (!Object.prototype.hasOwnProperty.call(INCOME_PAYMENT_METHOD_LABELS, paymentMethod) || !paymentMethodEnabled) ? ['incomePaymentMethod', 'اختر طريقة الدفع.', 3]
        : !['main', 'development', 'emergency'].includes(cashAccountCode) ? ['incomeCashAccount', 'اختر الصندوق المستلم.', 3]
        : null;
    if (missing) {
        showIncomeFieldError(missing[0], missing[1], missing[2]);
        return;
    }
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) {
        toast('الشقة المحددة غير موجودة؛ حدّث القائمة ثم حاول مجدداً', 'error');
        return;
    }
    if ((purpose === 'development' && cashAccountCode !== 'development')
        || (purpose === 'emergency' && cashAccountCode !== 'emergency')) {
        toast('الغرض المحدد يتطلب صندوقه الخاص. اختر الصندوق المطابق ثم أعد المحاولة.', 'error');
        return;
    }
    if (purpose === 'settlement') {
        const remainingCents = Math.round(getSettlementRemainingAmount(settlementAdjustment) * 100);
        if (!settlementAdjustment || Math.round(Number(amount) * 100) > remainingCents) {
            toast('المبلغ أكبر من المتبقي في اتفاق التسوية أو أن الاتفاق لم يعد مفتوحًا.', 'error');
            return;
        }
    }

    const allocation = isSubscription
        ? calculateIncomeAllocationPreview(residentId, amount, month, 120, '', selectedMonths)
        : null;
    if (isSubscription && (!allocation || allocation.invalidStart)) {
        previewIncomeAllocation();
        toast('لا يمكن اختيار شهر قبل بداية محاسبة الشقة.', 'error');
        return;
    }
    if (isSubscription && (!allocation || allocation.invalid || !allocation.allocations.length || allocation.remainingCents > 0)) {
        previewIncomeAllocation();
        toast('تعذر توزيع كامل المبلغ على الشهور المختارة. راجع المعاينة أو عدّل المبلغ والشهور.', 'error');
        return;
    }
    // نفس الدفعة مرتين: نفس الشقة والشهر والمبلغ في آخر ١٠ دقايق — تحذير، مش منع.
    const duplicatePayment = typeof getIncomePaymentWarning === 'function'
        ? getIncomePaymentWarning(residentId, month, amount).duplicate
        : null;
    if (duplicatePayment) {
        const minutesAgo = Math.max(1, Math.round((Date.now() - Date.parse(duplicatePayment.date)) / 60000));
        const duplicateText = typeof buildIncomeDuplicateWarningText === 'function'
            ? buildIncomeDuplicateWarningText(amount, month, minutesAgo)
            : `فيه دفعة ${fmtNum(amount)} على ${displayMonth(month)} مسجلة قبل ${arMinutesLabel(minutesAgo)} — متأكد إنها مش تكرار؟`;
        if (!confirm(duplicateText)) {
            showIncomeFieldError('incomeAmount', 'راجع المبلغ المدفوع.', 2);
            return;
        }
    }
    if (isSubscription && getIncomeFutureMonthsAhead(allocation) > 12) {
        const ahead = getIncomeFutureMonthsAhead(allocation);
        if (!confirm(`المبلغ ${fmtMoney(amount)} يغطي حتى ${allocation.allocations[allocation.allocations.length - 1].month} (بعد ${arMonthsLabel(ahead)} من الآن، أكثر من ١٢ شهرًا مقدمًا).\nهل أنت متأكد أنه ليس خطأ في المبلغ؟`)) {
            showIncomeFieldError('incomeAmount', 'راجع المبلغ المدفوع.', 2);
            return;
        }
    }
    if (purpose === 'settlement' && extraLines.length) {
        toast('سداد التسوية يُسجل كبند مستقل؛ احذف البنود الإضافية ثم أعد المحاولة.', 'error');
        return;
    }
    const extraValidation = validateIncomeExtraLines(extraLines);
    if (!extraValidation.valid) {
        toast(extraValidation.message, 'error');
        return;
    }
    const needsPurposeDetail = purpose === 'other' || extraLines.some(line => line.purpose === 'other');
    if (needsPurposeDetail && !notes) {
        toast('غرض «أخرى» يتطلب كتابة الغرض بالتفصيل في الملاحظات.', 'error');
        return;
    }
    const hasExtras = extraLines.length > 0;
    const allocatedCount = allocation ? allocation.allocations.length : 1;

    const assistantRequestId = crudBeginAssistantOperationCommit('income');
    if (assistantRequestId === false) return;
    incomeSaving = true;
    const submit = /** @type {any} */ (document.getElementById('incomeSubmitButton'));
    if (submit) {
        submit.disabled = true;
        submit.textContent = 'جارٍ الحفظ...';
    }
    const previousState = cloneStateSnapshot();
    const paidAt = new Date().toISOString();
    const paymentReference = generateId().replace(/-/g, '').slice(0, 12).toUpperCase();
    const rows = buildIncomePaymentRows({
        residentId,
        amount,
        month,
        notes,
        paymentMethod,
        purpose,
        cashAccountCode,
        settlementAdjustmentId,
        isSubscription,
        allocation,
        extraLines,
        paidAt,
        paymentReference
    });
    rows.forEach(row => state.income.push(row));

    const collectedTotal = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
    if (hasExtras) {
        const breakdown = rows.map(row =>
            `${crudIncomePurposeLabel(row.purposeCode)} ${fmtNumRaw(row.amount)} ج.م (${crudCashAccountLabel(row.cashAccountCode)})`
        ).join(' + ');
        logAction(
            'تحصيل مختلط',
            `${resident.name} - ${fmtNumRaw(collectedTotal)} ج.م - ${getIncomePaymentMethodLabel(paymentMethod)} - ${arItemsLabel(rows.length, { raw: true })} - ${breakdown} - ${paymentReference}`
        );
    } else if (isSubscription && allocation) {
        logAction(
            'تحصيل موزع',
            `${resident.name} - ${fmtNumRaw(amount)} ج.م - ${getIncomePaymentMethodLabel(paymentMethod)} - ${crudCashAccountLabel(cashAccountCode)} - ${arMonthsLabel(allocation.allocations.length, { raw: true })} - ${paymentReference}`
        );
    } else {
        logAction(
            'تحصيل ' + crudIncomePurposeLabel(purpose),
            `${resident.name} - ${fmtNumRaw(amount)} ج.م - ${getIncomePaymentMethodLabel(paymentMethod)} - ${crudCashAccountLabel(cashAccountCode)} - ${month}`
        );
    }

    try {
        if (!await saveWithRollback(previousState, assistantRequestId)) {
            if (assistantRequestId) markAssistantOperationSaveUncertain(assistantRequestId);
            return;
        }
        if (assistantRequestId) completeAssistantOperation(assistantRequestId);
        rememberIncomePaymentMethod(paymentMethod);
        closeModal('incomeModal');
        resetIncomeFormFields();
        renderAll();
        toast(
            hasExtras
                ? `تم تسجيل دفعة مختلطة من ${arItemsLabel(rows.length)}`
                : allocatedCount > 1
                    ? `تم توزيع التحصيل على ${arMonthsLabel(allocatedCount)}`
                    : 'تم تسجيل التحصيل',
            'success'
        );
        if (openReceipt && !assistantFromChat && typeof openIncomeReceiptModal === 'function' && rows.length) openIncomeReceiptModal(rows[0].id);
    } finally {
        incomeSaving = false;
        if (submit) {
            submit.disabled = false;
            submit.textContent = crudAssistantOperationSubmitLabel('income', hasExtras ? 'حفظ الدفعة المختلطة' : purpose === 'settlement' ? 'تسجيل دفعة التسوية' : 'حفظ التحصيل وتوزيعه');
        }
    }
    // صفوف الدفعة اللي اتسجلت فعلاً — قبول بلاغ المالك بيربطها بالبلاغ.
    return rows;
}


function openIncomeEditModal(id) {
    if (!requireManager()) return;
    const payment = state.income.find(item => item.id === id);
    if (!payment) {
        toast('تعذر العثور على التحصيل. حدّث السجل ثم حاول مرة أخرى.', 'error');
        return;
    }
    const resident = state.residents.find(item => item.id === payment.residentId);
    if (!resident) {
        toast('الشقة المرتبطة بالتحصيل غير موجودة.', 'error');
        return;
    }
    editingIncomeId = payment.id;
    /** @type {any} */ (document.getElementById('incomeEditResidentSummary')).textContent =
        (typeof formatApartmentLabelArabic === 'function' ? formatApartmentLabelArabic(resident.apartmentNumber) : formatApartmentLabel(resident.apartmentNumber)) + ' · ' + resident.name;
    const monthSelect = /** @type {any} */ (document.getElementById('incomeEditMonth'));
    monthSelect.innerHTML = crudIncomeMonthLabels(resident, [payment.month])
        .map(month => '<option value="' + crudHtmlEscape(month) + '">' + crudHtmlEscape(crudIncomeMonthOptionLabel(resident, month)) + '</option>').join('');
    monthSelect.value = payment.month;
    monthSelect.disabled = Boolean(payment.settlementAdjustmentId);
    /** @type {any} */ (document.getElementById('incomeEditAmount')).value = payment.amount;
    const paymentMethodSelect = /** @type {any} */ (document.getElementById('incomeEditPaymentMethod'));
    if (typeof populatePaymentMethodOptions === 'function') {
        populatePaymentMethodOptions(paymentMethodSelect, payment.paymentMethod || '', true);
    }
    if (paymentMethodSelect) paymentMethodSelect.value = payment.paymentMethod || '';
    const cashAccountSelect = /** @type {HTMLSelectElement} */ (document.getElementById('incomeEditCashAccount'));
    if (cashAccountSelect) cashAccountSelect.value = payment.cashAccountCode || 'main';
    const purposeSelect = /** @type {HTMLSelectElement} */ (document.getElementById('incomeEditPurpose'));
    if (purposeSelect && typeof populateIncomePurposeOptions === 'function') {
        populateIncomePurposeOptions(purposeSelect, payment.purposeCode);
    }
    syncIncomePurposeCashAccount('incomeEditPurpose', 'incomeEditCashAccount', {
        forEdit: true,
        hintId: 'incomeEditPurposeHint'
    });
    const distributionNote = String(payment.notes || '').match(/^(دفعة موزعة\s+[A-Z0-9]+\s+\(\d+\/\d+\))(?:\s+·\s+([\s\S]*))?$/i);
    const mixedBatch = isMixedIncomeBatch(payment);
    if (purposeSelect) {
        purposeSelect.disabled = Boolean(distributionNote || payment.settlementAdjustmentId);
        if (payment.settlementAdjustmentId) {
            const hint = document.getElementById('incomeEditPurposeHint');
            if (hint) hint.textContent = 'دفعة مرتبطة باتفاق تسوية؛ لا يمكن تغيير غرضها أو شهرها أو رابط التسوية.';
        } else if (distributionNote) {
            purposeSelect.value = crudIncomePurposeFormCode(payment.purposeCode);
            const hint = document.getElementById('incomeEditPurposeHint');
            if (hint) hint.textContent = mixedBatch
                ? 'هذه دفعة مختلطة؛ لا يمكن تغيير غرض البند أو صندوقه من هنا.'
                : 'هذه دفعة موزعة على أشهر الاشتراك؛ لا يمكن تغيير غرضها من هنا.';
        }
    }
    if (mixedBatch && cashAccountSelect) {
        cashAccountSelect.disabled = true;
        if (typeof cashAccountSelect.setAttribute === 'function') {
            cashAccountSelect.setAttribute('aria-disabled', 'true');
        }
    }
    /** @type {any} */ (document.getElementById('incomeEditNotes')).value = distributionNote ? (distributionNote[2] || '') : (payment.notes || '');
    openModal('incomeEditModal');
}

async function handleIncomeEditSubmit(event) {
    if (!requireManager() || incomeSaving) return;
    event.preventDefault();
    if (!crudAssistantOperationReady('income')) return;
    const payment = state.income.find(item => item.id === editingIncomeId);
    if (!payment) {
        toast('تعذر العثور على التحصيل. أعد فتح سجل التحصيلات.', 'error');
        return;
    }
    const resident = state.residents.find(item => item.id === payment.residentId);
    if (!resident) {
        toast('الشقة المرتبطة بالتحصيل غير موجودة.', 'error');
        return;
    }
    const amount = Number(/** @type {any} */ (document.getElementById('incomeEditAmount')).value);
    const amountCents = Number.isFinite(amount) ? Math.round(amount * 100) : 0;
    const month = /** @type {any} */ (document.getElementById('incomeEditMonth')).value;
    const monthKey = monthLabelToKey(month);
    const notes = /** @type {any} */ (document.getElementById('incomeEditNotes')).value.trim();
    const paymentMethod = /** @type {any} */ (document.getElementById('incomeEditPaymentMethod')).value;
    const purpose = syncIncomePurposeCashAccount('incomeEditPurpose', 'incomeEditCashAccount', {
        forEdit: true,
        hintId: 'incomeEditPurposeHint'
    });
    const cashAccountSelect = /** @type {HTMLSelectElement} */ (document.getElementById('incomeEditCashAccount'));
    const cashAccountCode = cashAccountSelect?.value || 'main';
    const distributionMatch = String(payment.notes || '').match(/^(دفعة موزعة\s+([A-Z0-9]+)\s+\(\d+\/\d+\))(?:\s+·\s+[\s\S]*)?$/i);
    const mixedBatch = isMixedIncomeBatch(payment);
    if (mixedBatch && cashAccountSelect) {
        cashAccountSelect.disabled = true;
        if (typeof cashAccountSelect.setAttribute === 'function') {
            cashAccountSelect.setAttribute('aria-disabled', 'true');
        }
    }
    const paymentMethodEnabled = typeof isIncomePaymentMethodEnabled === 'function'
        ? isIncomePaymentMethodEnabled(paymentMethod)
        : Object.prototype.hasOwnProperty.call(INCOME_PAYMENT_METHOD_LABELS, paymentMethod);
    if (!monthKey || amountCents <= 0
        || !Object.prototype.hasOwnProperty.call(INCOME_PAYMENT_METHOD_LABELS, paymentMethod)
        || !CRUD_INCOME_PURPOSES.includes(purpose)
        || !['main', 'development', 'emergency'].includes(cashAccountCode)
        || (!paymentMethodEnabled && paymentMethod !== (payment.paymentMethod || ''))) {
        toast('اختر شهرًا صحيحًا وغرض التحصيل وطريقة الدفع والصندوق وأدخل مبلغًا أكبر من صفر.', 'error');
        return;
    }
    if ((purpose === 'development' && cashAccountCode !== 'development')
        || (purpose === 'emergency' && cashAccountCode !== 'emergency')) {
        toast('الغرض المحدد يتطلب صندوقه الخاص. اختر الصندوق المطابق ثم أعد المحاولة.', 'error');
        return;
    }
    if (distributionMatch && purpose !== crudIncomePurposeFormCode(payment.purposeCode)) {
        toast(mixedBatch
            ? 'لا يمكن تغيير غرض بند داخل دفعة مختلطة؛ احذف البند وأعد تسجيله إن لزم.'
            : 'لا يمكن تغيير غرض دفعة موزعة على أشهر الاشتراك.', 'error');
        return;
    }
    if (mixedBatch && cashAccountCode !== (payment.cashAccountCode || 'main')) {
        toast('لا يمكن تغيير صندوق بند داخل دفعة مختلطة؛ احذف البند وأعد تسجيله إن لزم.', 'error');
        return;
    }
    const createdMonth = getIncomeBillingStartKey(resident);
    if (createdMonth && monthKey.slice(0, 7) < createdMonth) {
        toast('لا يمكن تسجيل تحصيل قبل بداية محاسبة الشقة.', 'error');
        return;
    }
    if (payment.settlementAdjustmentId) {
        const settlement = (Array.isArray(state.adjustments) ? state.adjustments : [])
            .find(item => item.id === payment.settlementAdjustmentId && item.kind === 'settlement');
        const availableCents = settlement
            ? Math.round(getSettlementRemainingAmount(settlement, payment.id) * 100) : 0;
        if (purpose !== 'settlement' || month !== payment.month || !settlement || amountCents > availableCents) {
            toast('لا يمكن تغيير رابط أو شهر دفعة التسوية، ولا يجوز أن يتجاوز تعديلها المتبقي في الاتفاق.', 'error');
            return;
        }
    } else if (purpose === 'settlement') {
        toast('لا يمكن تحويل تحصيل عادي إلى سداد تسوية من شاشة التعديل. سجّل دفعة جديدة من اتفاق التسوية.', 'error');
        return;
    }
    if (purpose === 'subscription') {
        const dueCents = Math.max(0, Math.round(getSubscriptionAmountForMonth(resident, month) * 100));
        const paidByOthersCents = state.income.reduce((sum, item) => {
            if (item.id === payment.id || item.residentId !== payment.residentId || item.month !== month) return sum;
            if (!crudIsSubscriptionIncome(item)) return sum;
            const value = Number(item.amount);
            return sum + (Number.isFinite(value) && value > 0 ? Math.round(value * 100) : 0);
        }, 0);
        const adjustmentCents = typeof getAdjustmentAmountForMonth === 'function'
            ? Math.max(0, Math.round(getAdjustmentAmountForMonth(resident.id, month) * 100))
            : 0;
        const availableCents = Math.max(0, dueCents - adjustmentCents - paidByOthersCents);
        if (amountCents > availableCents) {
            toast('المبلغ أكبر من المتبقي لهذا الشهر (' + fmtMoneyExact(availableCents / 100) + ' ج.م).', 'error');
            return;
        }
    }
    if (amountCents === Math.round(Number(payment.amount) * 100)
        && month === payment.month && notes === (payment.notes || '')
        && paymentMethod === (payment.paymentMethod || '')
        && cashAccountCode === (payment.cashAccountCode || 'main')
        && purpose === crudIncomePurposeFormCode(payment.purposeCode)) {
        toast('لم يتم تغيير بيانات التحصيل.', 'info');
        return;
    }
    if (purpose === 'other' && !notes) {
        toast('غرض «أخرى» يتطلب كتابة الغرض بالتفصيل في الملاحظات.', 'error');
        return;
    }

    // تأكيد تعديل حركة مالية موجودة: بالأرقام القديمة والجديدة، والافتراضي هو الإلغاء.
    if (typeof appConfirmRecord === 'function') {
        const changes = [];
        const previousAmount = Number(payment.amount) || 0;
        if (amountCents !== Math.round(previousAmount * 100)) {
            changes.push(`المبلغ من ${fmtMoney(previousAmount)} إلى ${fmtMoney(amountCents / 100)}`);
        }
        if (month !== payment.month) {
            changes.push(`الشهر من ${displayMonth(payment.month)} إلى ${displayMonth(month)}`);
        }
        if (cashAccountCode !== (payment.cashAccountCode || 'main')) {
            changes.push(`الصندوق من ${getCashAccountLabel(payment.cashAccountCode || 'main')} إلى ${getCashAccountLabel(cashAccountCode)}`);
        }
        if (changes.length) {
            const confirmed = await appConfirmRecord({
                title: 'تأكيد تعديل التحصيل',
                message: `تعديل تحصيل شقة ${toArabicDigits(resident.apartmentNumber)} (${resident.name}): ${changes.join('، ')}.`,
                acceptLabel: 'احفظ التعديل',
                tone: 'neutral',
                focusCancel: true
            });
            if (confirmed !== true) return;
        }
    }

    const assistantRequestId = crudBeginAssistantOperationCommit('income');
    if (assistantRequestId === false) return;
    incomeSaving = true;
    const submit = /** @type {any} */ (document.getElementById('incomeEditSubmitButton'));
    if (submit) {
        submit.disabled = true;
        submit.textContent = 'جارٍ الحفظ...';
    }
    const previousState = cloneStateSnapshot();
    const previousAmount = Number(payment.amount) || 0;
    const previousMonth = payment.month;
    const relatedPayments = distributionMatch
        ? state.income.filter(item => item.residentId === payment.residentId
            && item.date === payment.date
            && String(item.notes || '').startsWith('دفعة موزعة ' + distributionMatch[2] + ' ('))
        : [payment];
    payment.amount = amountCents / 100;
    payment.month = month;
    relatedPayments.forEach(item => {
        item.paymentMethod = paymentMethod;
        if (!mixedBatch) {
            item.cashAccountCode = cashAccountCode;
            item.purposeCode = purpose;
        }
    });
    payment.notes = distributionMatch
        ? distributionMatch[1] + (notes ? ' · ' + notes : '')
        : notes;
    // لو الشهر ما اتغيرش، «من نوفمبر إلى نوفمبر» تكرار بلا معنى في السجل.
    const monthChange = String(previousMonth || '') === String(month || '') ? '' : previousMonth + ' إلى ' + month + ' - ';
    logAction('تعديل تحصيل', crudAssistantAuditDetails(resident.name + ' - ' + monthChange
        + 'الغرض: ' + crudIncomePurposeLabel(purpose)
        + ' - طريقة الدفع: ' + getIncomePaymentMethodLabel(paymentMethod)
        + ' - الصندوق: ' + crudCashAccountLabel(cashAccountCode)
        + ' - ' + fmtNumRaw(previousAmount) + ' إلى ' + fmtNumRaw(payment.amount)));
    try {
        if (!await saveWithRollback(previousState, assistantRequestId)) {
            if (assistantRequestId) markAssistantOperationSaveUncertain(assistantRequestId);
            return;
        }
        if (assistantRequestId) completeAssistantOperation(assistantRequestId);
        closeModal('incomeEditModal');
        editingIncomeId = null;
        renderAll();
        toast('تم تعديل التحصيل بنجاح.', 'success');
    } finally {
        incomeSaving = false;
        if (submit) {
            submit.disabled = false;
            submit.textContent = 'حفظ التعديل';
        }
    }
}

async function deleteIncome(id, requestId = null) {
    if (!requireManager()) return;
    const payment = (Array.isArray(state.income) ? state.income : []).find(item => item.id === id);
    if (!payment) { toast('تعذر العثور على التحصيل. حدّث السجل ثم أعد المحاولة.', 'error'); return; }
    const assistantRequestId = requestId ? crudBeginAssistantDelete('income_delete', requestId) : null;
    if (requestId && assistantRequestId !== requestId) return;
    const deleteReason = requestId ? '' : await promptRecordDeletionReason('هذا التحصيل');
    if (!requestId && !isValidDeletionReason(deleteReason)) return;
    const previousState = cloneStateSnapshot();
    state.income = state.income.filter(i => i.id !== id);
    const details = `${payment.id} · ${fmtNumRaw(payment.amount)} · ${payment.month || ''}${deleteReason ? ' · السبب: ' + deleteReason : ''}`;
    logAction('حذف تحصيل', assistantRequestId ? crudAssistantAuditDetails(details) : details);
    if (!await saveWithRollback(previousState, assistantRequestId)) {
        if (assistantRequestId) markAssistantOperationSaveUncertain(assistantRequestId);
        return;
    }
    if (assistantRequestId) completeAssistantOperation(assistantRequestId);
    toast('تم حذف التحصيل بنجاح', 'success');
}

/* عنوان مودال المصروف كان بيتكتب بـtextContent فبيمسح أيقونة الإيصال اللي في
   الماركب، ومودال التحصيل جنبه محتفظ بأيقونته. الهيلبر بيحط النص الجديد جنب
   الأيقونة بدل ما يمسحها، و textContent بيفضل «مصروف جديد» / «تعديل المصروف». */
function setExpenseModalTitle(label) {
    const title = /** @type {any} */ (document.getElementById('expenseModalTitle'));
    if (!title) return;
    const icon = typeof title.querySelector === 'function' ? title.querySelector('i') : null;
    if (icon && typeof title.replaceChildren === 'function' && typeof document.createTextNode === 'function') {
        title.replaceChildren(icon, document.createTextNode(label));
        return;
    }
    title.textContent = label;
}
function resetExpenseOverdraft() {
    const overdraftCheckbox = /** @type {any} */ (document.getElementById('expenseOverdraftConfirm'));
    if (overdraftCheckbox) overdraftCheckbox.checked = false;
    /** @type {any} */ (document.getElementById('expenseOverdraftRow'))?.classList.add('hidden');
}

/**
 * مبلغ بالشكل الموحّد (‎.ds-amount‎): الرقم والعملة في عنصر واحد، والعملة في span أصغر.
 * الأرقام نفسها بتيجي من fmtNum/fmtMoneyExact — الدالة دي بتغيّر الشكل بس.
 * ‎--inherit‎ بيخلّي المبلغ يورث لون الصف (أخضر/أحمر) بدل لون النص الأساسي.
 */
function dsAmountHtml(value, opts = {}) {
    const exact = Boolean(opts.exact);
    const cls = ['ds-amount', 'ds-amount--sm', 'ds-amount--inherit'];
    if (opts.cls) cls.push(opts.cls);
    const text = exact ? fmtMoneyExact(value) : fmtNum(value);
    return `<span class="${cls.join(' ')}">${text} <span class="ds-amount__currency">ج.م</span></span>`;
}

function previewExpense() {
    const preview = /** @type {any} */ (document.getElementById('expensePreview'));
    const summary = /** @type {any} */ (document.getElementById('expensePreviewSummary'));
    const details = /** @type {any} */ (document.getElementById('expensePreviewDetails'));
    if (!preview || !summary || !details) return;

    const title = /** @type {any} */ (document.getElementById('expenseTitle'))?.value.trim() || '';
    const amount = (typeof acceptedMoneyFieldAmount === 'function' ? acceptedMoneyFieldAmount('expenseAmount') : Number(/** @type {any} */ (document.getElementById('expenseAmount'))?.value));
    const category = /** @type {any} */ (document.getElementById('expenseCategory'))?.value || '';
    const month = /** @type {any} */ (document.getElementById('expenseMonth'))?.value || '';
    const notes = /** @type {any} */ (document.getElementById('expenseNotes'))?.value.trim() || '';
    const cashAccountCode = /** @type {any} */ (document.getElementById('expenseCashAccount'))?.value || 'main';
    const editingExpense = editingExpenseId ? state.expenses.find(item => item.id === editingExpenseId) : null;
    const accountBalance = getCashAccountBalance(cashAccountCode) +
        (editingExpense && (editingExpense.cashAccountCode || 'main') === cashAccountCode ? (Number(editingExpense.amount) || 0) : 0);
    const monthFundExpenses = state.expenses
        .filter(item => item.month === month && (item.cashAccountCode || 'main') === cashAccountCode && item.id !== editingExpenseId)
        .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const balanceAfter = accountBalance - (Number.isFinite(amount) ? amount : 0);
    const fundInsufficient = cashAccountCode !== 'main' && Number.isFinite(amount) && amount > accountBalance + 0.000001;
    const mainOverdraft = cashAccountCode === 'main' && Number.isFinite(amount) && balanceAfter < -0.000001;
    const overdraftRow = /** @type {any} */ (document.getElementById('expenseOverdraftRow'));
    const overdraftCheckbox = /** @type {any} */ (document.getElementById('expenseOverdraftConfirm'));
    if (!title || !Number.isFinite(amount) || amount <= 0 || !month || !category) {
        preview.classList.add('hidden');
        overdraftRow?.classList.add('hidden');
        return;
    }

    summary.textContent = `معاينة المصروف: ${title} — ${fmtMoney(amount)}`;
    summary.className = `text-xs font-bold ${fundInsufficient || mainOverdraft ? 'text-rose-400' : 'text-rose-300'}`;
    if (overdraftRow) overdraftRow.classList.toggle('hidden', !mainOverdraft);
    if (!mainOverdraft && overdraftCheckbox) overdraftCheckbox.checked = false;
    details.innerHTML = [
        `<div class="flex justify-between gap-3"><span>الفئة</span><strong>${esc(category)}</strong></div>`,
        `<div class="flex justify-between gap-3"><span>الصندوق</span><strong>${esc(crudCashAccountLabel(cashAccountCode))}</strong></div>`,
        `<div class="flex justify-between gap-3"><span>مصروفات الشهر من الصندوق</span><strong>${dsAmountHtml(monthFundExpenses, { exact: false })}</strong></div>`,
        `<div class="flex justify-between gap-3"><span>الرصيد قبل الصرف</span><strong>${dsAmountHtml(accountBalance, { exact: false })}</strong></div>`,
        `<div class="flex justify-between gap-3"><span>الرصيد بعد الصرف</span><strong class="${fundInsufficient || mainOverdraft ? 'text-rose-400' : ''}">${dsAmountHtml(balanceAfter, { exact: false })}</strong></div>`,
        mainOverdraft ? `<div class="text-amber-400">تجاوز رصيد الخزنة الرئيسية — يتطلب تأكيدًا صريحًا يُسجَّل في التدقيق.</div>` : '',
        `<div class="flex justify-between gap-3"><span>الشهر</span><strong>${esc(month)}</strong></div>`,
        `<div class="flex justify-between gap-3"><span>الملاحظات</span><strong class="text-left">${esc(notes || '—')}</strong></div>`
    ].join('');
    preview.classList.remove('hidden');
}

const EXPENSE_LAST_CATEGORY_KEY = 'manzil.lastExpenseCategory';

function applyDefaultExpenseCategory() {
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('expenseCategory'));
    if (!select) return;
    let last = '';
    try { last = String(localStorage.getItem(EXPENSE_LAST_CATEGORY_KEY) || ''); } catch (error) { last = ''; }
    const available = Array.from(select.options || []).map(option => option.value).filter(Boolean);
    select.value = available.includes(last) ? last : '';
}

/* ------------------------------------------------------------------
   خطأ الحقل في نماذج المصروف والتحصيل: نفس نمط الـDS الموجود
   (‎.ds-field__error‎ + ‎aria-describedby‎ + إطار أحمر + التركيز على أول حقل ناقص).
   الرسالة بتفضل تحت الحقل لحد ما المستخدم يصلّحه، والتوست بيفضل زي ما هو.
   ------------------------------------------------------------------ */
function clearFormFieldErrors(formId) {
    const form = document.getElementById(formId);
    const ds = typeof window !== 'undefined' ? window.DS : null;
    if (!form || !ds || typeof ds.fieldError !== 'function') return;
    form.querySelectorAll('[aria-invalid="true"]').forEach(function (el) {
        ds.fieldError(/** @type {any} */ (el), '');
    });
}

function showFormFieldError(fieldId, message) {
    const field = /** @type {any} */ (document.getElementById(fieldId));
    const ds = typeof window !== 'undefined' ? window.DS : null;
    let inline = false;
    if (field && ds && typeof ds.fieldError === 'function') {
        ds.fieldError(field, message);
        inline = typeof field.getAttribute === 'function' && field.getAttribute('aria-invalid') === 'true';
    }
    // الرسالة بتظهر تحت الحقل نفسه، فمفيش توست للأخطاء اللي ليها حقل؛
    // التوست بيفضل للحاجات اللي ملهاش حقل (شبكة، صلاحية، حاجة حصلت في السيرفر).
    if (!inline) toast(message, 'error');
    if (!field) return;
    const tag = String(field.tagName || '').toUpperCase();
    const isControl = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    const nested = !isControl && typeof field.querySelector === 'function' ? field.querySelector('input, select, textarea') : null;
    const target = isControl ? field : (nested || field);
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (nested && typeof nested.focus === 'function') nested.focus({ preventScroll: true });
}

/* الرسالة بتتشال أول ما الحقل يتصلّح — بنفس السلوك في النموذجين. */
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') ['input', 'change'].forEach(function (type) {
    document.addEventListener(type, function (event) {
        const el = /** @type {any} */ (event.target);
        if (!el || typeof el.getAttribute !== 'function' || typeof el.closest !== 'function') return;
        if (!el.closest('#expenseForm, #incomeForm')) return;
        const ds = typeof window !== 'undefined' ? window.DS : null;
        if (!ds || typeof ds.fieldError !== 'function') return;
        if (el.getAttribute('aria-invalid') === 'true') ds.fieldError(el, '');
        const grid = el.closest('#incomeMonthsGrid');
        if (grid) ds.fieldError(/** @type {any} */ (grid), '');
    }, true);
});

function showExpenseFieldError(fieldId, message) {
    showFormFieldError(fieldId, message);
}

function openExpenseModal(options = {}) {
    if (!requireManager()) return false;
    editingExpenseId = null;
    /** @type {any} */ (document.getElementById('expenseForm'))?.reset();
    /** @type {any} */ (document.getElementById('expenseTitle')).value = '';
    /** @type {any} */ (document.getElementById('expenseAmount')).value = '';
    /** @type {any} */ (document.getElementById('expenseNotes')).value = '';
    /** @type {any} */ (document.getElementById('expenseMonth')).value = getCurrentMonth();
    /** @type {any} */ (document.getElementById('expenseCashAccount')).value = 'main';
    applyDefaultExpenseCategory();
    setExpenseModalTitle('مصروف جديد');
    /** @type {any} */ (document.getElementById('expenseSubmitButton')).textContent = 'حفظ المصروف';
    /** @type {any} */ (document.getElementById('expensePreview'))?.classList.add('hidden');
    resetExpenseOverdraft();
    clearFormFieldErrors('expenseForm');
    if (options.showModal !== false) openModal('expenseModal');
    return true;
}

function openAssistantExpenseDraft(draft, options = {}) {
    if (!requireManager()) return false;
    if (openExpenseModal(options) === false) return false;
    const title = /** @type {HTMLInputElement | null} */ (document.getElementById('expenseTitle'));
    const amount = /** @type {HTMLInputElement | null} */ (document.getElementById('expenseAmount'));
    const category = /** @type {HTMLSelectElement | null} */ (document.getElementById('expenseCategory'));
    const cashAccount = /** @type {HTMLSelectElement | null} */ (document.getElementById('expenseCashAccount'));
    const month = /** @type {HTMLSelectElement | null} */ (document.getElementById('expenseMonth'));
    const notes = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('expenseNotes'));
    if (title) title.value = String(draft?.title || 'مصروف من طلب المدير');
    if (amount) amount.value = String(draft?.amount || '');
    if (category && draft?.category) category.value = draft.category;
    if (cashAccount && draft?.cashAccountCode) cashAccount.value = draft.cashAccountCode;
    if (month && draft?.month) month.value = draft.month;
    if (notes) notes.value = draft?.notes || 'أُعدّ بناءً على طلب المدير عبر عم عبده — راجع الصندوق والتفاصيل قبل الحفظ.';
    previewExpense();
    if (options.confirmMainOverdraft === true && cashAccount?.value === 'main') {
        const overdraftConfirm = /** @type {HTMLInputElement | null} */ (document.getElementById('expenseOverdraftConfirm'));
        if (overdraftConfirm) overdraftConfirm.checked = true;
    }
    return true;
}

function openExpenseEditModal(id) {
    if (!requireManager()) return;
    const expense = state.expenses.find(item => item.id === id);
    if (!expense) { toast('تعذر العثور على المصروف. حدّث السجل ثم حاول مرة أخرى.', 'error'); return; }
    editingExpenseId = id;
    /** @type {any} */ (document.getElementById('expenseTitle')).value = expense.title || '';
    /** @type {any} */ (document.getElementById('expenseAmount')).value = String(expense.amount ?? '');
    /** @type {any} */ (document.getElementById('expenseCategory')).value = expense.category || 'أخرى';
    /** @type {any} */ (document.getElementById('expenseMonth')).value = expense.month || getCurrentMonth();
    /** @type {any} */ (document.getElementById('expenseCashAccount')).value = expense.cashAccountCode || 'main';
    /** @type {any} */ (document.getElementById('expenseNotes')).value = expense.notes || '';
    setExpenseModalTitle('تعديل المصروف');
    /** @type {any} */ (document.getElementById('expenseSubmitButton')).textContent = 'حفظ التعديل';
    openModal('expenseModal');
    resetExpenseOverdraft();
    previewExpense();
}

async function handleExpenseSubmit(e) {
    if (!requireManager() || expenseSaving) return;
    e.preventDefault();
    if (!crudAssistantOperationReady('expense')) return;
    const title = /** @type {any} */ (document.getElementById('expenseTitle')).value.trim();
    const amount = Number(/** @type {any} */ (document.getElementById('expenseAmount')).value);
    const category = /** @type {any} */ (document.getElementById('expenseCategory')).value;
    const month = /** @type {any} */ (document.getElementById('expenseMonth')).value;
    const notes = /** @type {any} */ (document.getElementById('expenseNotes')).value.trim();
    const cashAccountCode = /** @type {any} */ (document.getElementById('expenseCashAccount'))?.value || 'main';
    const existingExpense = editingExpenseId ? state.expenses.find(item => item.id === editingExpenseId) : null;
    if (editingExpenseId && !existingExpense) {
        toast('المصروف المراد تعديله لم يعد موجوداً. حدّث السجل ثم حاول مجدداً.', 'error');
        editingExpenseId = null;
        return;
    }
    // نفس قواعد شاشة التحصيل، ومطبّقة على الحفظ نفسه مش على الحقل بس: numeric(12,2) مش بتشيل
    // خانة عشرية تالتة، وأي مبلغ فوق السقف مش مبلغ حقيقي. الحقل بيمسك الحالتين في الطريق العادي،
    // والحارس هنا بيمنع أي حفظ تاني (مسار المساعد أو استدعاء برمجي) إنه يعدّي بقيمة مرفوضة.
    const amountField = /** @type {any} */ (document.getElementById('expenseAmount'));
    const refusedAmount = amountField && String(amountField.value || '').trim() !== ''
        && typeof exceedsMoneyCeiling === 'function' && typeof exceedsTwoDecimals === 'function'
        && (exceedsMoneyCeiling(amountField.value) || exceedsTwoDecimals(amountField.value));
    if (refusedAmount) {
        if (typeof refreshNumberFieldValidity === 'function') refreshNumberFieldValidity(amountField);
        amountField.focus();
        return;
    }
    const missingExpense = !title ? ['expenseTitle', 'اكتب وصف المصروف.']
        : (!Number.isFinite(amount) || amount <= 0) ? ['expenseAmount', 'أدخل مبلغ المصروف (أكبر من صفر).']
        : !category ? ['expenseCategory', 'اختر فئة المصروف.']
        : !month ? ['expenseMonth', 'اختر شهر المصروف.']
        : !['main', 'development', 'emergency'].includes(cashAccountCode) ? ['expenseCashAccount', 'اختر الصندوق الذي تم الصرف منه.']
        : null;
    if (missingExpense) {
        showExpenseFieldError(missingExpense[0], missingExpense[1]);
        return;
    }
    const availableBalance = getCashAccountBalance(cashAccountCode) +
        (existingExpense && (existingExpense.cashAccountCode || 'main') === cashAccountCode ? (Number(existingExpense.amount) || 0) : 0);
    if (cashAccountCode !== 'main' && amount > availableBalance + 0.000001) {
        toast('الرصيد المتاح في ' + crudCashAccountLabel(cashAccountCode) + ' غير كافٍ.', 'error');
        previewExpense();
        return;
    }
    const balanceAfter = availableBalance - amount;
    const mainOverdraft = cashAccountCode === 'main' && balanceAfter < -0.000001;
    const overdraftConfirmed = !!/** @type {any} */ (document.getElementById('expenseOverdraftConfirm'))?.checked;
    if (mainOverdraft && !overdraftConfirmed) {
        toast('صرف مبلغ يتجاوز رصيد الخزنة الرئيسية يتطلب تأكيدًا صريحًا.', 'error');
        previewExpense();
        return;
    }
    // تعديل مصروف موجود = حركة مالية اتغيّرت: تأكيد بالأرقام، والافتراضي إلغاء.
    if (existingExpense && typeof appConfirmRecord === 'function') {
        const changes = [];
        const previousAmount = Number(existingExpense.amount) || 0;
        if (Math.round(amount * 100) !== Math.round(previousAmount * 100)) {
            changes.push(`المبلغ من ${fmtMoney(previousAmount)} إلى ${fmtMoney(amount)}`);
        }
        if (month !== existingExpense.month) {
            changes.push(`الشهر من ${displayMonth(existingExpense.month)} إلى ${displayMonth(month)}`);
        }
        if (cashAccountCode !== (existingExpense.cashAccountCode || 'main')) {
            changes.push(`الصندوق من ${crudCashAccountLabel(existingExpense.cashAccountCode || 'main')} إلى ${crudCashAccountLabel(cashAccountCode)}`);
        }
        if (changes.length) {
            const confirmed = await appConfirmRecord({
                title: 'تأكيد تعديل المصروف',
                message: `تعديل مصروف «${existingExpense.title}»: ${changes.join('، ')}.`,
                acceptLabel: 'احفظ التعديل',
                tone: 'neutral',
                focusCancel: true
            });
            if (confirmed !== true) return;
        }
    }

    const assistantRequestId = crudBeginAssistantOperationCommit('expense');
    if (assistantRequestId === false) return;
    expenseSaving = true;
    const submit = /** @type {any} */ (document.getElementById('expenseSubmitButton'));
    if (submit) { submit.disabled = true; submit.textContent = 'جارٍ الحفظ...'; }
    const previousState = cloneStateSnapshot();
    if (existingExpense) {
        state.expenses = state.expenses.map(item => item.id === editingExpenseId
            ? { ...item, title, amount, category, month, notes, cashAccountCode } : item);
        logAction('تعديل مصروف', crudAssistantAuditDetails(existingExpense.title + ' ← ' + title + ' - ' + fmtNumRaw(amount)));
    } else {
        state.expenses.push({ id: generateId(), title, amount, category, month, notes, cashAccountCode, date: new Date().toISOString() });
        logAction('مصروف', title + ' - ' + fmtNumRaw(amount));
    }
    if (mainOverdraft) {
        logAction('تجاوز رصيد الخزنة', title + ' - ' + fmtNumRaw(amount) + ' (الرصيد بعد الصرف: ' + fmtNumRaw(balanceAfter) + ')');
    }
    try {
        if (!await saveWithRollback(previousState, assistantRequestId)) {
            if (assistantRequestId) markAssistantOperationSaveUncertain(assistantRequestId);
            return;
        }
        if (assistantRequestId) completeAssistantOperation(assistantRequestId);
        try { localStorage.setItem(EXPENSE_LAST_CATEGORY_KEY, String(category || '')); } catch (error) { /* storage unavailable */ }
        editingExpenseId = null;
        closeModal('expenseModal');
        /** @type {any} */ (document.getElementById('expenseForm')).reset();
        /** @type {any} */ (document.getElementById('expensePreview'))?.classList.add('hidden');
        resetExpenseOverdraft();
        setExpenseModalTitle('مصروف جديد');
        renderAll();
        toast(existingExpense ? 'تم تعديل المصروف بنجاح.' : 'تم تسجيل المصروف', 'success');
    } finally {
        expenseSaving = false;
        if (submit) { submit.disabled = false; submit.textContent = crudAssistantOperationSubmitLabel('expense', 'حفظ المصروف'); }
    }
}

async function deleteExpense(id, requestId = null) {
    if (!requireManager()) return;
    const expense = (Array.isArray(state.expenses) ? state.expenses : []).find(item => item.id === id);
    if (!expense) { toast('تعذر العثور على المصروف. حدّث السجل ثم أعد المحاولة.', 'error'); return; }
    const assistantRequestId = requestId ? crudBeginAssistantDelete('expense_delete', requestId) : null;
    if (requestId && assistantRequestId !== requestId) return;
    const deleteReason = requestId ? '' : await promptRecordDeletionReason('هذا المصروف');
    if (!requestId && !isValidDeletionReason(deleteReason)) return;
    const previousState = cloneStateSnapshot();
    state.expenses = state.expenses.filter(e => e.id !== id);
    const details = `${expense.title} · ${fmtNumRaw(expense.amount)} · ${expense.month || ''}${deleteReason ? ' · السبب: ' + deleteReason : ''}`;
    logAction('حذف مصروف', assistantRequestId ? crudAssistantAuditDetails(details) : details);
    if (!await saveWithRollback(previousState, assistantRequestId)) {
        if (assistantRequestId) markAssistantOperationSaveUncertain(assistantRequestId);
        return;
    }
    if (assistantRequestId) completeAssistantOperation(assistantRequestId);
    toast('تم حذف المصروف بنجاح', 'success');
}
