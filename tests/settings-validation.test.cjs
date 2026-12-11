const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const settingsSource = read('js/state.js') + '\n' + read('js/settings.js');
const API = '\n({ isValidManagerPhone, normalizeManagerPhone, getPaymentMethodSettingsError, flagSettingsFieldError, clearSettingsFieldErrors, SETTINGS_FIELD_ERROR_CLASS })';

function loadSettingsApi(sandbox = {}) {
    return vm.runInNewContext(settingsSource + API, sandbox);
}

test('manager phone accepts Egyptian mobile and international E.164 formats, and stays optional', () => {
    const { isValidManagerPhone } = loadSettingsApi();
    assert.equal(isValidManagerPhone(''), true, 'empty phone stays allowed');
    assert.equal(isValidManagerPhone('   '), true, 'whitespace-only counts as empty');
    assert.equal(isValidManagerPhone('01012345678'), true);
    assert.equal(isValidManagerPhone('01512345678'), true, 'any Egyptian 01XXXXXXXXX mobile passes');
    assert.equal(isValidManagerPhone('010 1234 5678'), true, 'spaces are tolerated');
    assert.equal(isValidManagerPhone('010-1234-5678'), true, 'dashes are tolerated');
    assert.equal(isValidManagerPhone('+201012345678'), true);
    assert.equal(isValidManagerPhone('00201012345678'), true, '00 prefix counts as international');
    assert.equal(isValidManagerPhone('+971501234567'), true, 'owners abroad: Gulf number');
    assert.equal(isValidManagerPhone('+44 7911 123456'), true, 'owners abroad: UK number with spaces');
    assert.equal(isValidManagerPhone('+12025550125'), true, '8-15 digits after +');
});

test('manager phone rejects only clearly junk values', () => {
    const { isValidManagerPhone } = loadSettingsApi();
    for (const junk of [
        '123', 'abcdefghijk', '0101234567', '010123456789',
        '0212345678', '02212345678', '01012345678x', '++201012345678',
        '+123', '+1234567890123456'
    ]) {
        assert.equal(isValidManagerPhone(junk), false, `rejects ${junk}`);
    }
});

test('manager phone is normalized for storage so wa.me links keep working', () => {
    const { normalizeManagerPhone } = loadSettingsApi();
    assert.equal(normalizeManagerPhone('010 1234 5678'), '01012345678');
    assert.equal(normalizeManagerPhone('010-1234-5678'), '01012345678');
    assert.equal(normalizeManagerPhone('00201012345678'), '+201012345678', '00 prefix becomes +');
    assert.equal(normalizeManagerPhone('+20 101 234 5678'), '+201012345678');
    assert.equal(normalizeManagerPhone('  '), '', 'empty stays empty');
    // wa.me strips non-digits, so a normalized international number still resolves.
    assert.equal(normalizeManagerPhone('+971 50 123 4567').replace(/\D/g, ''), '971501234567');
    assert.equal(normalizeManagerPhone('01012345678').replace(/\D/g, ''), '01012345678');
});

function paymentSettings(overrides = {}) {
    return {
        cash: { enabled: false },
        wallet: { enabled: false, provider: '', accountName: '', number: '' },
        instapay: { enabled: false, accountName: '', address: '' },
        bank_transfer: { enabled: false, bankName: '', accountName: '', accountNumber: '', iban: '' },
        ...overrides
    };
}

test('at least one payment method must stay enabled', () => {
    const { getPaymentMethodSettingsError } = loadSettingsApi();
    const error = getPaymentMethodSettingsError(paymentSettings());
    assert.equal(error.fieldId, 'settingsPaymentCashEnabled');
    assert.match(error.message, /وسيلة دفع واحدة على الأقل/);
    assert.equal(getPaymentMethodSettingsError(paymentSettings({ cash: { enabled: true } })), null);
});

test('enabled wallet without a number is blocked', () => {
    const { getPaymentMethodSettingsError } = loadSettingsApi();
    const settings = paymentSettings({ cash: { enabled: true }, wallet: { enabled: true, provider: 'vf', accountName: '', number: '' } });
    const error = getPaymentMethodSettingsError(settings);
    assert.equal(error.fieldId, 'settingsWalletNumber');
    assert.match(error.message, /رقم المحفظة/);
    settings.wallet.number = '01012345678';
    assert.equal(getPaymentMethodSettingsError(settings), null);
});

test('enabled instapay without an address is blocked', () => {
    const { getPaymentMethodSettingsError } = loadSettingsApi();
    const settings = paymentSettings({ cash: { enabled: true }, instapay: { enabled: true, accountName: '', address: '' } });
    const error = getPaymentMethodSettingsError(settings);
    assert.equal(error.fieldId, 'settingsInstapayAddress');
    assert.match(error.message, /عنوان إنستاباي/);
    settings.instapay.address = 'manager@instapay';
    assert.equal(getPaymentMethodSettingsError(settings), null);
});

test('enabled bank transfer needs an account number or an IBAN', () => {
    const { getPaymentMethodSettingsError } = loadSettingsApi();
    const settings = paymentSettings({ cash: { enabled: true }, bank_transfer: { enabled: true, bankName: '', accountName: '', accountNumber: '', iban: '' } });
    const error = getPaymentMethodSettingsError(settings);
    assert.equal(error.fieldId, 'settingsBankAccountNumber');
    assert.match(error.message, /رقم الحساب أو رقم IBAN/);
    settings.bank_transfer.iban = 'EG380019000500000000263180002';
    assert.equal(getPaymentMethodSettingsError(settings), null, 'IBAN alone is enough');
    settings.bank_transfer.iban = '';
    settings.bank_transfer.accountNumber = '1234567890';
    assert.equal(getPaymentMethodSettingsError(settings), null, 'account number alone is enough');
});

function makeElementStub(id) {
    const classes = new Set();
    const attrs = {};
    return {
        id,
        dataset: {},
        listeners: {},
        innerHTML: '',
        textContent: '',
        classList: {
            add: (...names) => names.forEach(name => classes.add(name)),
            remove: (...names) => names.forEach(name => classes.delete(name)),
            toggle: (name, force) => {
                const next = force === undefined ? !classes.has(name) : Boolean(force);
                if (next) classes.add(name); else classes.delete(name);
                return next;
            },
            contains: name => classes.has(name)
        },
        setAttribute(name, value) { attrs[name] = String(value); },
        removeAttribute(name) { delete attrs[name]; },
        getAttribute: name => (name in attrs ? attrs[name] : null),
        addEventListener(type, fn) { this.listeners[type] = fn; },
        appendChild(child) { (this.children = this.children || []).push(child); },
        remove() {},
        style: {},
        querySelector: () => null,
        querySelectorAll: () => [],
        closest: () => null,
        scrollIntoView() { this.scrolled = true; },
        focus() { this.focused = true; },
        attrs
    };
}

function makeSettingsDocument(elements) {
    const toastContainer = makeElementStub('toastContainer');
    return {
        getElementById: id => (id === 'toastContainer' ? toastContainer : elements[id] || null),
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => makeElementStub('toast'),
        toastContainer
    };
}

test('flagged field is marked, focused, its tab opens, and typing clears the mark', () => {
    const elements = { settingsManagerPhone: makeElementStub('settingsManagerPhone') };
    for (const tab of ['building', 'payments', 'subscriptions', 'appearance', 'backup', 'receipts', 'reminders', 'account', 'abdo']) {
        elements['settings-panel-' + tab] = makeElementStub('settings-panel-' + tab);
        elements['settings-panel-' + tab].classList.add('hidden');
    }
    const field = elements.settingsManagerPhone;
    const sandbox = {
        document: makeSettingsDocument(elements),
        setTimeout: () => 0
    };
    const api = loadSettingsApi(sandbox);
    api.flagSettingsFieldError('settingsManagerPhone', 'building', 'رقم غير صحيح');
    assert.equal(field.classList.contains(api.SETTINGS_FIELD_ERROR_CLASS), true);
    assert.equal(field.getAttribute('aria-invalid'), 'true');
    assert.equal(field.focused, true, 'focus moves to the bad field');
    assert.equal(field.scrolled, true, 'field scrolls into view');
    assert.equal(elements['settings-panel-building'].classList.contains('hidden'), false, 'the owning tab opens');
    assert.equal(elements['settings-panel-payments'].classList.contains('hidden'), true, 'other tabs stay closed');
    const toastEl = sandbox.document.toastContainer.children[0];
    assert.equal(toastEl.textContent, 'رقم غير صحيح', 'toast carries the validation message');
    assert.match(toastEl.className, /ds-toast--danger/, 'toast uses the error style');
    field.listeners.input();
    assert.equal(field.classList.contains(api.SETTINGS_FIELD_ERROR_CLASS), false, 'typing clears the error mark');
    assert.equal(field.getAttribute('aria-invalid'), null);
});

test('flagging a field opens its folded accordion block', () => {
    const field = makeElementStub('settingsWalletNumber');
    const foldedClasses = new Set(['is-folded']);
    const head = { attrs: { 'aria-expanded': 'false' }, setAttribute(name, value) { this.attrs[name] = String(value); } };
    const folded = {
        classList: {
            remove: name => foldedClasses.delete(name),
            contains: name => foldedClasses.has(name)
        },
        querySelector: () => head
    };
    field.closest = selector => (selector === '.is-folded' ? folded : null);
    const elements = { settingsWalletNumber: field };
    for (const tab of ['building', 'payments', 'subscriptions', 'appearance', 'backup', 'receipts', 'reminders', 'account', 'abdo']) {
        elements['settings-panel-' + tab] = makeElementStub('settings-panel-' + tab);
    }
    const sandbox = {
        document: makeSettingsDocument(elements),
        setTimeout: () => 0
    };
    const api = loadSettingsApi(sandbox);
    api.flagSettingsFieldError('settingsWalletNumber', 'payments', 'أدخل الرقم');
    assert.equal(foldedClasses.has('is-folded'), false, 'accordion block opens');
    assert.equal(head.attrs['aria-expanded'], 'true');
});

test('manager phone: wrong Egyptian prefix is rejected, abroad numbers pass, unchanged old value is not newly blocked', () => {
    const api = vm.runInNewContext(settingsSource + '\n({ isValidManagerPhone, isUnchangedStoredPhone })', {});
    assert.equal(api.isValidManagerPhone('01312345678'), false);
    assert.equal(api.isValidManagerPhone('+2001012345678'), false);
    assert.equal(api.isValidManagerPhone('+971 50 123 4567'), true);
    assert.equal(api.isUnchangedStoredPhone('01312345678', '01312345678'), true);
    assert.equal(api.isUnchangedStoredPhone('01312345679', '01312345678'), false);
});

/* ===== رسائل الحقول تحت الحقل نفسه، وقواعد التحقق الجديدة ===== */

function makeNoteAwareField(id, value) {
    const field = makeElementStub(id);
    field.value = value;
    field.parentElement = null;
    field.insertAdjacentElement = (position, node) => {
        registry[node.id] = node;
        field.after = node;
    };
    field.remove = () => { delete registry[id]; };
    return field;
}

const registry = {};

function makeNoteSandbox(values, stateOverrides = {}, extraSandbox = {}) {
    Object.keys(registry).forEach(key => delete registry[key]);
    const fields = {};
    Object.entries(values).forEach(([id, value]) => { fields[id] = makeNoteAwareField(id, value); registry[id] = fields[id]; });
    registry.toastContainer = makeElementStub('toastContainer');
    const sandbox = {
        document: {
            getElementById: id => registry[id] || null,
            querySelector: () => null,
            querySelectorAll: () => [],
            createElement: () => {
                const node = makeElementStub('note');
                node.remove = () => { delete registry[node.id]; };
                return node;
            }
        },
        setTimeout: () => 0,
        ...extraSandbox
    };
    const api = vm.runInNewContext(settingsSource + '\n({ settingsFieldValidationMessage, flagSettingsFieldError, clearSettingsFieldErrors, revalidateSettingsField, syncSettingsZeroHints, settingsFieldNoteId, settingsTypedTextIsNotNumeric, confirmSettingsLayoutChange, settingsLayoutChangeMessage, state })', sandbox, { filename: 'js/settings.js' });
    // state معرّف بـlet جوه السكربت، فبيتظبط بعد التحميل على نفس الكائن اللي الدوال شايفاه.
    Object.assign(api.state, stateOverrides);
    return { api, fields, sandbox };
}

test('building name is required with at least two letters', () => {
    const { api } = makeNoteSandbox({ settingsBuildingName: '' });
    assert.match(api.settingsFieldValidationMessage('settingsBuildingName'), /اكتب اسم العمارة/);
    api.document = undefined;
    const short = makeNoteSandbox({ settingsBuildingName: ' أ ' });
    assert.match(short.api.settingsFieldValidationMessage('settingsBuildingName'), /حرفين على الأقل/);
    const ok = makeNoteSandbox({ settingsBuildingName: 'برج الهدى' });
    assert.equal(ok.api.settingsFieldValidationMessage('settingsBuildingName'), null);
});

test('city may stay empty only when the building already has coordinates', () => {
    const withoutCoordinates = makeNoteSandbox({ settingsBuildingCity: '' });
    assert.match(withoutCoordinates.api.settingsFieldValidationMessage('settingsBuildingCity'), /اكتب المدينة/);
    const withCoordinates = makeNoteSandbox({ settingsBuildingCity: '' }, { buildingLatitude: 30.7, buildingLongitude: 31.2 });
    assert.equal(withCoordinates.api.settingsFieldValidationMessage('settingsBuildingCity'), null);
    const typed = makeNoteSandbox({ settingsBuildingCity: 'طنطا' });
    assert.equal(typed.api.settingsFieldValidationMessage('settingsBuildingCity'), null);
});

test('the apartment layout cannot be cleared once a layout is stored', () => {
    const stored = makeNoteSandbox({ settingsFloorCount: '', settingsApartmentsPerFloor: '' }, { floorCount: 3, apartmentsPerFloor: 2 });
    assert.match(stored.api.settingsFieldValidationMessage('settingsFloorCount'), /بيمسح توزيع الشقق/);
    const fresh = makeNoteSandbox({ settingsFloorCount: '', settingsApartmentsPerFloor: '' }, { floorCount: 0, apartmentsPerFloor: 0 });
    assert.equal(fresh.api.settingsFieldValidationMessage('settingsFloorCount'), null, 'a building with no layout yet can still save other settings');
    const partial = makeNoteSandbox({ settingsFloorCount: '3', settingsApartmentsPerFloor: '' }, { floorCount: 0, apartmentsPerFloor: 0 });
    assert.match(partial.api.settingsFieldValidationMessage('settingsFloorCount'), /من ١ إلى ١٠٠/);
    const decimal = makeNoteSandbox({ settingsFloorCount: '3.5', settingsApartmentsPerFloor: '2' }, { floorCount: 3, apartmentsPerFloor: 2 });
    assert.match(decimal.api.settingsFieldValidationMessage('settingsFloorCount'), /من ١ إلى ١٠٠/);
});

test('money fields: letters are an error, negative is an error, empty is allowed', () => {
    const letters = makeNoteSandbox({ settingsDefaultSub: 'abc' });
    assert.match(letters.api.settingsFieldValidationMessage('settingsDefaultSub'), /لازم يكون رقم/);
    const negativeSub = makeNoteSandbox({ settingsDefaultSub: '-100' });
    assert.match(negativeSub.api.settingsFieldValidationMessage('settingsDefaultSub'), /بالسالب/);
    const emptySub = makeNoteSandbox({ settingsDefaultSub: '' });
    assert.equal(emptySub.api.settingsFieldValidationMessage('settingsDefaultSub'), null, 'empty subscription saves zero with a warning line');
    const negativeBalance = makeNoteSandbox({ settingsStartingBalance: '-500' });
    assert.match(negativeBalance.api.settingsFieldValidationMessage('settingsStartingBalance'), /بالسالب/);
    const emptyBalance = makeNoteSandbox({ settingsStartingBalance: '' });
    assert.equal(emptyBalance.api.settingsFieldValidationMessage('settingsStartingBalance'), null);
    const arabicDigits = makeNoteSandbox({ settingsDefaultSub: '٥٠٠' });
    assert.equal(arabicDigits.api.settingsFieldValidationMessage('settingsDefaultSub'), null, 'Arabic-Indic digits count as a number');
});

test('payment details validate their format only when they hold a value', () => {
    const walletLetters = makeNoteSandbox({ settingsWalletNumber: 'abc' });
    assert.match(walletLetters.api.settingsFieldValidationMessage('settingsWalletNumber'), /أرقام بس/);
    const walletDigits = makeNoteSandbox({ settingsWalletNumber: '01012345678' });
    assert.equal(walletDigits.api.settingsFieldValidationMessage('settingsWalletNumber'), null);
    const walletEmpty = makeNoteSandbox({ settingsWalletNumber: '' });
    assert.equal(walletEmpty.api.settingsFieldValidationMessage('settingsWalletNumber'), null);

    const instapayJunk = makeNoteSandbox({ settingsInstapayAddress: 'xx' });
    assert.match(instapayJunk.api.settingsFieldValidationMessage('settingsInstapayAddress'), /name@instapay/);
    const instapayOk = makeNoteSandbox({ settingsInstapayAddress: 'manager@instapay' });
    assert.equal(instapayOk.api.settingsFieldValidationMessage('settingsInstapayAddress'), null);

    const ibanJunk = makeNoteSandbox({ settingsBankIban: '1' });
    assert.match(ibanJunk.api.settingsFieldValidationMessage('settingsBankIban'), /IBAN/);
    const ibanOk = makeNoteSandbox({ settingsBankIban: 'EG380019000500000000263180002' });
    assert.equal(ibanOk.api.settingsFieldValidationMessage('settingsBankIban'), null);
    const ibanSpaced = makeNoteSandbox({ settingsBankIban: 'EG38 0019 0005 0000 0000 2631 8000 2' });
    assert.equal(ibanSpaced.api.settingsFieldValidationMessage('settingsBankIban'), null, 'spaces inside an IBAN are tolerated');
});

test('a flagged field keeps a visible message under it, linked with aria-describedby, until the value is fixed', () => {
    const { api, fields } = makeNoteSandbox({ settingsBuildingName: '' });
    const field = fields.settingsBuildingName;
    api.flagSettingsFieldError('settingsBuildingName', 'building', 'اكتب اسم العمارة');
    const noteId = api.settingsFieldNoteId('settingsBuildingName', 'error');
    const note = registry[noteId];
    assert.ok(note, 'a note is inserted under the field');
    assert.equal(note.id, noteId);
    assert.equal(note.textContent, 'اكتب اسم العمارة');
    assert.match(note.className, /settings-field-error/);
    assert.match(field.getAttribute('aria-describedby'), new RegExp(noteId), 'the message is linked to the field');
    assert.equal(field.getAttribute('aria-invalid'), 'true');

    field.value = 'أ';
    field.listeners.input();
    assert.ok(registry[noteId], 'still invalid: the message stays');
    field.value = 'برج الهدى';
    field.listeners.input();
    assert.equal(field.getAttribute('aria-describedby'), null, 'fixed value drops the link');
    assert.equal(field.getAttribute('aria-invalid'), null);
});

test('empty money fields show the saves-as-zero line next to the field', () => {
    const { api, fields } = makeNoteSandbox({ settingsDefaultSub: '', settingsStartingBalance: '' });
    api.syncSettingsZeroHints();
    const hint = registry[api.settingsFieldNoteId('settingsDefaultSub', 'hint')];
    assert.ok(hint, 'the hint sits under the subscription field');
    assert.match(hint.textContent, /هيتحفظ صفر/);
    assert.match(hint.className, /settings-field-hint/);
    fields.settingsDefaultSub.value = '500';
    api.syncSettingsZeroHints();
    assert.equal(registry[api.settingsFieldNoteId('settingsDefaultSub', 'hint')], undefined, 'a typed amount removes the hint');
});

test('letters never reach a numeric settings field', () => {
    const { api } = makeNoteSandbox({});
    assert.equal(api.settingsTypedTextIsNotNumeric('12.5'), false);
    assert.equal(api.settingsTypedTextIsNotNumeric('٥٠٠'), false);
    assert.equal(api.settingsTypedTextIsNotNumeric('abc'), true);
    assert.equal(api.settingsTypedTextIsNotNumeric('-'), true);
});

test('changing the layout asks first and names the apartments that fall outside', async () => {
    const { api } = makeNoteSandbox({}, {
        floorCount: 3,
        apartmentsPerFloor: 2,
        residents: [
            { id: 'r1', floor: '1', apartmentNumber: '1' },
            { id: 'r2', floor: '3', apartmentNumber: '6' }
        ]
    });
    const message = api.settingsLayoutChangeMessage({ floors: 3, perFloor: 2 }, { floors: 2, perFloor: 2 });
    assert.match(message, /من ٣ أدوار × ٢ شقة \(٦ شقة\) إلى ٢ × ٢ \(٤ شقة\)/);
    assert.match(message, /في ١ شقة بره التوزيع الجديد \(٦\)/);
    assert.match(message, /بياناتهم مش هتتمسح/, 'the dialog says what happens to the data instead of just warning');
});

test('the layout confirmation stops the save when it is declined', async () => {
    const calls = [];
    const sandbox = {
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({}) },
        setTimeout: () => 0,
        __calls: calls
    };
    const context = vm.createContext(sandbox);
    const api = vm.runInContext(settingsSource + '\n({ confirmSettingsLayoutChange, state })', context, { filename: 'js/settings.js' });
    // appConfirmRecord معرّفة في state.js، فبنستبدلها جوه نفس السياق علشان نسجّل اللي بيتعرض.
    vm.runInContext("appConfirmRecord = options => { __calls.push(options); return Promise.resolve(false); };", context);
    Object.assign(api.state, { floorCount: 3, apartmentsPerFloor: 2, residents: [] });
    assert.equal(await api.confirmSettingsLayoutChange({ floors: 3, perFloor: 2 }, { floors: 2, perFloor: 2 }), false);
    assert.equal(calls.length, 1);
    assert.match(calls[0].title, /توزيع الشقق/);
    vm.runInContext("appConfirmRecord = () => Promise.resolve(true);", context);
    assert.equal(await api.confirmSettingsLayoutChange({ floors: 3, perFloor: 2 }, { floors: 2, perFloor: 2 }), true);
});
