const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('شيب عدد الإشعارات غير المقروءة بيختفي على صفر، والعنوان نفسه بيفتح اللوحة', () => {
    const access = read('js/access.js');
    // على صفر: مفيش شيب خالص ومفيش بديل نصي مكانه
    assert.doesNotMatch(access, /'كل الإشعارات مقروءة'[\s\S]{0,80}ow-strip-count/,
        '«كل الإشعارات مقروءة» مايظهرش جوه الشيب');
    assert.match(access, /const notificationTrigger = unreadNotifications\.length[\s\S]{0,240}ow-strip-count has-unread/,
        'الشيب بيرجع بس لما فيه غير مقروء');
    // العنوان نفسه بيبقى الزرار، عشان اختفاء الشيب ما يقفلش باب الإشعارات المقروءة
    assert.match(access, /id="ownerNotificationsTitle" class="ow-strip-title ow-strip-title--btn"/,
        'العنوان زرار في حالة الصفر');
    assert.match(access, /const notifToggleAttrs = `aria-expanded=/,
        'نفس خصائص الفتح على العنوان والشيب');
    assert.match(read('css/style.css'), /\.ow-strip-title--btn \{[^}]*background: transparent/,
        'العنوان الزرار شكله زي العنوان بالظبط');
});
