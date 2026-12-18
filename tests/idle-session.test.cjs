const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');

// قفل الجلسة عند الخمول: بنستخرج الدوال الحقيقية من js/supabase.js ونشغّلها في
// عملية منفصلة بـlocalStorage ومؤقتات وهمية، عشان نتأكد إن القفل بيحصل بعد الحد
// وإن النشاط بيرجّع العدّاد، وإن القفل بيبعت خروج كامل للسيرفر.
const supabase = fs.readFileSync(path.join(__dirname, '..', 'js', 'supabase.js'), 'utf8');
const start = supabase.indexOf('const IDLE_LIMIT_MS');
const end = supabase.indexOf('async function openAuthenticatedApp()');
assert.ok(start > 0 && end > start, 'idle-session helpers found in js/supabase.js');
const idleSource = supabase.slice(start, end);

function run() {
    const code = `
        let activeSession = { access_token: 'probe' };
        let lockSignOutPending = false;
        let authLoading = false;
        const SESSION_AGE_KEY = 'manzil.sessionStartedAt';
        const store = Object.create(null);
        const localStorage = {
            getItem: k => (k in store ? store[k] : null),
            setItem: (k, v) => { store[k] = String(v); },
            removeItem: k => { delete store[k]; },
            get length() { return Object.keys(store).length; },
            key: i => Object.keys(store)[i] ?? null,
        };
        const events = [];
        const document = {
            visibilityState: 'visible',
            addEventListener: name => events.push('add:' + name),
            removeEventListener: name => events.push('remove:' + name),
        };
        const timers = [];
        function setInterval(fn, ms) { timers.push(ms); return timers.length; }
        function clearInterval() {}
        const calls = [];
        function toast(msg, type, action) { calls.push({ kind: 'toast', msg, type, hasAction: Boolean(action && action.label) }); }
        function setAuthModal(visible, message) { calls.push({ kind: 'modal', visible, message: message || '' }); }
        function clearAuthenticatedState() { calls.push({ kind: 'clear' }); }
        async function signOutEverywhere() { calls.push({ kind: 'signout' }); return null; }
        async function signOutThisDevice() { calls.push({ kind: 'signout-local' }); return null; }

        ${idleSource}

        (async () => {
            const out = {};
            // كاش بيانات عمارة + تفضيلات جهاز، عشان نتأكد اللي بيتشال واللي بيفضل.
            store['manzil_apartments_b1'] = '{"apartments":22}';
            store['manzil_cashbox_b1'] = '{"total":34100}';
            store['manzil.backup-console.v1.b1'] = '{"backups":1}';
            store['manzil-assistant-context'] = '{"building":"b1"}';
            store['manzil.theme'] = 'dark';
            store['manzil_printPaper'] = 'a4';
            out.freshExpired = idleExpired();
            out.freshElapsed = idleElapsedMs();

            store[IDLE_ACTIVITY_KEY] = String(Date.now() - 31 * 60 * 1000);
            out.expired31 = idleExpired();
            out.elapsedMinutes = Math.round(idleElapsedMs() / 60000);

            store[IDLE_ACTIVITY_KEY] = String(Date.now() - 26 * 60 * 1000);
            await checkIdleSession();
            await checkIdleSession();
            out.warnCount = calls.filter(c => c.kind === 'toast').length;
            out.warnHasAction = calls.some(c => c.kind === 'toast' && c.hasAction);
            out.lockedAfterWarn = calls.some(c => c.kind === 'clear');

            recordIdleActivity(true);
            out.elapsedAfterActivity = Math.round(idleElapsedMs() / 1000);

            store[IDLE_ACTIVITY_KEY] = String(Date.now() - 31 * 60 * 1000);
            await checkIdleSession();
            out.clearedState = calls.some(c => c.kind === 'clear');
            out.signedOut = calls.some(c => c.kind === 'signout' || c.kind === 'signout-local');
            out.lockMessage = (calls.filter(c => c.kind === 'modal').pop() || {}).message || '';
            out.activityKeyRemoved = !(IDLE_ACTIVITY_KEY in store);
            out.sessionAgeKeyRemoved = !(SESSION_AGE_KEY in store);

            out.buildingCachesRemoved = !('manzil_apartments_b1' in store)
                && !('manzil_cashbox_b1' in store)
                && !('manzil.backup-console.v1.b1' in store)
                && !('manzil-assistant-context' in store);
            out.devicePrefsKept = store['manzil.theme'] === 'dark' && store['manzil_printPaper'] === 'a4';

            // (أ) مسار القفل لازم يمسح جلسة التاب ده بس، مش كل أجهزة الحساب.
            store[IDLE_ACTIVITY_KEY] = String(Date.now() - 31 * 60 * 1000);
            calls.length = 0;
            await checkIdleSession();
            out.lockUsedLocalScope = calls.some(c => c.kind === 'signout-local');
            out.lockUsedGlobalScope = calls.some(c => c.kind === 'signout');

            // (ب) تاب مخفي: مفيش خمول ومفيش قفل، حتى لو الوقت عدّى المهلة.
            document.visibilityState = 'hidden';
            store[IDLE_ACTIVITY_KEY] = String(Date.now() - 31 * 60 * 1000);
            calls.length = 0;
            out.hiddenCheckResult = await checkIdleSession();
            out.hiddenCleared = calls.some(c => c.kind === 'clear');
            out.hiddenSignedOut = calls.some(c => c.kind === 'signout-local' || c.kind === 'signout');
            document.visibilityState = 'visible';

            // (ج) رجوع للتاب بعد غياب أطول من المهلة: تحذير ٥ دقايق بزرار، مش قفل فوري.
            store[IDLE_ACTIVITY_KEY] = String(Date.now() - 31 * 60 * 1000);
            calls.length = 0;
            await onIdleVisibilityChange();
            out.returnWarnCount = calls.filter(c => c.kind === 'toast').length;
            out.returnWarnHasAction = calls.some(c => c.kind === 'toast' && c.hasAction);
            out.returnLocked = calls.some(c => c.kind === 'clear');
            out.returnElapsedMinutes = Math.round(idleElapsedMs() / 60000);

            startIdleWatch();
            out.registeredPointer = events.filter(e => e === 'add:pointerdown').length;
            out.registeredVisibility = events.filter(e => e === 'add:visibilitychange').length;
            out.intervalMs = timers[timers.length - 1];
            stopIdleWatch();
            out.removedPointer = events.filter(e => e === 'remove:pointerdown').length;
            out.removedVisibility = events.filter(e => e === 'remove:visibilitychange').length;
            console.log(JSON.stringify(out));
        })();
    `;
    return JSON.parse(execFileSync(process.execPath, ['-e', code], { encoding: 'utf8' }).trim());
}

const result = run();

test('جلسة جديدة مش بتتقفل', () => {
    assert.equal(result.freshExpired, false);
    // أول نداء بيسجّل وقت النشاط ويرجّع صفر؛ النداء اللي بعده بيقيس الفرق، والفرق ده
    // ممكن يطلع ١ms على رَنة بطيئة. المهم إن الجلسة لسه مش خاملة، مش إن الفرق صفر بالظبط.
    assert.ok(result.freshElapsed < 1000, `elapsed must be under a second, got ${result.freshElapsed}ms`);
});

test('الجلسة بتتقفل بعد ٣٠ دقيقة خمول', () => {
    assert.equal(result.expired31, true);
    assert.equal(result.elapsedMinutes, 31);
    assert.equal(result.clearedState, true);
    assert.equal(result.signedOut, true, 'القفل لازم يعمل خروج على السيرفر');
    assert.match(result.lockMessage, /٣٠ دقيقة/);
    assert.equal(result.activityKeyRemoved, true);
    assert.equal(result.sessionAgeKeyRemoved, true);
});

test('قفل الخمول بيمسح جلسة التاب ده بس، والخروج اليدوي هو اللي بيفضل global', () => {
    assert.equal(result.lockUsedLocalScope, true, 'قفل الخمول لازم يستخدم signOutThisDevice (scope: local)');
    assert.equal(result.lockUsedGlobalScope, false, 'قفل الخمول مايصحّش يطلّع باقي أجهزة الحساب');
    assert.match(supabase, /async function signOutEverywhere\(\)[\s\S]{0,200}scope: 'global'/,
        'الخروج اليدوي بيفضل global');
});

test('التاب المخفي مايتحسبش خمول ومايتقفلش', () => {
    assert.equal(result.hiddenCheckResult, false, 'الفحص والتاب مخفي مايقفلش الجلسة');
    assert.equal(result.hiddenCleared, false);
    assert.equal(result.hiddenSignedOut, false);
});

test('الرجوع للتاب بعد غياب أطول من المهلة بيبدأ بتحذير ٥ دقايق مش قفل فوري', () => {
    assert.equal(result.returnLocked, false, 'مايتقفلش فورًا أول ما المستخدم يرجع');
    assert.equal(result.returnWarnCount, 1, 'تحذير واحد');
    assert.equal(result.returnWarnHasAction, true, 'التحذير لازم يكون فيه زرار «أنا موجود»');
    assert.equal(result.returnElapsedMinutes, 25, 'نافذة التحذير ٥ دقايق تبدأ من لحظة الرجوع');
});

test('قفل الجلسة بيمسح كاش بيانات العمارة ويسيب تفضيلات الجهاز', () => {
    assert.equal(result.buildingCachesRemoved, true, 'كاش التقارير/الخزنة/النسخ/المساعد لازم يختفي بعد القفل');
    assert.equal(result.devicePrefsKept, true, 'تفضيلات الجهاز (ثيم/ورق طباعة) لازم تفضل');
});

test('تحذير قبل القفل مرة واحدة بس من غير قفل', () => {
    assert.equal(result.warnCount, 1);
    assert.equal(result.warnHasAction, true);
    assert.equal(result.lockedAfterWarn, false);
});

test('أي نشاط بيرجّع عدّاد الخمول', () => {
    assert.ok(result.elapsedAfterActivity <= 1, `elapsed=${result.elapsedAfterActivity}`);
});

test('مراقب الخمول بيتسجل ويتشال', () => {
    assert.equal(result.registeredPointer, 1);
    assert.equal(result.registeredVisibility, 1);
    assert.equal(result.intervalMs, 60000);
    assert.ok(result.removedPointer >= 1, `removedPointer=${result.removedPointer}`);
    assert.ok(result.removedVisibility >= 1, `removedVisibility=${result.removedVisibility}`);
});
