// نافذة الإعدادات ممكن تتفتح قبل ما بيانات المبنى توصل، ووقتها الاسم بيظهر «عمارة بدون اسم»
// والهيدر بعد التحميل بيقول الاسم الصح. الاختبار ده بيقفل الثغرة دي.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'settings.js'), 'utf8');

function loadRefresh({ hidden, inputValue, buildingName }) {
    const start = source.indexOf('function refreshOpenSettingsSurfaces()');
    const end = source.indexOf('function renderSettingsWorkspaceSummary()');
    assert.ok(start > 0 && end > start, 'refreshOpenSettingsSurfaces is right above the workspace summary');

    const calls = { summary: 0, live: 0 };
    const nodes = {
        settingsModal: { id: 'settingsModal', classList: { contains: cls => (cls === 'hidden' ? hidden : false) } },
        settingsBuildingName: { id: 'settingsBuildingName', value: inputValue },
        settingsManagerPhone: { id: 'settingsManagerPhone', value: '' },
        settingsDefaultSub: { id: 'settingsDefaultSub', value: '' },
        settingsStartingBalance: { id: 'settingsStartingBalance', value: '' }
    };
    const sandbox = {
        document: { getElementById: id => nodes[id] || null },
        state: { buildingName, managerName: '', managerPhone: '', defaultSubscription: 0, startingBalance: 0 },
        renderSettingsWorkspaceSummary: () => { calls.summary += 1; },
        renderSettingsBuildingLive: () => { calls.live += 1; },
        String, Number, Array, Object, Math, JSON, console
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(source.slice(start, end) + '\nthis.__run = refreshOpenSettingsSurfaces;', sandbox);
    return { sandbox, nodes, calls };
}

test('an open settings modal picks up the building name once the data arrives', () => {
    const { sandbox, nodes, calls } = loadRefresh({ hidden: false, inputValue: '', buildingName: 'برج الهدي' });
    sandbox.__run();
    assert.equal(nodes.settingsBuildingName.value, 'برج الهدي');
    assert.equal(calls.summary, 1);
    assert.equal(calls.live, 1);
});

test('a closed settings modal is left alone', () => {
    const { sandbox, nodes, calls } = loadRefresh({ hidden: true, inputValue: '', buildingName: 'برج الهدي' });
    sandbox.__run();
    assert.equal(nodes.settingsBuildingName.value, '');
    assert.equal(calls.summary, 0);
    assert.equal(calls.live, 0);
});

test('a name the user already typed is never overwritten', () => {
    const { sandbox, nodes } = loadRefresh({ hidden: false, inputValue: 'عمارة النور', buildingName: 'برج الهدي' });
    sandbox.__run();
    assert.equal(nodes.settingsBuildingName.value, 'عمارة النور');
});

test('an empty building name keeps the field empty', () => {
    const { sandbox, nodes } = loadRefresh({ hidden: false, inputValue: '', buildingName: '' });
    sandbox.__run();
    assert.equal(nodes.settingsBuildingName.value, '');
});
