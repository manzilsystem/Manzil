const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const stateSource = read('js/state.js');

// A manager who never typed his name gets "مدير النظام" in buildings.manager_name, and that
// literal used to reach the printed page. Official paper must carry the person's name.
function loadName(managerName, profileName) {
    const start = stateSource.indexOf('const MANZIL_DEFAULT_MANAGER_NAMES');
    const end = stateSource.indexOf('function resolveUserTheme', start);
    assert.notEqual(start, -1, 'the default-name list must exist in state.js');
    const helpers = stateSource.slice(start, end);
    const sandbox = { state: { managerName }, currentProfileName: profileName, String, Array };
    vm.runInNewContext(helpers + '\n({ managerDisplayName })', sandbox, { filename: 'js/state.js' });
    return sandbox.managerDisplayName || vm.runInNewContext('managerDisplayName', sandbox);
}

test('the default name on the record never reaches the paper', () => {
    assert.equal(loadName('مدير النظام', 'محمد عادل')('—'), 'محمد عادل');
    assert.equal(loadName('مدير العمارة', 'محمد عادل')('—'), 'محمد عادل');
    assert.equal(loadName('', 'محمد عادل')('—'), 'محمد عادل');
    assert.equal(loadName(null, 'محمد عادل')('—'), 'محمد عادل');
    assert.equal(loadName(undefined, 'محمد عادل')('—'), 'محمد عادل');
});

test('a real name on the record wins over the account name', () => {
    assert.equal(loadName('أحمد', 'محمد عادل')('—'), 'أحمد');
    assert.equal(loadName('  أحمد  ', 'محمد عادل')('—'), 'أحمد');
});

test('with no account name the fallback is the record value, then the caller default', () => {
    assert.equal(loadName('مدير النظام', null)('—'), 'مدير النظام');
    assert.equal(loadName('', null)('—'), '—');
    assert.equal(loadName(null, '')(''), '');
});
