// قسم «الأجهزة» في الإعدادات: القائمة، الجهاز الحالي، وإخراج جهاز واحد.
//
// الشاشة بتتكلم مع قاعدة البيانات عن طريق دالتين (my_login_devices و
// revoke_login_device). الاختبار بيعترض النداءين على مستوى الشبكة ويرجّع صفوف
// ثابتة، فالمسار الحقيقي (الواجهة ← supabase-js ← REST) هو اللي بيتجرب.
const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

const DEVICE_KEYS = {
    current: 'a'.repeat(64),
    other: 'b'.repeat(64)
};

const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    'content-type': 'application/json'
};

// الصفوف بتتبني من ساعة الصفحة نفسها (متجمّدة في helpers.js) مش من وقت الـrunner،
// عشان «من ٣ ساعات» تفضل صح على أي ماكينة وأي توقيت.
async function deviceRowsFromPageClock(page) {
    const now = await page.evaluate(() => Date.now());
    return [
        {
            device_key: DEVICE_KEYS.current,
            user_agent: ANDROID_CHROME,
            session_count: 1,
            first_seen_at: new Date(now - 26 * 3600_000).toISOString(),
            last_active_at: new Date(now - 30_000).toISOString(),
            is_current: true
        },
        {
            device_key: DEVICE_KEYS.other,
            user_agent: WINDOWS_CHROME,
            session_count: 3,
            first_seen_at: new Date(now - 9 * 24 * 3600_000).toISOString(),
            last_active_at: new Date(now - 3 * 3600_000).toISOString(),
            is_current: false
        }
    ];
}

/**
 * بيعترض نداءات القسم. revoke يسجل الأجسام المرسلة ويرجّع عدد الجلسات المقفولة،
 * والقائمة بعد الحذف بتبقى من غير الجهاز المطرود.
 */
async function stubDevices(page, options = {}) {
    const state = { listCalls: 0, revokeBodies: [], rows: options.rows };
    await page.route('**/rest/v1/rpc/my_login_devices', async route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
        state.listCalls += 1;
        if (options.listFails) {
            return route.fulfill({ status: 500, headers: CORS, body: JSON.stringify({ message: 'boom' }) });
        }
        return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(state.rows) });
    });
    await page.route('**/rest/v1/rpc/revoke_login_device', async route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
        const body = route.request().postDataJSON();
        state.revokeBodies.push(body);
        state.rows = state.rows.filter(row => row.device_key !== body.p_device_key);
        return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(1) });
    });
    return state;
}

async function openSettings(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openSettingsModal === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        window.openSettingsModal();
    });
    await expect(page.locator('#settingsModal')).toBeVisible();
}

async function openDevices(page, options = {}) {
    await openSettings(page);
    const rows = options.rows || await deviceRowsFromPageClock(page);
    const state = await stubDevices(page, { ...options, rows });
    if (page.viewportSize().width >= 901) {
        await page.locator('.settings-nav-item[data-settings-nav="devices"]').click();
    } else {
        await page.locator('#settings-tab-devices').click();
    }
    await expect(page.locator('#settings-panel-devices')).toBeVisible();
    return state;
}

test('the devices section lists every signed-in device and marks the current one', async ({ page }) => {
    await openDevices(page);

    await expect(page.locator('#settingsCurrentSectionTitle')).toHaveText('الأجهزة');
    const rows = page.locator('#settingsDevicesList .settings-device');
    await expect(rows).toHaveCount(2);

    const current = page.locator('#settingsDevicesList .settings-device.is-current');
    await expect(current).toHaveCount(1);
    await expect(current.locator('.settings-device-name')).toHaveText('أندرويد · كروم');
    await expect(current.locator('.settings-device-badge')).toHaveText('الجهاز ده');
    await expect(current.locator('.settings-device-revoke')).toHaveCount(0);
    await expect(current.locator('.settings-device-note')).toContainText('قفل الجلسة');

    const other = page.locator(`#settingsDevicesList .settings-device[data-device-key="${DEVICE_KEYS.other}"]`);
    await expect(other.locator('.settings-device-name')).toHaveText('ويندوز · كروم');
    await expect(other.locator('.settings-device-summary')).toContainText('آخر نشاط: من ٣ ساعات');
    await expect(other.locator('.settings-device-summary')).toContainText('٣ جلسات');
    await expect(other.locator('.settings-device-revoke')).toHaveText('اطرد الجهاز ده');

    await expect(page.locator('#settingsDevicesCountChip')).toHaveText('جهازين');
    // القسم مالوش حقول بتتحفظ: زر الحفظ مش بيظهر فيه.
    await expect(page.locator('#settingsSaveButton')).toBeHidden();
});

test('revoking a device asks for confirmation and only then closes that session', async ({ page }) => {
    const state = await openDevices(page);

    await page.locator(`#settingsDevicesList .settings-device[data-device-key="${DEVICE_KEYS.other}"] .settings-device-revoke`).click();

    // النافذة المنسقة بتاعة التطبيق، مش confirm() بتاع المتصفح.
    const confirm = page.locator('#appConfirmModal');
    await expect(confirm).toBeVisible();
    await expect(page.locator('#appConfirmTitle')).toHaveText('إخراج الجهاز');
    await expect(page.locator('#appConfirmMessage')).toContainText('ويندوز · كروم');
    await expect(page.locator('#appConfirmSubmit')).toHaveText('اطرد الجهاز');
    expect(state.revokeBodies).toHaveLength(0);

    await page.locator('#appConfirmSubmit').click();

    await expect(confirm).toBeHidden();
    await expect.poll(() => state.revokeBodies.length).toBe(1);
    expect(state.revokeBodies[0]).toEqual({ p_device_key: DEVICE_KEYS.other });
    await expect(page.locator('#settingsDevicesList .settings-device')).toHaveCount(1);
    await expect(page.locator('#settingsDevicesCountChip')).toHaveText('جهاز واحد');
    await expect(page.locator('#settingsDevicesNote')).toContainText('اتقفلت الجلسة على «ويندوز · كروم»');
});

test('cancelling the confirmation leaves every session alone', async ({ page }) => {
    const state = await openDevices(page);

    await page.locator(`#settingsDevicesList .settings-device[data-device-key="${DEVICE_KEYS.other}"] .settings-device-revoke`).click();
    await expect(page.locator('#appConfirmModal')).toBeVisible();
    await page.locator('#appConfirmModal .ds-modal__close').click();
    await expect(page.locator('#appConfirmModal')).toBeHidden();

    expect(state.revokeBodies).toHaveLength(0);
    await expect(page.locator('#settingsDevicesList .settings-device')).toHaveCount(2);
});

test('a failing list shows an Arabic error with a retry control instead of an empty section', async ({ page }) => {
    await openDevices(page, { listFails: true });

    await expect(page.locator('#settingsDevicesList .settings-device-error')).toBeVisible();
    await expect(page.locator('#settingsDevicesCountChip')).toHaveText('مش متاح دلوقتي');
    await expect(page.locator('#settingsDevicesRefresh')).toBeVisible();
});

test('the devices section fits a phone without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openDevices(page);

    const metrics = await page.evaluate(() => {
        const row = document.querySelector('#settingsDevicesList .settings-device:not(.is-current)');
        const button = row.querySelector('.settings-device-revoke');
        const rowBox = row.getBoundingClientRect();
        const buttonBox = button.getBoundingClientRect();
        return {
            documentWidth: document.documentElement.scrollWidth,
            viewport: window.innerWidth,
            rowLeft: rowBox.left,
            rowRight: rowBox.right,
            buttonWidth: buttonBox.width,
            rowWidth: rowBox.width,
            buttonBottom: buttonBox.bottom,
            rowBottom: rowBox.bottom
        };
    });
    expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewport + 1);
    expect(metrics.rowLeft).toBeGreaterThanOrEqual(-1);
    expect(metrics.rowRight).toBeLessThanOrEqual(metrics.viewport + 1);
    // على الموبايل زر الطرد بياخد عرض الصف، مش مضغوط جنب الاسم.
    expect(metrics.buttonWidth).toBeGreaterThan(metrics.rowWidth * 0.8);
    expect(metrics.buttonBottom).toBeLessThanOrEqual(metrics.rowBottom + 1);
});
