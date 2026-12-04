// The settings live panel must show a real zero instead of the "—" placeholder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'settings.js'), 'utf8');

function loadLivePanel() {
    const start = source.indexOf('function renderSettingsBuildingLive()');
    const end = source.indexOf('function renderBuildingLayoutPreview()');
    assert.ok(start > 0 && end > start, 'the live panel builder is where the money helper lives');
    const nodes = {};
    const node = id => (nodes[id] = nodes[id] || { id, value: '', textContent: '' });
    const sandbox = {
        ...digitHelpers,
        document: { getElementById: id => node(id) },
        state: { defaultSubscription: 0, startingBalance: 0, buildingName: 'عمارة', managerName: 'مدير', floorCount: 0, apartmentsPerFloor: 0 },
        String, Number, Array, Object, Math, JSON, console
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(source.slice(start, end) + '\nthis.__run = renderSettingsBuildingLive;', sandbox);
    return { sandbox, nodes };
}

test('the live settings panel shows zero for an empty default subscription and starting balance', () => {
    const { sandbox, nodes } = loadLivePanel();
    sandbox.__run();
    assert.equal(nodes.settingsLiveSubscription.textContent, '0 ج.م');
    assert.equal(nodes.settingsLiveBalance.textContent, '0 ج.م');
});

test('the live settings panel keeps the dash when there is no value at all', () => {
    const { sandbox, nodes } = loadLivePanel();
    sandbox.state.defaultSubscription = undefined;
    sandbox.state.startingBalance = undefined;
    sandbox.__run();
    assert.equal(nodes.settingsLiveSubscription.textContent, '—');
    assert.equal(nodes.settingsLiveBalance.textContent, '—');
});
