const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function extract(source, name) {
    const start = source.indexOf('function ' + name + '(');
    assert.ok(start >= 0, 'found ' + name);
    let depth = 0;
    for (let i = source.indexOf('{', start); i < source.length; i++) {
        if (source[i] === '{') depth++;
        else if (source[i] === '}') { depth--; if (depth === 0) return source.slice(start, i + 1); }
    }
    throw new Error('unbalanced ' + name);
}

const stateSource = fs.readFileSync(path.join(__dirname, '..', 'js/state.js'), 'utf8');
const loginSource = fs.readFileSync(path.join(__dirname, '..', 'js/supabase.js'), 'utf8');
const noticesSource = fs.readFileSync(path.join(__dirname, '..', 'js/notices.js'), 'utf8');

const ctx = vm.createContext({});
vm.runInContext(stateSource.slice(stateSource.indexOf('const PHONE_CALLING_CODES'), stateSource.indexOf('function analyzePhone')), ctx);
vm.runInContext(extract(stateSource, 'latinIdentifierDigits'), ctx);
vm.runInContext(extract(stateSource, 'analyzePhone'), ctx);
vm.runInContext(extract(loginSource, 'normalizePinDigits'), ctx);
vm.runInContext(extract(loginSource, 'normalizeOwnerPhone'), ctx);
vm.runInContext(extract(noticesSource, 'cleanPhone'), ctx);
const api = vm.runInContext('({ analyzePhone, normalizeOwnerPhone, cleanPhone })', ctx);

test('an owner abroad can type the number with the country code and no "+"', () => {
    // The production case: stored +966562913998, typed 966562913998.
    for (const typed of ['966562913998', '966 56 291 3998', '00966562913998', '+966562913998', '٠٠٩٦٦٥٦٢٩١٣٩٩٨']) {
        assert.equal(api.normalizeOwnerPhone(typed), '+966562913998', typed);
        assert.equal(api.analyzePhone(typed).e164, '+966562913998', typed);
    }
    assert.equal(api.normalizeOwnerPhone('96551763623'), '+96551763623');
    assert.equal(api.normalizeOwnerPhone('971501234567'), '+971501234567');
});

test('the WhatsApp link keeps the country code and drops nothing', () => {
    assert.equal(api.cleanPhone('+966562913998'), '966562913998');
    assert.equal(api.cleanPhone('966562913998'), '966562913998');
    assert.equal(api.cleanPhone('+96551763623'), '96551763623');
    assert.equal(api.cleanPhone('01012345678'), '201012345678');
});

test('every stored Egyptian shape still logs in exactly as before', () => {
    const same = {
        '01012345678': '+201012345678', '1012345678': '+201012345678', '201012345678': '+201012345678',
        '+201012345678': '+201012345678', '00201012345678': '+201012345678',
        // legacy shapes the strict reader calls odd: the lenient fallback keeps them working
        '01312345678': '+201312345678', '01912345678': '+201912345678', '+2001012345678': '+2001012345678',
        '+12345678': '+12345678'
    };
    for (const [typed, expected] of Object.entries(same)) {
        assert.equal(api.normalizeOwnerPhone(typed), expected, typed);
    }
});

test('a number without its country code is still refused, with a message that names the country code', () => {
    assert.equal(api.normalizeOwnerPhone('0562913998'), null, 'Saudi local form without 966');
    assert.equal(api.normalizeOwnerPhone('562913998'), null, '9 digits is too short to be a bare international number');
    assert.equal(api.analyzePhone('0562913998').ok, false);
    assert.match(api.analyzePhone('0562913998').reason, /noCountry/);
});
