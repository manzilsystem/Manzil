// قسم «الأجهزة»: اسم الجهاز، آخر نشاط، وترتيب الصفوف، وإخراج جهاز واحد.
// الاختبارات بتشغّل js/devices.js نفسه في sandbox، مش بتقرا نص الملف.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/devices.js'), 'utf8');

const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1';
const IPAD_SAFARI = 'Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1';
const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const WINDOWS_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0';
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0';
const EDGE_FUNCTION = 'Deno/2.1.4 (variant; SupabaseEdgeRuntime/1.79.1; ref=musvcrkljccubwbcrtjs)';

const NOW = Date.parse('2026-12-17T12:00:00+02:00');

function loadDevices(extra = {}) {
    const calls = [];
    const sandbox = {
        toArabicDigits: value => String(value).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]),
        appNow: () => new Date(NOW),
        document: { getElementById: () => null },
        supabaseClient: {
            rpc: async (name, args) => {
                calls.push({ name, args });
                return extra.rpcResult ? extra.rpcResult(name, args) : { data: [], error: null };
            }
        },
        appConfirmRecord: extra.appConfirmRecord || (async () => true),
        toast: () => {},
        ...extra
    };
    sandbox.window = sandbox;
    const api = vm.runInNewContext(
        `${source}\n({ deviceLabel, deviceActivityLabel, deviceRowsForDisplay, deviceSummaryText, deviceCountText, revokeSettingsDevice, devicePlatformKey, deviceBrowserKey })`,
        sandbox,
        { filename: 'devices.js' }
    );
    return { api, calls };
}

test('device names say the platform and the browser in Arabic', () => {
    const { api } = loadDevices();
    assert.equal(api.deviceLabel(ANDROID_CHROME).title, 'أندرويد · كروم');
    assert.equal(api.deviceLabel(ANDROID_CHROME).kind, 'موبايل');
    assert.equal(api.deviceLabel(IPHONE_SAFARI).title, 'آيفون · سفاري');
    assert.equal(api.deviceLabel(IPAD_SAFARI).title, 'آيباد · سفاري');
    assert.equal(api.deviceLabel(IPAD_SAFARI).kind, 'تابلت');
    assert.equal(api.deviceLabel(WINDOWS_CHROME).title, 'ويندوز · كروم');
    assert.equal(api.deviceLabel(WINDOWS_CHROME).kind, 'كمبيوتر');
    // إيدج بيكتب Chrome وSafari في نفس الـUA: الاسم لازم يبقى إيدج.
    assert.equal(api.deviceLabel(WINDOWS_EDGE).title, 'ويندوز · إيدج');
    assert.equal(api.deviceLabel(MAC_FIREFOX).title, 'ماك · فايرفوكس');
    // جلسة اتسجلت من غير user-agent حقيقي: ما نألّفش جهاز.
    assert.equal(api.deviceLabel(EDGE_FUNCTION).title, 'جهاز غير معروف');
    assert.equal(api.deviceLabel('').title, 'جهاز غير معروف');
    assert.equal(api.deviceLabel('').kind, 'جهاز');
    assert.equal(api.deviceLabel(null).title, 'جهاز غير معروف');
});

test('last activity reads as Arabic time, not a raw timestamp', () => {
    const { api } = loadDevices();
    assert.equal(api.deviceActivityLabel('2026-12-17T09:59:40Z', NOW), 'دلوقتي');
    assert.equal(api.deviceActivityLabel('2026-12-17T09:55:00Z', NOW), 'من ٥ دقايق');
    assert.equal(api.deviceActivityLabel('2026-12-17T09:58:00Z', NOW), 'من دقيقتين');
    assert.equal(api.deviceActivityLabel('2026-12-17T09:00:00Z', NOW), 'من ساعة');
    assert.equal(api.deviceActivityLabel('2026-12-17T07:00:00Z', NOW), 'من ٣ ساعات');
    assert.equal(api.deviceActivityLabel('2026-12-16T09:00:00Z', NOW), 'امبارح');
    assert.equal(api.deviceActivityLabel('2026-12-12T09:00:00Z', NOW), 'من ٥ أيام');
    assert.match(api.deviceActivityLabel('2026-10-01T09:00:00Z', NOW), /^١ أكتوبر ٢٠٢٦$/);
    assert.equal(api.deviceActivityLabel('not a date', NOW), 'غير معروف');
});

test('the current device sorts first and the others follow newest activity first', () => {
    const { api } = loadDevices();
    const rows = api.deviceRowsForDisplay([
        { device_key: 'a'.repeat(64), user_agent: WINDOWS_CHROME, session_count: 3, last_active_at: '2026-12-17T07:00:00Z', is_current: false },
        { device_key: 'b'.repeat(64), user_agent: ANDROID_CHROME, session_count: 1, last_active_at: '2026-12-10T08:00:00Z', is_current: true },
        { device_key: 'c'.repeat(64), user_agent: IPHONE_SAFARI, session_count: 2, last_active_at: '2026-12-17T09:00:00Z', is_current: false }
    ], NOW);
    assert.equal(JSON.stringify(rows.map(row => row.title)), JSON.stringify(['أندرويد · كروم', 'آيفون · سفاري', 'ويندوز · كروم']));
    assert.equal(rows[0].current, true);
    assert.equal(rows[0].kind, 'موبايل');
    assert.equal(rows[2].sessions, 3);
    assert.equal(rows[2].activity, 'من ٣ ساعات');
    // صفوف ناقصة أو غلط من السيرفر ما تكسرش الشاشة.
    assert.equal(api.deviceRowsForDisplay([null, {}, { device_key: 5 }], NOW).length, 0);
    assert.equal(api.deviceRowsForDisplay(null, NOW).length, 0);
});

test('the row summary shows activity and the session count only when it is more than one', () => {
    const { api } = loadDevices();
    assert.equal(api.deviceSummaryText({ activity: 'من ساعتين', sessions: 1 }), 'آخر نشاط: من ساعتين');
    assert.equal(api.deviceSummaryText({ activity: 'من ساعتين', sessions: 4 }), 'آخر نشاط: من ساعتين · ٤ جلسات');
});

test('revoking a device asks for confirmation first and sends the device key', async () => {
    const { api, calls } = loadDevices({ rpcResult: () => ({ data: 2, error: null }) });
    const confirmed = [];
    const withConfirm = loadDevices({
        rpcResult: () => ({ data: 2, error: null }),
        appConfirmRecord: async options => { confirmed.push(options); return true; }
    });
    assert.equal(await withConfirm.api.revokeSettingsDevice('f'.repeat(64), 'ويندوز · كروم'), true);
    assert.equal(confirmed.length, 1);
    assert.equal(confirmed[0].title, 'إخراج الجهاز');
    assert.match(confirmed[0].message, /ويندوز · كروم/);
    assert.equal(withConfirm.calls[0].name, 'revoke_login_device');
    // الكائن جاي من sandbox تاني، فالمقارنة بالنص مش بالمرجع.
    assert.equal(JSON.stringify(withConfirm.calls[0].args), JSON.stringify({ p_device_key: 'f'.repeat(64) }));

    // مفتاح غلط: مفيش تأكيد ومفيش نداء للسيرفر.
    const bad = loadDevices({ appConfirmRecord: async () => { throw new Error('must not ask'); } });
    assert.equal(await bad.api.revokeSettingsDevice('not-a-key', 'جهاز'), false);
    assert.equal(bad.calls.length, 0);
    assert.equal(calls.length, 0);
    assert.equal(api.deviceLabel(ANDROID_CHROME).title, 'أندرويد · كروم');
});

test('cancelling the confirmation keeps the device signed in', async () => {
    const { api, calls } = loadDevices({ appConfirmRecord: async () => false });
    assert.equal(await api.revokeSettingsDevice('f'.repeat(64), 'آيفون · سفاري'), false);
    assert.equal(calls.length, 0);
});

test('a device that is already gone reports zero instead of pretending it revoked something', async () => {
    const { api } = loadDevices({ rpcResult: () => ({ data: 0, error: null }) });
    assert.equal(await api.revokeSettingsDevice('f'.repeat(64), 'آيفون · سفاري'), false);
});

test('a server error is reported, not swallowed', async () => {
    const { api } = loadDevices({ rpcResult: () => ({ data: null, error: { message: 'permission denied' } }) });
    assert.equal(await api.revokeSettingsDevice('f'.repeat(64), 'آيفون · سفاري'), false);
});

// --- رسم الصفوف: الجهاز الحالي مالوش زر طرد ---------------------------------
function fakeElement(tag) {
    const node = {
        tagName: tag,
        className: '',
        textContent: '',
        children: [],
        dataset: {},
        attributes: {},
        listeners: {},
        appendChild(child) { this.children.push(child); return child; },
        append(...items) { items.forEach(item => this.children.push(item)); },
        setAttribute(name, value) { this.attributes[name] = String(value); },
        addEventListener(name, handler) { this.listeners[name] = handler; },
        set innerHTML(value) { this.children = []; },
        get innerHTML() { return ''; },
        querySelectorAll(selector) { return collect(this).filter(node => matches(node, selector)); }
    };
    return node;
}

function collect(node) {
    return node.children.flatMap(child => [child, ...collect(child)]);
}

function matches(node, selector) {
    const classes = selector.replace(/^\./, '').split('.');
    return classes.every(name => String(node.className || '').split(' ').includes(name));
}

test('the current device is marked and has no revoke button, and other devices have one', () => {
    const host = fakeElement('div');
    const chip = fakeElement('span');
    const sandbox = {
        toArabicDigits: value => String(value).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]),
        appNow: () => new Date(NOW),
        document: {
            createElement: fakeElement,
            getElementById: id => (id === 'settingsDevicesList' ? host : id === 'settingsDevicesCountChip' ? chip : null)
        },
        supabaseClient: { rpc: async () => ({ data: [], error: null }) },
        appConfirmRecord: async () => false,
        toast: () => {}
    };
    sandbox.window = sandbox;
    vm.runInNewContext(`${source}\n({ renderSettingsDevices })`, sandbox, { filename: 'devices.js' })
        .renderSettingsDevices([
            { device_key: 'a'.repeat(64), user_agent: ANDROID_CHROME, session_count: 1, last_active_at: '2026-12-17T09:58:00Z', is_current: true },
            { device_key: 'b'.repeat(64), user_agent: WINDOWS_CHROME, session_count: 2, last_active_at: '2026-12-17T07:00:00Z', is_current: false }
        ]);

    const rows = host.children;
    assert.equal(rows.length, 2);
    assert.equal(rows[0].dataset.deviceKey, 'a'.repeat(64));
    assert.equal(rows[0].querySelectorAll('.settings-device-revoke').length, 0, 'current device must not offer revoke');
    assert.equal(rows[0].querySelectorAll('.settings-device-note').length, 1, 'current device explains the lock button instead');
    const currentBadge = rows[0].querySelectorAll('.settings-device-badge');
    assert.equal(currentBadge.length, 1);
    assert.equal(currentBadge[0].textContent, 'الجهاز ده');
    assert.equal(rows[1].querySelectorAll('.settings-device-revoke').length, 1);
    assert.equal(rows[1].querySelectorAll('.settings-device-revoke')[0].dataset.deviceKey, 'b'.repeat(64));
    assert.equal(chip.textContent, 'جهازين');
});

test('an empty list says so instead of showing a blank area', () => {
    const host = fakeElement('div');
    const chip = fakeElement('span');
    const sandbox = {
        toArabicDigits: value => String(value),
        appNow: () => new Date(NOW),
        document: {
            createElement: fakeElement,
            getElementById: id => (id === 'settingsDevicesList' ? host : id === 'settingsDevicesCountChip' ? chip : null)
        },
        supabaseClient: { rpc: async () => ({ data: [], error: null }) },
        appConfirmRecord: async () => false,
        toast: () => {}
    };
    sandbox.window = sandbox;
    vm.runInNewContext(`${source}\n({ renderSettingsDevices })`, sandbox, { filename: 'devices.js' }).renderSettingsDevices([]);
    assert.equal(chip.textContent, 'مفيش أجهزة');
    assert.match(host.children[0].textContent, /مفيش جلسات مفتوحة/);
});
