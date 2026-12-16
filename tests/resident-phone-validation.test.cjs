const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const crud = fs.readFileSync('js/crud.js', 'utf8');

test('resident form validates owner and tenant phones with the field named', () => {
    assert.match(crud, /function validateResidentPhoneFields\(requireOwnerPhone\)/);
    assert.match(crud, /\{ id: 'residentPhone', label: 'هاتف المالك', active: true \}/);
    assert.match(crud, /\{ id: 'residentTenantPhone', label: 'هاتف المستأجر', active: isRented \}/);
    assert.match(crud, /field\.focus\(\)/);
    assert.match(crud, /return validateResidentPhoneFields\(false\);/);
    assert.match(crud, /if \(!validateResidentPhoneFields\(true\)\) return;/);
});

test('submit keeps a safety net for both phones and uses one international hint', () => {
    assert.match(crud, /toast\('هاتف المالك غير صحيح\. ' \+ RESIDENT_PHONE_HINT/);
    
    assert.match(crud, /RESIDENT_PHONE_HINT = 'اكتب رقمًا مصريًا \(01012345678\) أو دوليًا بكود الدولة \(\+966562913998\)'/);
});

const vm = require('node:vm');
const phoneApi = vm.runInNewContext(fs.readFileSync('js/state.js', 'utf8') + '\n({ analyzePhone, phoneProblemText, findPhoneDuplicates })', {});

test('analyzePhone accepts real Egyptian and abroad owner numbers and normalizes them', () => {
    const accepted = {
        '01012345678': '+201012345678', '٠١١١٢٢٣٣٤٤٥': '+20111223344' + '5', '01212345678': '+201212345678',
        '1512345678': '+201512345678', '+20 10 1234 5678': '+201012345678', '00201012345678': '+201012345678',
        '+971501234567': '+971501234567', '+966 50 123 4567': '+966501234567', '+974 5512 3456': '+97455123456',
        '+965 5012 3456': '+96550123456', '+49 151 23456789': '+4915123456789', '+33 6 12 34 56 78': '+33612345678',
        '+39 312 345 6789': '+393123456789', '+44 7911 123456': '+447911123456', '+1 (202) 555-0125': '+12025550125',
        '+1-415-555-2671': '+14155552671', '+7 912 345 67 89': '+79123456789', '+212 6 12 34 56 78': '+212612345678',
        '+962 7 9012 3456': '+962790123456', '+249 91 123 4567': '+249911234567', '+353 85 123 4567': '+353851234567'
    };
    for (const [input, expected] of Object.entries(accepted)) {
        const result = phoneApi.analyzePhone(input);
        assert.equal(result.ok, true, input);
        assert.equal(result.e164, expected, input);
        assert.equal(result.warning, '', 'known country code, no warning: ' + input);
    }
});

test('analyzePhone gives a specific reason for each wrong number and never rejects on country code alone', () => {
    const rejected = {
        '': 'empty', '   ': 'empty', 'abc0101': 'letters', '01012345678x': 'letters', '++201012345678': 'letters',
        '0101234567': 'short', '010123456789': 'long', '01312345678': 'egPrefix', '01912345678': 'egPrefix',
        '+2001012345678': 'redundantZero', '+20101234567': 'short', '+201012345678901': 'long',
        '12345678': 'short', '22345678': 'noCountry', '0212345678': 'noCountry', '+0123456789': 'badCode', '+123': 'short', '+1234567890123456': 'long'
    };
    for (const [input, reason] of Object.entries(rejected)) {
        const result = phoneApi.analyzePhone(input);
        assert.equal(result.ok, false, input);
        assert.equal(result.reason, reason, input);
        assert.ok(phoneApi.phoneProblemText(input), 'has Arabic text: ' + input);
    }
    const unknown = phoneApi.analyzePhone('+999 123 456 789');
    assert.equal(unknown.ok, true, 'unassigned code is accepted');
    assert.equal(unknown.warning, 'unknownCode');
});

test('duplicate phones are found across owner and tenant fields by normalized number and never block', () => {
    const residents = [
        { id: 'a', apartmentNumber: '1', phone: '01012345678', tenantPhone: '' },
        { id: 'b', apartmentNumber: '2', phone: '', tenantPhone: '+20 10 1234 5678' },
        { id: 'c', apartmentNumber: '3', phone: '01199999999', tenantPhone: '' }
    ];
    const found = phoneApi.findPhoneDuplicates('٠١٠١٢٣٤٥٦٧٨', residents, 'c');
    assert.deepEqual(JSON.parse(JSON.stringify(found)), [{ apartment: '1', role: 'owner' }, { apartment: '2', role: 'tenant' }]);
    assert.deepEqual(phoneApi.findPhoneDuplicates('01012345678', residents, 'a').map(item => item.apartment), ['2']);
    assert.deepEqual(phoneApi.findPhoneDuplicates('not a phone', residents, 'c'), []);
    assert.match(crud, /phoneSaveWarnings\.forEach\(message => toast\(message, 'info'\)\)/);
    assert.doesNotMatch(crud, /مسجل أيضًا[^\n]*return;/);
});

test('write checks are strict while the stored-value reader stays lenient', () => {
    assert.match(crud, /function isResidentPhoneWriteOk\(fieldId, value\)/);
    assert.match(crud, /analyzePhone\(value\)\.ok \|\| isUnchangedResidentPhone\(fieldId, value\)/);
    const manager = fs.readFileSync('js/manager-signup.js', 'utf8');
    assert.match(manager, /analyzePhone\(rawPhone\)\.e164/);
    assert.doesNotMatch(manager, /normalizeOwnerPhone/);
});

test('an unchanged old phone does not block editing the rest of the apartment', () => {
    assert.match(crud, /function isUnchangedResidentPhone\(fieldId, value\)/);
    assert.match(crud, /isRented && tenantPhone && !isResidentPhoneWriteOk\('residentTenantPhone', tenantPhone\)/);
});
