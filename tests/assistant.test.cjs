const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const assistantSource = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const supabaseSource = fs.readFileSync(path.join(root, 'js', 'supabase.js'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const crudSource = fs.readFileSync(path.join(root, 'js', 'crud.js'), 'utf8');
const assistantEvaluation = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'fixtures', 'assistant-query-evaluation.json'), 'utf8'));
const NOW = new Date(2026, 10, 15, 12, 0, 0);

const RESIDENTS = [
    { id: 'r1', name: 'أحمد علي', apartmentNumber: '3', monthlyAmount: 100, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'r2', name: 'سارة حسن', apartmentNumber: '7', monthlyAmount: 200, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' }
];

const INCOME = [
    { id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-03T10:00:00.000Z' },
    { id: 'i2', residentId: 'r2', month: 'نوفمبر 2026', amount: 50, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-04T10:00:00.000Z' },
    { id: 'i3', residentId: 'r1', month: 'نوفمبر 2026', amount: 40, purposeCode: 'development', cashAccountCode: 'development', paymentMethod: 'instapay', date: '2026-11-05T10:00:00.000Z' },
    { id: 'i4', residentId: 'r2', month: 'أكتوبر 2026', amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-10-04T10:00:00.000Z' }
];

const EXPENSES = [
    { id: 'e1', month: 'نوفمبر 2026', title: 'نظافة', amount: 60, category: 'نظافة', cashAccountCode: 'main', date: '2026-11-04T10:00:00.000Z' },
    { id: 'e2', month: 'نوفمبر 2026', title: 'كهرباء', amount: 40, category: 'كهرباء', cashAccountCode: 'main', date: '2026-11-05T10:00:00.000Z' },
    { id: 'e3', month: 'أكتوبر 2026', title: 'صيانة أسانسير', amount: 25, category: 'صيانة أسانسير', cashAccountCode: 'main', date: '2026-10-05T10:00:00.000Z' }
];

const ADJUSTMENTS = [
    { id: 'a1', residentId: 'r2', kind: 'waiver', effectiveMonth: '2026-11-01', amount: 30, reason: 'ظرف طارئ' },
    { id: 'a2', residentId: 'r1', kind: 'discount', effectiveMonth: '2026-10-01', amount: 10, reason: 'خصم أخوة' }
];

const NOTICES = [
    { id: 'n1', text: 'صيانة الأسانسير يوم الخميس', date: '2026-10-20T09:00:00.000Z' },
    { id: 'n2', text: 'قراءة العدادات الأسبوع الجاي', date: '2026-11-10T09:00:00.000Z' }
];

const OWNER_NOTIFICATIONS = [
    { id: 'on1', title: 'إيصال جديد', body: 'تم تسجيل دفعة نوفمبر', readAt: '2026-11-05T08:00:00.000Z', createdAt: '2026-11-04T08:00:00.000Z' },
    { id: 'on2', title: 'تذكير بالاشتراك', body: 'الموعد آخر الشهر', readAt: null, createdAt: '2026-11-12T08:00:00.000Z' }
];

const PAYMENT_SETTINGS = {
    cash: { enabled: true },
    wallet: { enabled: false, provider: 'فودافون كاش', accountName: 'مدير', number: '01000000000' },
    instapay: { enabled: true, accountName: 'منزل للعمارات', address: 'MANZIL.INSTA' },
    bank_transfer: { enabled: true, bankName: 'البنك الأهلي', accountName: 'منزل', iban: 'EG0000000000000000000000000' }
};

function createStorageStub() {
    const map = new Map();
    return {
        map,
        getItem: key => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => { map.set(key, String(value)); },
        removeItem: key => { map.delete(key); }
    };
}

function createHarness(seed = true, identity = {}, options = {}) {
    const sessionStorage = createStorageStub();
    const sandbox = {
        toArabicDigits: value => String(value ?? '').replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]),
        console,
        Date,
        setTimeout,
        clearTimeout,
        document: {
            getElementById: () => null,
            querySelector: () => null,
            addEventListener() {},
            body: { classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {} }
        },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        sessionStorage,
        crypto: { randomUUID: () => 'test-id' },
        requestAnimationFrame: callback => callback(),
        currentUserRole: 'manager',
        activeBuildingId: 'building-1'
    };
    // Optional hook so a test can swap in spies (e.g. network stubs) before the
    // sources load, without the harness having to know about them.
    if (typeof options.instrument === 'function') options.instrument(sandbox);
    const context = vm.createContext(sandbox);
    vm.runInContext(stateSource, context, { filename: 'js/state.js' });
    vm.runInContext(assistantSource, context, { filename: 'js/assistant.js' });
    vm.runInContext(`
        currentUserRole = ${JSON.stringify(identity.role || 'manager')};
        currentProfileName = ${JSON.stringify(identity.profileName === undefined ? null : identity.profileName)};
        currentResidentId = ${JSON.stringify(identity.residentId === undefined ? null : identity.residentId)};
    `, context);
    if (identity.ownerScoped) {
        vm.runInContext(`
            state.buildingName = 'عمارة النور';
            state.managerName = 'أ. محمد';
            state.managerPhone = '01000000000';
            state.defaultSubscription = 100;
            state.floorCount = 5;
            state.apartmentsPerFloor = 4;
            state.subscriptionDueDay = 5;
            state.subscriptionGraceDays = 3;
            state.paymentSettings = ${JSON.stringify(PAYMENT_SETTINGS)};
            state.residents = ${JSON.stringify(RESIDENTS.slice(0, 1))};
            state.income = ${JSON.stringify(INCOME.filter(item => item.residentId === 'r1'))};
            state.expenses = [];
            state.adjustments = ${JSON.stringify(ADJUSTMENTS.filter(item => item.residentId === 'r1'))};
            state.notices = ${JSON.stringify(NOTICES)};
            state.ownerNotifications = ${JSON.stringify(OWNER_NOTIFICATIONS)};
            state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
        `, context);
    } else if (seed) {
        vm.runInContext(`
            state.buildingName = 'عمارة النور';
            state.managerName = 'أ. محمد';
            state.defaultSubscription = 100;
            state.floorCount = 5;
            state.apartmentsPerFloor = 4;
            state.startingBalance = 500;
            state.cashAccountBalances = { main: 1200, development: 300, emergency: 50 };
            state.residents = ${JSON.stringify(RESIDENTS)};
            state.income = ${JSON.stringify(INCOME)};
            state.expenses = ${JSON.stringify(EXPENSES)};
            state.adjustments = ${JSON.stringify(ADJUSTMENTS)};
        `, context);
    }
    const api = vm.runInContext(`({
        answerAssistantQuery,
        assistantClosestQuestions,
        assistantTimeGreeting,
        refreshAssistantBriefGreeting,
        appNow,
        buildAssistantMorningBriefAnswer,
        maybeAppendAssistantMorningBrief,
        buildAssistantGreetingHtml,
        cloneStateSnapshot,
        hasPendingStateSave,
        saveWithRollback,
        assistantAddress,
        detectOwnerAssistantIntent,
        detectAssistantIntent,
        buildAssistantQueryPlan,
        getAssistantArrearsSnapshot,
        getAssistantCashSnapshot,
        getAssistantExpenseSnapshot,
        getAssistantIncomeSnapshot,
        getAssistantMonthSummary,
        getAssistantNowLabel,
        getAssistantResidentSnapshot,
        buildAssistantResidentAnswer,
        buildAssistantMultiResidentAnswer,
        assistantMonthDisplay,
        buildAssistantNoticesAnswer,
        buildAssistantOwnerNotificationsAnswer,
        normalizeAssistantArabic,
        resolveAssistantPeriod,
        resolveAssistantResident,
        assistantParsedAmount,
        assistantEscape,
        openAssistantOperation,
        openAssistantReports,
        openAssistantReportsRequest,
        buildAssistantFollowUps,
        hasAssistantTimeHint,
        assistantFollowsResident,
        resolveAssistantPeriodWithContext,
        parseAssistantMutationCommand,
        buildAssistantMutationPreview,
        cancelAssistantMutation,
        mutationDraftSnapshot: () => assistantMutationDraft,
        parseAssistantResidentEntryCommand,
        buildAssistantResidentEntryPreview,
        cancelAssistantResidentEntry,
        residentEntryDraftSnapshot: () => assistantResidentEntryDraft,
        assistantOperationRequestId,
        assistantOperationStatus: () => assistantOperationContext?.status || null,
        requireAssistantOperationReadyForCommit,
        beginAssistantOperationCommit,
        startAssistantOperationContext,
        markAssistantOperationSaveUncertain,
        completeAssistantOperation,
        clearAssistantOperationContext,
        logAction,
        assistantOperationSuccessHtml,
        confirmAssistantOperation,
        restoreAssistantSession,
        resetAssistantSessionForAuthChange,
        hydrateAssistantChatFromRemote,
        appendAssistantMessage,
        sendAssistantMessage,
        assistantStorableHtml,
        isSafeAssistantHtml,
        resetAssistantChat,
        chatSnapshot: () => assistantChat,
        contextSnapshot: () => assistantContext,
        remoteStateSnapshot: () => ({ hydrated: assistantRemoteHydrated, hydrating: assistantRemoteHydrating }),
        ASSISTANT_NAME
    })`, context);
    // The engine now prints Arabic-Indic digits on screen. These suites check content, so they read the
    // answers with Latin digits; the display digits have their own test below.
    const { toLatinDigits } = require('./helpers/digits.cjs');
    const latinDeep = value => {
        if (typeof value === 'string') return toLatinDigits(value);
        if (Array.isArray(value)) return value.map(latinDeep);
        if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype || (value && typeof value === 'object' && value.constructor && value.constructor.name === 'Object')) {
            return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, latinDeep(v)]));
        }
        return value;
    };
    for (const name of ['answerAssistantQuery', 'buildAssistantResidentAnswer', 'buildAssistantNoticesAnswer', 'buildAssistantOwnerNotificationsAnswer', 'buildAssistantGreetingHtml', 'buildAssistantMutationPreview', 'buildAssistantResidentEntryPreview', 'assistantOperationSuccessHtml', 'buildAssistantFollowUps', 'getAssistantNowLabel']) {
        const original = api[name];
        if (typeof original === 'function') api[name] = (...args) => latinDeep(original(...args));
    }
    api.rawAnswerAssistantQuery = (...args) => context.answerAssistantQuery(...args);
    return { context, api, storage: sandbox.sessionStorage };
}

test('with no model at all the engine answers in the doorman voice with varied wording and the same numbers', () => {
    const { context } = createHarness(true);
    const ask = question => vm.runInContext(
        `assistantAnswerHtml(answerAssistantQuery(${JSON.stringify(question)}, new Date(2026, 10, 15, 12, 0, 0)))`, context);
    const proseOf = html => {
        const match = html.match(/class="assistant-prose">([^<]*)</);
        return match ? match[1] : '';
    };
    const same = Array.from({ length: 8 }, () => proseOf(ask('المصروفات كام الشهر ده؟')));
    same.forEach(text => {
        assert.ok(text.length > 10, 'prose present');
        assert.match(text, /(?:100|١٠٠)/, 'the expense total stays exactly the same in every wording');
        assert.doesNotMatch(text, /\s:\s(?!\d)/, 'no «label: value» card reading');
    });
    assert.ok(new Set(same).size >= 5, 'the same question asked 8 times must not come back as one template');
    const shapes = new Set(same.map(text => text.replace(/[٠-٩0-9٬,.]+/g, '#').split(/[،.:]/).length));
    assert.ok(shapes.size >= 2, 'the sentence shape changes, not only the words');
    const openings = same.map(text => text.split('،')[0]);
    for (let i = 1; i < same.length; i += 1) assert.notEqual(same[i], same[i - 1], 'never the same reply twice in a row');
    assert.ok(openings.length === 8);
});

test('a bare «ليه؟» explains the arrears from the record instead of repeating the numbers', () => {
    const { api } = createHarness(true);
    const flat = api.answerAssistantQuery('شقة 3 عليها كام؟', NOW);
    assert.equal(flat.id, 'resident');
    const why = api.answerAssistantQuery('ليه؟', NOW);
    assert.equal(why.id, 'why', 'a why-question after a flat is a reason, not the same card again');
    assert.match(why.html, /شهر اشتراك/);
    assert.match(why.html, /مجموعهم/);
    assert.match(why.html, /آخر دفعة|مفيش أي دفعة/);
    assert.match(why.html, /مفيش اتفاق أو إعفاء مسجل/, 'the answer says plainly when the record holds no other reason');
    api.answerAssistantQuery('شقة 7 عليها كام؟', NOW);
    const second = api.answerAssistantQuery('ليه؟', NOW);
    assert.equal(second.id, 'why');
    assert.match(second.title, /7/);
    assert.doesNotMatch(second.title, /3/);
});

test('assistant resident summary uses the agreed settlement amount and linked payments', () => {
    const { context, api } = createHarness(false);
    vm.runInContext(`
        state.defaultSubscription = 100;
        state.residents = [{
            id: 'r1', name: 'أحمد علي', apartmentNumber: '3',
            monthlyAmount: 100, billingStartMonth: '2026-01-01',
            createdAt: '2026-01-01T00:00:00.000Z'
        }];
        state.adjustments = [{
            id: 's1', residentId: 'r1', kind: 'settlement',
            effectiveMonth: '2026-11-01', amount: 60, reason: 'اتفاق تسوية'
        }];
        state.income = [{
            id: 'p1', residentId: 'r1', month: 'نوفمبر 2026',
            amount: 20, purposeCode: 'settlement', settlementAdjustmentId: 's1'
        }];
        state.expenses = [];
    `, context);
    const resident = vm.runInContext('state.residents[0]', context);
    const snapshot = api.getAssistantResidentSnapshot(resident, NOW);
    assert.equal(snapshot.subscription, 60);
    assert.equal(snapshot.paid, 20);
    assert.equal(snapshot.adjusted, 40);
    assert.equal(snapshot.settlementPaid, 20);
    assert.equal(snapshot.settlementRemaining, 40);
    assert.equal(snapshot.outstanding, 40);
    const answer = api.buildAssistantResidentAnswer(resident, NOW).html;
    assert.match(answer, /قيمة اتفاق التسوية/);
    assert.match(answer, /قيمة اتفاق التسوية/);
    assert.match(answer, /المتبقي من التسوية/);
});

test('follow-ups keep the topic: period-only phrases and pronoun payment questions', () => {
    const strip = html => String(html).replace(/<[^>]+>/g, ' ');
    const { api } = createHarness(true);
    api.answerAssistantQuery('حصلنا كام الشهر اللي فات', NOW);
    const again = api.answerAssistantQuery('والشهر ده', NOW);
    assert.match(strip(again.html), /إجمالي التحصيل\s+190/);
    const spend = createHarness(true).api;
    spend.answerAssistantQuery('المصروفات الشهر ده', NOW);
    const last = spend.answerAssistantQuery('طب والشهر اللي فات', NOW);
    assert.match(strip(last.html), /إجمالي المصروفات\s+25/);
    const person = createHarness(true).api;
    person.answerAssistantQuery('سارة حسن عليها كام', NOW);
    const lastPayment = person.answerAssistantQuery('وايه اخر دفعة ليها', NOW);
    assert.match(strip(lastPayment.html), /1,920|آخر دفعة/);
    assert.doesNotMatch(strip(lastPayment.html), /إجمالي التحصيل/);
});

test('assistant income summary keeps settlement payments separate from other purposes', () => {
    const { context, api } = createHarness(false);
    vm.runInContext(`
        state.income = [
            { id: 'p1', residentId: 'r1', month: 'نوفمبر 2026', amount: 20, purposeCode: 'settlement' },
            { id: 'p2', residentId: 'r1', month: 'نوفمبر 2026', amount: 10, purposeCode: 'development' }
        ];
    `, context);
    const snapshot = api.getAssistantIncomeSnapshot(['نوفمبر 2026']);
    assert.equal(snapshot.total, 30);
    assert.equal(snapshot.settlementTotal, 20);
    assert.equal(snapshot.otherTotal, 10);
});

test('assistant modal, launcher, script and styles are wired into the app', () => {
    assert.match(html, /id="assistantModal"/);
    assert.match(html, /id="assistantLog"[^>]*role="log"[^>]*aria-live="polite"/);
    assert.match(html, /id="assistantLog"[^>]*role="log"[^>]*aria-live="polite"/);
    assert.match(html, /id="assistantInput"[^>]*maxlength="1000"/);
    assert.match(html, /<textarea[^>]*id="assistantInput"[^>]*rows="1"/);
    assert.match(html, /id="assistantStatusText"/);
    assert.match(html, /id="assistantInputCounter"/);
    assert.match(html, /id="assistantSendButton"[^>]*disabled/);
    assert.match(html, /id="assistantInput"[^>]*data-on="input keydown" data-action="assistantComposerEvent" data-pass="event"/);
    assert.match(html, /Shift\+Enter لسطر جديد/);
    assert.doesNotMatch(html, /assistantTools|assistantSuggestions|assistantQuickActions|مهام المدير|أسئلة مقترحة/);
    const assistantControls = assistantSource.match(/<button\b[^>]*>/gi) || [];
    assert.ok(assistantControls.length > 0, 'manager review actions are available for explicit record changes');
    assert.ok(assistantControls.every(button => /type="button"/i.test(button) && /assistant-action-(?:confirm|cancel)/i.test(button)),
        'in-chat controls are limited to explicit review confirmation and cancellation');
    assert.match(html, /data-on="submit" data-action="sendAssistantMessage" data-pass="event"/);
    assert.match(html, /<button type="button" id="assistantHomeCard" class="abdo-home"[^>]*data-on="click" data-action="openAssistantModal"/, 'the doorman is a card on the home screen');
    assert.match(html, /class="abdo-home-figure"[^>]*><img src="icons\/assistant-abbah-full\.webp\?v=/, 'the home card shows the full-body doorman');
    assert.doesNotMatch(html, /assistantFab|assistant-fab/, 'no floating launcher is left in the page');
    assert.match(css, /\.abdo-home \{/);
    assert.doesNotMatch(css, /assistant-fab/, 'no floating launcher styles are left');
    assert.doesNotMatch(css.match(/\n\.abdo-home \{[^}]*\}/)[0], /position:\s*(?:fixed|absolute|sticky)/, 'the card stays in the page flow');
    assert.match(html, /aria-label="اسأل عم عبده البواب"/);
    assert.match(html, /id="assistantHeadAvatar" class="assistant-avatar"><img src="icons\/assistant-abbah\.webp\?v=/, 'the chat avatar uses the clear profile portrait');
    // The greeting is UI chrome, so it carries no emoji: the words alone have to
    // do the greeting. The assertion still requires the bubble to exist in the
    // shell, before any click.
    assert.ok(!/👋/.test(html), 'no emoji in the launcher greeting');
    assert.doesNotMatch(html, /assistant-header-button/, 'the launcher left the header for the floating button');
    // js/assistant.js (~380KB) مبقاش سكربت في الصفحة: التطبيق بيجيبه أول ما حد يفتح المساعد،
    // فالـshell بيفضل خفيف. الرابط اللي بيبنيه اللودر لازم يطابق اللي sw.js مخزّنه.
    assert.equal(html.indexOf('js/assistant.js'), -1, 'the assistant is not a boot script');
    assert.match(stateSource, /function manzilLoadAssistant\(/, 'the assistant loads on demand');
    assert.match(stateSource, /'js\/assistant\.js\?v=' \+ release/, 'the loader reuses the release token the shell pre-caches');
    assert.match(appSource, /ASSISTANT_OWNED_ACTIONS\.has\(action\)/, 'an assistant button waits for the on-demand script before running');
    assert.match(css, /\.assistant-avatar \{[\s\S]*width: 3\.25rem;[\s\S]*height: 3\.25rem;[\s\S]*border-radius: var\(--radius-pill\);/, 'the chat avatar is a larger circular profile frame');
    assert.match(css, /\.assistant-avatar img \{[\s\S]*object-fit: cover;[\s\S]*object-position: center;[\s\S]*transform: none;[\s\S]*transform-origin: center;/, 'the circular frame keeps the profile portrait clear');
    assert.match(css, /\.assistant-hero \{/);
    assert.match(assistantSource, /icons\/assistant-abbah-full\.webp/, 'the greeting shows the full-body avatar');
    assert.match(serviceWorker, /\.\/icons\/assistant-abbah\.webp/);
    assert.match(serviceWorker, /\.\/icons\/assistant-abbah-full\.webp/);
    assert.match(assistantSource, /ASSISTANT_FOLLOWUPS/, 'follow-up knowledge remains available to the response logic');
    assert.match(assistantSource, /isSafeAssistantHtml/, 'a stored chat log is re-checked before it renders');
    assert.match(assistantSource, /sessionStorage\.setItem\(keys\.chat/, 'the chat survives reopening the assistant');
    assert.match(css, /\.assistant-typing-dot \{/);
    assert.match(css, /@keyframes assistant-typing-bounce/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.assistant-typing-dot \{ animation: none; \}/);
    assert.doesNotMatch(assistantSource, /addEventListener\('focus'/, 'a visibility-hidden launcher is not focusable, so no focus handler is needed');
    assert.match(css, /\.assistant-msg\.is-user \.assistant-bubble/);
    assert.match(css, /\.assistant-message-meta \{/);
    assert.match(css, /\.assistant-composer-frame:focus-within/);
    assert.match(css, /\.assistant-shell\[aria-busy="true"\] \.assistant-send-spinner/);
    assert.match(css, /@media \(max-width: 640px\)[\s\S]*#assistantModal > \.assistant-shell/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.assistant-send-spinner/);
    assert.match(assistantSource, /function updateAssistantComposerState\(\)/);
    assert.match(assistantSource, /function setAssistantBusy\(isBusy/);
    assert.match(assistantSource, /function handleAssistantComposerKeydown\(event\)/);
    assert.match(assistantSource, /عم عبده بيكتب/);
    assert.match(css, /@media print \{\s*#assistantModal \{ display: none !important; \}/);
});

test('the assistant is text only: no microphone, no speech, no recording', () => {
    assert.doesNotMatch(html, /assistantVoiceButton|assistantSoundButton/, 'no voice controls in the assistant');
    assert.doesNotMatch(html, /assistant-voice\.js/, 'the voice module is not loaded');
    assert.doesNotMatch(serviceWorker, /assistant-voice\.js/, 'the voice module is not pre-cached');
    assert.ok(!fs.existsSync(path.join(root, 'js', 'assistant-voice.js')), 'the voice module is deleted, not hidden');
    assert.doesNotMatch(appSource, /assistantVoice|getUserMedia|MediaRecorder|speechSynthesis|SpeechSynthesisUtterance/i);
    assert.doesNotMatch(assistantSource, /assistantVoice|getUserMedia|MediaRecorder|speechSynthesis/i);
    assert.doesNotMatch(css, /\.assistant-voice-/);
    const edgeFunction = fs.readFileSync(path.join(root, 'supabase', 'functions', 'assistant-groq', 'index.ts'), 'utf8');
    assert.doesNotMatch(edgeFunction, /transcribe|whisper/i, 'the edge function has no speech path');
});

test('free-form typed requests start incomplete manager drafts without quick-action menus', () => {
    const { api: managerApi } = createHarness(true);
    const queries = ['سجل تحصيل', 'أضف مصروف', 'سجل إعفاء', 'اعمل تسوية'];
    for (const query of queries) {
        const answer = managerApi.answerAssistantQuery(query, NOW);
        assert.equal(answer.id, 'operation-missing', `${query} should enter the existing incomplete-draft flow`);
        assert.match(answer.html, /ناقص/);
    }
    assert.doesNotMatch(html, /assistantTools|assistantQuickActions|assistantSuggestions|مهام المدير|أسئلة مقترحة/);
    assert.doesNotMatch(assistantSource, /function populateAssistantQuickActions|function handleAssistantSuggestion/);

    const { api: ownerApi } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    for (const query of queries) {
        const answer = ownerApi.answerAssistantQuery(query, NOW);
        assert.notEqual(answer.id, 'operation-preview');
    }
});

test('an owner cannot inspect another apartment by number, resident name, or building-wide wording', () => {
    const { context, api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    vm.runInContext(`state.residents = ${JSON.stringify(RESIDENTS)}; state.income = ${JSON.stringify(INCOME)};`, context);

    for (const query of ['متأخرات شقة ٧', 'سارة حسن دفعت كام؟', 'حساب سارة حسن كام؟', 'مين عليه متأخرات؟']) {
        const answer = api.answerAssistantQuery(query, NOW);
        assert.equal(answer.id, 'owner_scope', `${query} must not resolve to the owner's own account data`);
        assert.doesNotMatch(answer.html, /سارة حسن|شقة 7|200 ج\.م|50 ج\.م/);
    }

    const own = api.answerAssistantQuery('عليّا كام؟', NOW);
    assert.equal(own.id, 'my_bill');
    assert.match(own.html, /شقة 3/);
    assert.doesNotMatch(own.html, /سارة حسن|شقة 7|200 ج\.م/);
});

test('the assistant denies unknown roles and never answers while a save is pending', async () => {
    const unauthorized = createHarness(true);
    vm.runInContext("currentUserRole = 'visitor'", unauthorized.context);
    const denied = unauthorized.api.answerAssistantQuery('رصيد الخزنة كام؟', NOW);
    assert.equal(denied.id, 'access-denied');
    assert.doesNotMatch(denied.html, /1,550|1200|الخزنة الرئيسية/);

    const { context, api } = createHarness(true);
    const previous = api.cloneStateSnapshot();
    let resolveSave;
    context.pendingSavePromise = new Promise(resolve => { resolveSave = resolve; });
    vm.runInContext('saveState = () => pendingSavePromise', context);
    vm.runInContext("state.expenses.push({ id: 'pending-secret', month: 'نوفمبر 2026', title: 'مصروف غير محفوظ', amount: 9000, category: 'اختبار' })", context);

    const save = api.saveWithRollback(previous);
    assert.equal(api.hasPendingStateSave(), true);
    const pendingAnswer = api.answerAssistantQuery('مصروفات الشهر', NOW);
    assert.equal(pendingAnswer.id, 'pending-save');
    assert.doesNotMatch(pendingAnswer.html, /9000|مصروف غير محفوظ/);
    assert.match(api.buildAssistantGreetingHtml(NOW), /عملية حفظ جارية/);

    resolveSave(false);
    assert.equal(await save, false);
    assert.equal(api.hasPendingStateSave(), false);
    const afterRollback = api.answerAssistantQuery('مصروفات الشهر', NOW);
    assert.doesNotMatch(afterRollback.html, /9000|مصروف غير محفوظ/);
});

test('avatar art is transparent WebP so it matches every theme and stays small', () => {
    const avatars = ['icons/assistant-abbah.webp', 'icons/assistant-abbah-full.webp'];
    const size = bytes => ({ width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) });
    for (const relative of avatars) {
        const bytes = fs.readFileSync(path.join(root, relative));
        assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', `${relative} is a RIFF file`);
        assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', `${relative} is a WebP`);
        assert.equal(bytes.subarray(12, 16).toString('ascii'), 'VP8X', `${relative} uses the extended header`);
        assert.equal(bytes.readUInt8(20) & 0x10, 0x10, `${relative} carries a real alpha channel`);
        assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, `${relative} is not truncated`);
        assert.ok(bytes.length < 120 * 1024, `${relative} stays under 120KB (it sits in the service worker precache)`);
    }
    // The head shot is a square crop; the full-body doorman is a tall portrait.
    const bust = size(fs.readFileSync(path.join(root, 'icons/assistant-abbah.webp')));
    assert.equal(bust.width, bust.height, 'the head shot stays square');
    const full = size(fs.readFileSync(path.join(root, 'icons/assistant-abbah-full.webp')));
    assert.ok(full.width < full.height, 'the doorman is a tall full-body portrait');
    assert.equal(fs.existsSync(path.join(root, 'icons/assistant-abbah.png')), false, 'the old PNG is gone');
    assert.equal(fs.existsSync(path.join(root, 'icons/assistant-abbah-full.png')), false, 'the old PNG is gone');
});

test('assistant is local-only and never touches the network', () => {
    assert.doesNotMatch(assistantSource, /\bfetch\s*\(/);
    assert.doesNotMatch(assistantSource, /XMLHttpRequest|WebSocket|EventSource/);
    // اللينكات اللي المستخدم بيدوس عليها مش اتصال من المساعد: مسموح رابط واحد بس،
    // وهو بحث خرائط جوجل المبني من اسم المكان والمنطقة، من غير مفتاح ولا حساب.
    const urls = Array.from(new Set(assistantSource.match(/https?:\/\/[^\s'"`)]+/g) || []));
    assert.deepEqual(urls, ['https://www.google.com/maps/search/?api=1&query=']);
    assert.doesNotMatch(assistantSource, /supabase/i);
    assert.match(assistantSource, /ومساعدك المحلي/, 'the assistant introduces itself as a local helper');
    assert.match(html, /<p><span class="assistant-online-dot" aria-hidden="true"><\/span> متاح الآن<\/p>/, 'the head shows the WhatsApp-style status line');
    assert.match(html, /<span id="assistantStatusText">متاح الآن · محادثة محلية<\/span>/, 'the screen-reader status keeps the local-chat note');
});

test('assistant runtime keeps the written chat local and away from durable storage', () => {
    // Trip every outbound/durable channel: an accidental call throws so the test
    // fails loudly instead of silently reaching a service or writing to disk.
    const leaks = [];
    const instrument = sandbox => {
        const trip = channel => (...args) => {
            const head = args[0] === undefined ? '' : String(args[0]).slice(0, 40);
            leaks.push(`${channel}:${head}`);
            throw new Error(`عم عبده must stay local — blocked ${channel}`);
        };
        sandbox.fetch = trip('fetch');
        sandbox.XMLHttpRequest = function XMLHttpRequest() { return trip('XMLHttpRequest')(); };
        sandbox.WebSocket = function WebSocket() { return trip('WebSocket')(); };
        sandbox.EventSource = function EventSource() { return trip('EventSource')(); };
        sandbox.navigator = { sendBeacon: trip('sendBeacon') };
        // القاعدة الأصلية زي ما هي: المحادثة نفسها مش بتتحفظ. الاستثناء الوحيد المسموح مفتاح
        // واحد اسمه manzil:assistant-brief-at، وقيمته طابع زمني مجرّد لآخر موجز (يوم + وقت)
        // من غير أي نص محادثة ولا اسم ولا رقم شقة ولا معرّف. أي مفتاح تاني لسه بيفشّل الاختبار.
        const ALLOWED_LOCAL_KEY = 'manzil:assistant-brief-at';
        sandbox.localStorage = {
            getItem: () => null,
            setItem: key => {
                if (key !== ALLOWED_LOCAL_KEY) leaks.push(`localStorage.setItem:${String(key).slice(0, 40)}`);
            },
            removeItem() {}
        };
    };

    const manager = createHarness(true, {}, { instrument });
    for (const query of ['ملخص الشهر', 'مين عليه متأخرات؟', 'رصيد الخزنة كام؟', 'تحصيل الشهر', 'مصروفات الشهر', 'الإعفاءات والتخفيضات', 'بيانات العمارة', 'آخر الحركات']) {
        const answer = manager.api.answerAssistantQuery(query, NOW);
        assert.ok(answer && typeof answer.html === 'string', `manager query "${query}" is answered locally`);
    }
    // Persisting and restoring the conversation must stay on-device too.
    manager.api.appendAssistantMessage('user', 'اختبار محلي');
    manager.api.restoreAssistantSession();

    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' }, { instrument });
    for (const query of ['عليّا كام الشهر ده؟', 'إيصالاتي', 'إعلانات المبنى', 'إشعاراتي', 'رقم المدير', 'رصيد الخزنة كام؟']) {
        const answer = owner.api.answerAssistantQuery(query, NOW);
        assert.ok(answer && typeof answer.html === 'string', `owner query "${query}" is answered locally`);
    }

    assert.deepEqual(leaks, [], 'no fetch/XHR/WebSocket/EventSource/sendBeacon call and no localStorage write may ever happen');

    // Static guarantees that back the runtime guard.
    // القاعدة زي ما هي: المساعد ما بيكتبش محادثة في أي مخزن دايم. الاستثناء الوحيد المتفق عليه
    // طابع زمني مجرّد لآخر موجز (مفتاح واحد ثابت، مفيش فيه نص محادثة ولا اسم ولا معرّف)، فبنشيل
    // بلوك الحارس ده ونتأكد إن مفيش localStorage في أي مكان تاني.
    const guardStart = assistantSource.indexOf('const ASSISTANT_MORNING_BRIEF_KEY');
    const guardEnd = assistantSource.indexOf('function maybeAppendAssistantMorningBrief');
    const withoutBriefGuard = guardStart >= 0 && guardEnd > guardStart
        ? assistantSource.slice(0, guardStart) + assistantSource.slice(guardEnd)
        : assistantSource;
    assert.doesNotMatch(withoutBriefGuard, /\blocalStorage\b/, 'the assistant only ever uses sessionStorage outside the agreed brief timestamp');
    assert.doesNotMatch(assistantSource, /navigator\s*\./, 'no beacon and no microphone access from the assistant core');
    assert.doesNotMatch(assistantSource, /supabaseClient|\.rpc\(|\.from\(\s*['"]/, 'the assistant reads `state` only — never the database directly');
});

test('assistant answers stay read-only until the explicit operation confirmation', () => {
    // Parsing and previewing must leave the application state untouched. The
    // separate confirmation action is the only path allowed to call a save form.
    const snapshotState = context => JSON.stringify(vm.runInContext('state', context));

    const manager = createHarness(true);
    const managerBefore = snapshotState(manager.context);
    const managerQueries = [
        'ملخص أكتوبر 2026', 'ملخص نوفمبر 2026', 'مين عليه متأخرات؟', 'رصيد الخزنة كام؟',
        'تحصيل الشهر', 'مصروفات الشهر', 'الإعفاءات والتخفيضات', 'بيانات العمارة', 'آخر الحركات',
        'سجّل دفعة لأحمد', 'أضف مصروف كهرباء', 'احذف مصروف النظافة', 'اعمل إيصال لأحمد', 'عدّل مصروف'
    ];
    for (const query of managerQueries) {
        const answer = manager.api.answerAssistantQuery(query, NOW);
        assert.ok(answer && typeof answer.html === 'string', `"${query}" is answered without throwing`);
    }
    assert.equal(snapshotState(manager.context), managerBefore, 'answering never mutates application state');

    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const ownerBefore = snapshotState(owner.context);
    for (const query of ['عليّا كام الشهر ده؟', 'إيصالاتي', 'إعلانات المبنى', 'إشعاراتي', 'رقم المدير', 'سجّل دفعة', 'احذف مصروف']) {
        owner.api.answerAssistantQuery(query, NOW);
    }
    assert.equal(snapshotState(owner.context), ownerBefore, 'owner answers are read-only too');

    // Source-level: the assistant does not assign records itself or reach the
    // database; it delegates a confirmed operation to the existing form flow.
    assert.doesNotMatch(assistantSource, /\bstate\s*(?:\.\s*[\w$]+|\[[^\]]+\])\s*=(?!=)/, 'the assistant never assigns into `state`');
    assert.doesNotMatch(assistantSource, /supabaseClient|\.rpc\(|\.from\(\s*['"][^'"]*['"]\s*\)[\s\S]{0,40}\.(?:insert|update|upsert|delete)\b/, 'no database write path is reachable');
    assert.doesNotMatch(assistantSource, /\b(?:addIncome|addExpense|saveState|persistState|deleteResident|deleteIncome|deleteExpense)\s*\(/, 'no mutation helpers are wired into the assistant');
});

test('manager announcement commands create a preview with explicit confirmation only', () => {
    const { context, api } = createHarness(true);
    const before = JSON.stringify(vm.runInContext('state', context));
    const answer = api.answerAssistantQuery('اكتب إعلان: سيتم إيقاف الأسانسير غدًا للصيانة', NOW);

    assert.equal(answer.id, 'notice-preview');
    assert.match(answer.html, /اكتب «انشر الإعلان»/);
    assert.doesNotMatch(answer.html, /<button/i);
    assert.match(answer.html, /سيتم إيقاف الأسانسير غدًا للصيانة/);
    assert.equal(JSON.stringify(vm.runInContext('state', context)), before);
});

test('manager report answers expose a role-safe direct navigation action', () => {
    assert.match(assistantSource, /function openAssistantReports\(reportTab = 'landlord'\)/);
    assert.match(assistantSource, /function closeAssistantForNavigation\(\)/);
    assert.match(assistantSource, /if \(!closeAssistantForNavigation\(\)\) return false;/);
    assert.match(assistantSource, /openAssistantReportsRequest\(request\.tab \|\| 'landlord'/);
    assert.match(assistantSource, /افتح شاشة التقارير/);
    assert.match(assistantSource, /if \(assistantIsOwner\(\)\) return false;/);
});

test('explicit manager report-open requests route to the matching tab and selected month', () => {
    const calls = [];
    const selects = {
        reportMonthSelect: { value: '', options: [{ value: 'نوفمبر 2026' }] },
        expensesReportFrom: { value: '', options: [{ value: 'نوفمبر 2026' }] },
        expensesReportTo: { value: '', options: [{ value: 'نوفمبر 2026' }] }
    };
    let assistantOpen = true;
    const { api } = createHarness(true, {}, {
        instrument: sandbox => {
            const modal = { classList: { contains: name => name === 'hidden' && !assistantOpen } };
            sandbox.document.getElementById = id => id === 'assistantModal' ? modal : selects[id] || null;
            sandbox.closeModal = id => { calls.push(`close:${id}`); assistantOpen = false; };
            sandbox.switchTab = tab => calls.push(`tab:${tab}`);
            sandbox.switchReportTab = tab => calls.push(`report:${tab}`);
            sandbox.setTimeout = callback => { callback(); return 0; };
            sandbox.invalidateLandlordReportPreview = () => calls.push('invalidate:landlord');
            sandbox.onExpensesReportRangeChange = () => calls.push('invalidate:expenses');
        }
    });

    const incomeRequest = api.answerAssistantQuery('افتح تقرير التحصيل في نوفمبر 2026', NOW);
    assert.equal(incomeRequest.id, 'reports-open-request');
    assert.equal(incomeRequest.reportRequest.tab, 'income');
    assert.equal(incomeRequest.reportRequest.month, 'نوفمبر 2026');
    assert.match(incomeRequest.html, /تقرير التحصيل لشهر نوفمبر 2026/);
    assert.equal(api.openAssistantReportsRequest(
        incomeRequest.reportRequest.tab,
        incomeRequest.reportRequest.month,
        incomeRequest.reportRequest.residentId
    ), true);
    assert.equal(selects.reportMonthSelect.value, 'نوفمبر 2026');
    assert.deepEqual(calls, ['close:assistantModal', 'tab:reports', 'report:landlord', 'invalidate:landlord']);

    const expenseControls = {
        expensesReportFrom: { value: '', options: [{ value: 'نوفمبر 2026' }] },
        expensesReportTo: { value: '', options: [{ value: 'نوفمبر 2026' }] }
    };
    const expenseCalls = [];
    const expenseHarness = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.document.getElementById = id => expenseControls[id] || null;
            sandbox.switchTab = tab => expenseCalls.push(`tab:${tab}`);
            sandbox.switchReportTab = tab => expenseCalls.push(`report:${tab}`);
            sandbox.setTimeout = callback => { callback(); return 0; };
            sandbox.onExpensesReportRangeChange = () => expenseCalls.push('range:updated');
        }
    });
    const expenseRequest = expenseHarness.api.answerAssistantQuery('افتح تقرير المصروفات عن نوفمبر 2026', NOW);
    assert.equal(expenseRequest.id, 'reports-open-request');
    assert.equal(expenseRequest.reportRequest.tab, 'expenses');
    assert.equal(expenseHarness.api.openAssistantReportsRequest(
        expenseRequest.reportRequest.tab,
        expenseRequest.reportRequest.month,
        expenseRequest.reportRequest.residentId
    ), true);
    assert.equal(expenseControls.expensesReportFrom.value, 'نوفمبر 2026');
    assert.equal(expenseControls.expensesReportTo.value, 'نوفمبر 2026');
    assert.deepEqual(expenseCalls, ['tab:reports', 'report:expenses', 'range:updated']);

    const { api: ownerApi } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const ownerRequest = ownerApi.answerAssistantQuery('افتح تقرير المصروفات عن نوفمبر 2026', NOW);
    assert.notEqual(ownerRequest.id, 'reports-open-request');
    assert.equal(ownerApi.openAssistantReportsRequest('expenses', 'نوفمبر 2026', ''), false);
});

test('compound explicit income and expense report requests route to the combined period report', () => {
    const calls = [];
    const selects = {
        periodReportFrom: { value: '', options: [{ value: 'نوفمبر 2026' }] },
        periodReportTo: { value: '', options: [{ value: 'نوفمبر 2026' }] }
    };
    const { api } = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.document.getElementById = id => selects[id] || null;
            sandbox.switchTab = tab => calls.push(`tab:${tab}`);
            sandbox.switchReportTab = tab => calls.push(`report:${tab}`);
            sandbox.setTimeout = callback => { callback(); return 0; };
            sandbox.onPeriodReportRangeChange = () => calls.push('range:updated');
        }
    });
    const answer = api.answerAssistantQuery('افتح تقرير التحصيلات والمصروفات عن نوفمبر 2026', NOW);

    assert.equal(answer.id, 'reports-open-request');
    assert.equal(answer.reportRequest.tab, 'period');
    assert.equal(answer.reportRequest.month, 'نوفمبر 2026');
    assert.match(answer.html, /تقرير الفترة/);
    assert.equal(api.openAssistantReportsRequest(
        answer.reportRequest.tab,
        answer.reportRequest.month,
        answer.reportRequest.residentId
    ), true);
    assert.equal(selects.periodReportFrom.value, 'نوفمبر 2026');
    assert.equal(selects.periodReportTo.value, 'نوفمبر 2026');
    assert.deepEqual(calls, ['tab:reports', 'report:period', 'range:updated']);
});

test('typed navigation and operation-form requests close the assistant before opening official screens', () => {
    const calls = [];
    let assistantOpen = true;
    const { context, api } = createHarness(true, {}, {
        instrument: sandbox => {
            const modal = { classList: { contains: name => name === 'hidden' && !assistantOpen } };
            sandbox.document.getElementById = id => id === 'assistantModal' ? modal : null;
            sandbox.closeModal = id => { calls.push(`close:${id}`); assistantOpen = false; };
            sandbox.switchTab = tab => calls.push(`tab:${tab}`);
            sandbox.switchReportTab = tab => calls.push(`report:${tab}`);
            sandbox.setTimeout = callback => { callback(); return 0; };
            sandbox.openAssistantExpenseDraft = () => calls.push('expense-form');
            sandbox.openNoticeModal = () => calls.push('notice-form');
        }
    });

    assert.equal(api.openAssistantReports('expenses'), true);
    assert.deepEqual(calls, ['close:assistantModal', 'tab:reports', 'report:expenses']);

    calls.length = 0;
    assistantOpen = true;
    vm.runInContext("assistantOperationDraft = { type: 'expense' }", context);
    assert.equal(api.openAssistantOperation(), true);
    assert.deepEqual(calls, ['close:assistantModal', 'expense-form']);

    calls.length = 0;
    assistantOpen = true;
    const openScreen = api.answerAssistantQuery('افتح شاشة التقارير', NOW);
    assert.equal(openScreen.id, 'reports-open-request');
    assert.equal(api.openAssistantReports(), true);
    assert.deepEqual(calls, ['close:assistantModal', 'tab:reports', 'report:landlord']);
});

test('announcement drafts use typed publish/cancel commands and responses contain no buttons', () => {
    const { api } = createHarness(true);
    const draft = api.answerAssistantQuery('اكتب إعلان صيانة الأسانسير يوم الخميس', NOW);
    assert.equal(draft.id, 'notice-preview');
    assert.match(draft.html, /اكتب «انشر الإعلان»/);
    assert.doesNotMatch(draft.html, /<button/i);
    const publish = api.answerAssistantQuery('انشر الإعلان', NOW);
    assert.equal(publish.id, 'notice-confirm-request');
    const cancel = api.answerAssistantQuery('إلغاء الإعلان', NOW);
    assert.equal(cancel.id, 'operation-cancelled');
    assert.match(cancel.html, /محفظتش أي تغيير/);
});

test('manager report requests return the selected report figures directly in chat', () => {
    const { api } = createHarness(true);
    const expenses = api.answerAssistantQuery('تقرير المصروفات عن نوفمبر 2026', NOW);
    assert.equal(expenses.id, 'reports');
    assert.match(expenses.title, /تقرير المصروفات.*نوفمبر 2026/);
    assert.match(expenses.html, /إجمالي المصروفات/);
    assert.match(expenses.html, /نظافة/);
    assert.doesNotMatch(expenses.html, /<button/i);

    const income = api.answerAssistantQuery('تقرير التحصيل نوفمبر 2026', NOW);
    assert.equal(income.id, 'reports');
    assert.match(income.title, /تقرير التحصيل/);
    assert.match(income.html, /إجمالي التحصيل/);

    const statement = api.answerAssistantQuery('كشف حساب سارة حسن شقة 7', NOW);
    assert.equal(statement.id, 'reports');
    assert.match(statement.title, /سارة حسن/);
});

test('owners never receive executable report navigation actions', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const answer = api.answerAssistantQuery('تقرير المصروفات عن نوفمبر 2026', NOW);
    assert.notEqual(answer.id, 'reports');
    assert.doesNotMatch(answer.html, /فتح التقرير المطلوب/);
});

test('manager operation commands produce safe previews without mutating state', () => {
    const { context, api } = createHarness(true);
    const before = JSON.stringify(vm.runInContext('state', context));
    const income = api.answerAssistantQuery('سجّل تحصيل 500 جنيه من سارة حسن شقة 7 عن نوفمبر 2026', NOW);
    const expense = api.answerAssistantQuery('أضف مصروف كهرباء 800 جنيه عن نوفمبر 2026', NOW);
    const adjustment = api.answerAssistantQuery('اعمل إعفاء 100 جنيه لسارة حسن شقة 7 عن نوفمبر 2026', NOW);

    assert.equal(income.id, 'operation-missing');
    assert.match(income.html, /طريقة الدفع/);
    assert.equal(expense.id, 'operation-preview');
    assert.match(expense.html, /كهرباء/);
    assert.equal(adjustment.id, 'operation-missing');
    assert.match(adjustment.html, /سبب الإجراء/);
    assert.equal(JSON.stringify(vm.runInContext('state', context)), before);
});
test('local language rules understand short collection and expense commands and require typed confirmation', () => {
    const { context, api } = createHarness(true);
    const before = JSON.stringify(vm.runInContext('state', context));
    const expense = api.answerAssistantQuery('قيد مصروف كهرباء ٣٠٠ جنيه عن نوفمبر 2026', NOW);
    assert.equal(expense.id, 'operation-preview');
    assert.match(expense.html, /كهرباء/);
    assert.match(expense.title, /معاينة مصروف/);
    assert.match(expense.html, /أكد التسجيل/);

    const missing = api.answerAssistantQuery('قيد مصروف', NOW);
    assert.equal(missing.id, 'operation-missing');
    assert.match(missing.html, /المبلغ/);
    assert.match(missing.html, /وصف المصروف/);

    const collection = api.answerAssistantQuery('اعمل تحصيل 250 من سارة حسن شقة 7 كاش', NOW);
    assert.equal(collection.id, 'operation-preview');
    assert.match(collection.html, /250/);
    assert.match(collection.html, /سارة حسن/);
    assert.match(collection.html, /نقدي/);
    assert.doesNotMatch(collection.html, /<button/i);

    const confirmation = api.answerAssistantQuery('نعم', NOW);
    assert.equal(confirmation.id, 'operation-confirm-request');
    assert.equal(JSON.stringify(vm.runInContext('state', context)), before, 'drafting and typed confirmation prompts never write application state');
    const cancellation = api.answerAssistantQuery('الغاء', NOW);
    assert.equal(cancellation.id, 'operation-cancelled');
    assert.equal(JSON.stringify(vm.runInContext('state', context)), before);
});
test('complete manager operation previews expose a second explicit save action', () => {
    const { api } = createHarness(true);
    const answer = api.answerAssistantQuery('سجّل تحصيل 500 جنيه من سارة حسن شقة 7 عن نوفمبر 2026 نقدي في الخزنة الرئيسية', NOW);
    assert.equal(answer.id, 'operation-preview');
    assert.match(answer.html, /أكد التسجيل/);
    assert.match(answer.html, /نقدي/);
    assert.match(answer.html, /الخزنة الرئيسية/);
});
test('expense previews warn about main-vault overdraft and block an insufficient dedicated fund', () => {
    const { context, api } = createHarness(true);
    vm.runInContext(`getCashAccountBalance = code => ({ main: 1200, development: 300, emergency: 50 }[code] || 0)`, context);

    const mainVault = api.answerAssistantQuery('أضف مصروف كهرباء 1300 جنيه عن نوفمبر 2026 في الخزنة الرئيسية', NOW);
    assert.match(mainVault.html, /هيبقى .* بعد المصروف/);
    assert.match(mainVault.html, /هيتسجل في سجل التدقيق/);
    assert.match(mainVault.html, /أكد التسجيل/);

    const development = api.answerAssistantQuery('أضف مصروف صيانة 400 جنيه عن نوفمبر 2026 في صندوق التطوير', NOW);
    assert.match(development.html, /رصيد صندوق التطوير .* مش كفاية/);
    assert.doesNotMatch(development.html, /أكد التسجيل/);
});

test('manager can prepare a new resident from a natural-language request without saving before confirmation', () => {
    const { context, api } = createHarness(true);
    const before = JSON.stringify(vm.runInContext('state.residents', context));
    const answer = api.answerAssistantQuery('أضف ساكن كريم محمود شقة 9 اشتراك 350 جنيه هاتف 01012345678', NOW);
    assert.equal(answer.id, 'operation-preview');
    assert.match(answer.html, /كريم محمود/);
    assert.match(answer.html, /شقة 9/);
    assert.match(answer.html, /350/);
    assert.match(answer.html, /أكد التسجيل/);
    assert.equal(JSON.stringify(vm.runInContext('state.residents', context)), before);
    assert.match(assistantSource, /openAssistantResidentDraft/);
});

test('generic apartment shortcuts enter the chat operation flow', () => {
    const { api } = createHarness(true);
    const add = api.answerAssistantQuery('أضف شقة', NOW);
    assert.equal(add.id, 'operation-missing');
    assert.match(add.html, /المالك|رقم الشقة/);
    const edit = api.answerAssistantQuery('عدّل بيانات شقة', NOW);
    assert.equal(edit.id, 'operation-missing');
    assert.match(edit.html, /المالك|رقم الشقة/);
});

test('resident creation requests never become manager forms for owners', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const answer = api.answerAssistantQuery('أضف ساكن كريم شقة 9 اشتراك 350 جنيه', NOW);
    assert.notEqual(answer.id, 'operation-preview');
});

test('manager can prepare a resident edit through the official form path without mutating state', () => {
    const { context, api } = createHarness(true);
    const before = JSON.stringify(vm.runInContext('state.residents', context));
    const answer = api.answerAssistantQuery('عدّل بيانات سارة حسن شقة 7 هاتف 01099999999', NOW);
    assert.equal(answer.id, 'operation-preview');
    assert.match(answer.html, /سارة حسن/);
    assert.match(answer.html, /01099999999/);
    assert.match(answer.html, /أكد التسجيل/);
    assert.equal(JSON.stringify(vm.runInContext('state.residents', context)), before);
    const draft = vm.runInContext('assistantOperationDraft', context);
    assert.equal(draft.billingStartMonth, '', 'a resident edit must not silently reset the billing start month');
    assert.equal(draft.phone, '01099999999');
    assert.match(assistantSource, /draft\.type === 'resident_edit'/);
});

test('manager can edit a rented resident tenant phone without routing it to the owner phone field', () => {
    const { context, api } = createHarness(true);
    vm.runInContext("state.residents.find(item => item.id === 'r2').isRented = true", context);
    vm.runInContext("state.residents.find(item => item.id === 'r2').phone = '01011112222'; state.residents.find(item => item.id === 'r2').tenantPhone = '01033334444'", context);
    const before = JSON.stringify(vm.runInContext('state.residents', context));
    const answer = api.answerAssistantQuery('عدّل بيانات سارة حسن هاتف المستأجر 01099998888', NOW);

    assert.equal(answer.id, 'operation-preview');
    assert.match(answer.html, /هاتف المستأجر/);
    const draft = vm.runInContext('assistantOperationDraft', context);
    assert.equal(draft.tenantPhone, '01099998888');
    assert.equal(draft.phone, '', 'tenant contact must never be staged as the owner phone');
    assert.equal(draft.billingStartMonth, '', 'a tenant phone update must not change the billing start month');
    assert.equal(JSON.stringify(vm.runInContext('state.residents', context)), before, 'the edit remains read-only until the official form is confirmed');
    assert.match(crudSource, /residentTenantPhone[\s\S]{0,160}draft\?\.tenantPhone/);
});

test('manager can edit a rented resident tenant name through the official form without changing subscription data', () => {
    const { context, api } = createHarness(true);
    vm.runInContext("state.residents.find(item => item.id === 'r2').isRented = true; state.residents.find(item => item.id === 'r2').tenantName = 'يوسف قديم'; state.residents.find(item => item.id === 'r2').tenantPhone = '01033334444'", context);
    const before = JSON.stringify(vm.runInContext('state.residents', context));
    const answer = api.answerAssistantQuery('عدّل بيانات سارة حسن اسم المستأجر: يوسف محمود', NOW);

    assert.equal(answer.id, 'operation-preview');
    assert.match(answer.html, /اسم المستأجر يوسف محمود/);
    assert.match(answer.html, /أكد التسجيل/);
    const draft = vm.runInContext('assistantOperationDraft', context);
    assert.equal(draft.tenantName, 'يوسف محمود');
    assert.equal(draft.tenantPhone, '', 'editing a name must not overwrite the tenant phone');
    assert.equal(draft.phone, '', 'tenant information must not be routed to the owner phone');
    assert.equal(draft.billingStartMonth, '', 'a tenant name update must not change the billing start month');
    assert.equal(JSON.stringify(vm.runInContext('state.residents', context)), before, 'the edit remains read-only until confirmation');
    const residentDraftSource = crudSource.slice(
        crudSource.indexOf('function openAssistantResidentDraft('),
        crudSource.indexOf('function buildResidentProfileHtml(')
    );
    assert.match(residentDraftSource, /residentTenantName[\s\S]*draft\?\.tenantName/);
});

test('manager can stage rented lease dates through the official form without changing other resident data', () => {
    const { context, api } = createHarness(true);
    vm.runInContext("Object.assign(state.residents.find(item => item.id === 'r2'), { isRented: true, leaseStart: '2026-01-01', leaseEnd: '2026-12-31', rentAmount: 5000, depositAmount: 10000 })", context);
    const before = JSON.stringify(vm.runInContext('state.residents', context));
    const answer = api.answerAssistantQuery('عدّل بيانات سارة حسن اسم المستأجر: يوسف محمود بداية الإيجار: ٢٠٢٧-٠١-٠١ نهاية الإيجار: ٢٠٢٧-١٢-٣١', NOW);

    assert.equal(answer.id, 'operation-preview');
    assert.match(answer.html, /بداية الإيجار 2027-01-01/);
    assert.match(answer.html, /نهاية الإيجار 2027-12-31/);
    assert.match(answer.html, /أكد التسجيل/);
    const draft = vm.runInContext('assistantOperationDraft', context);
    assert.equal(draft.leaseStart, '2027-01-01');
    assert.equal(draft.leaseEnd, '2027-12-31');
    assert.equal(draft.tenantName, 'يوسف محمود', 'tenant name parsing must stop before lease date fields');
    assert.equal(draft.billingStartMonth, '', 'lease dates must not change the billing start month');
    assert.equal(draft.amount, null, 'lease date edits must not change subscription amounts');
    assert.equal(draft.residentLeaseStart, '2026-01-01');
    assert.equal(draft.residentLeaseEnd, '2026-12-31');
    assert.equal(JSON.stringify(vm.runInContext('state.residents', context)), before, 'no data changes before explicit confirmation');
    const residentDraftSource = crudSource.slice(
        crudSource.indexOf('function openAssistantResidentDraft('),
        crudSource.indexOf('function buildResidentProfileHtml(')
    );
    assert.match(residentDraftSource, /residentLeaseStart[\s\S]*draft\?\.leaseStart/);
    assert.match(residentDraftSource, /residentLeaseEnd[\s\S]*draft\?\.leaseEnd/);
});

test('assistant rejects impossible or conflicting lease dates before staging a ready operation', () => {
    const { context, api } = createHarness(true);
    vm.runInContext("Object.assign(state.residents.find(item => item.id === 'r2'), { isRented: true, leaseStart: '2026-01-01', leaseEnd: '2026-12-31' })", context);

    const impossible = api.answerAssistantQuery('عدّل بيانات سارة حسن بداية الإيجار: 2026-02-31', NOW);
    assert.equal(impossible.id, 'operation-missing');
    assert.match(impossible.html, /بداية الإيجار بصيغة YYYY-MM-DD صحيحة/);

    const conflictingHarness = createHarness(true);
    vm.runInContext("Object.assign(state.residents.find(item => item.id === 'r2'), { isRented: true, leaseStart: '2026-01-01', leaseEnd: '2026-12-31' })", conflictingHarness.context);
    const conflicting = conflictingHarness.api.answerAssistantQuery('عدّل بيانات سارة حسن بداية الإيجار: 2027-01-01', NOW);
    assert.equal(conflicting.id, 'operation-missing');
    assert.match(conflicting.html, /نهاية الإيجار في أو بعد بدايته/);
});

test('assistant blocks lease date edits unless the apartment is already marked as rented', () => {
    const { context, api } = createHarness(true);
    const before = JSON.stringify(vm.runInContext('state.residents', context));
    const answer = api.answerAssistantQuery('عدّل بيانات سارة حسن بداية الإيجار: 2026-12-01', NOW);

    assert.equal(answer.id, 'operation-missing');
    assert.match(answer.html, /الشقة مسجلة كمؤجرة/);
    assert.equal(JSON.stringify(vm.runInContext('state.residents', context)), before);
});

test('assistant blocks a tenant name edit unless the apartment is already marked as rented', () => {
    const { context, api } = createHarness(true);
    const before = JSON.stringify(vm.runInContext('state.residents', context));
    const answer = api.answerAssistantQuery('عدّل بيانات سارة حسن اسم المستأجر: يوسف محمود', NOW);

    assert.equal(answer.id, 'operation-missing');
    assert.match(answer.html, /الشقة مسجلة كمؤجرة/);
    assert.equal(JSON.stringify(vm.runInContext('state.residents', context)), before);
});

test('assistant does not stage a tenant phone edit for an apartment not marked as rented', () => {
    const { context, api } = createHarness(true);
    const before = JSON.stringify(vm.runInContext('state.residents', context));
    const answer = api.answerAssistantQuery('عدّل بيانات شقة 7 هاتف المستأجر 01099998888', NOW);

    assert.equal(answer.id, 'operation-missing');
    assert.match(answer.html, /الشقة مسجلة كمؤجرة/);
    assert.equal(JSON.stringify(vm.runInContext('state.residents', context)), before);
});

test('operation parser understands local amount formats without confusing apartment or year numbers', () => {
    const { api } = createHarness(true);
    assert.equal(api.assistantParsedAmount('سجّل تحصيل من شقة ٧ عن نوفمبر ٢٠٢٦ بمبلغ ١٬٥٠٠ جنيه'), 1500);
    assert.equal(api.assistantParsedAmount('أضف مصروف 1,250 جنيه'), 1250);
    assert.equal(api.assistantParsedAmount('أضف مصروف نصف ألف جنيه'), 500);
    assert.equal(api.assistantParsedAmount('سجّل تحصيل من شقة ٧ عن نوفمبر ٢٠٢٦'), null);
});
test('short manager commands accept Arabic digits and sadded payment wording', () => {
    const { api } = createHarness(true);
    const answer = api.answerAssistantQuery('سجّل سداد ١٬٥٠٠ جنيه لسارة حسن من شقة ٧ عن نوفمبر ٢٠٢٦ نقدي', NOW);
    assert.equal(answer.id, 'operation-preview');
    assert.match(answer.html, /١|1|1500/);
    assert.match(answer.html, /سارة حسن/);
});
test('natural paid subscription wording becomes a confirmation flow', () => {
    const { api } = createHarness(true);
    const incomplete = api.answerAssistantQuery('سجل ان سارة حسن دفعت 200 اشتراك شهر نوفمبر 2026', NOW);
    assert.equal(incomplete.id, 'operation-missing');
    assert.match(incomplete.html, /طريقة الدفع/);
    const preview = api.answerAssistantQuery('نقدي', NOW);
    assert.equal(preview.id, 'operation-preview');
    assert.match(preview.html, /سارة حسن/);
    assert.match(preview.html, /200/);
    assert.match(preview.html, /نوفمبر 2026/);
    assert.match(preview.html, /أكد التسجيل/);
});
test('a missing operation can be completed in the next manager message', () => {
    const { api } = createHarness(true);
    assert.equal(api.answerAssistantQuery('سجّل تحصيل 500 جنيه من سارة حسن شقة 7 عن نوفمبر 2026', NOW).id, 'operation-missing');
    const completed = api.answerAssistantQuery('نقدي في الخزنة الرئيسية', NOW);
    assert.equal(completed.id, 'operation-preview');
    assert.match(completed.html, /أكد التسجيل/);
});
test('operation follow-ups update the draft and explain every changed field', () => {
    const { api } = createHarness(true);
    assert.equal(api.answerAssistantQuery('سجّل تحصيل من شقة 7 عن نوفمبر 2026', NOW).id, 'operation-missing');
    const updated = api.answerAssistantQuery('خلي المبلغ ٧٠٠ جنيه نقدي في صندوق التطوير عن ديسمبر ٢٠٢٦', NOW);
    assert.equal(updated.id, 'operation-preview');
    assert.match(updated.html, /اتعدلت المسودة/);
    assert.match(updated.html, /المبلغ/);
    assert.match(updated.html, /ديسمبر 2026/);
    assert.match(updated.html, /صندوق التطوير/);
    assert.match(updated.html, /أكد التسجيل/);
});
test('explicit operation confirmation uses the official save handler without opening forms or closing chat', async () => {
    const { context, api } = createHarness(true);
    vm.runInContext(`
        assistantModalClosed = false;
        assistantFormShowModal = null;
        assistantFromChat = false;
        closeModal = () => { assistantModalClosed = true; };
        openAssistantIncomeDraft = (draft, options) => { assistantFormShowModal = options.showModal; return true; };
        handleIncomeSubmit = async event => {
            assistantFromChat = event.assistantFromChat;
            state.income.push({ id: 'assistant-confirmed' });
        };
    `, context);
    api.answerAssistantQuery('سجّل تحصيل 500 جنيه من سارة حسن شقة 7 عن نوفمبر 2026 نقدي في الخزنة الرئيسية', NOW);
    const before = vm.runInContext('state.income.length', context);
    const saved = await api.confirmAssistantOperation();
    assert.equal(saved, true);
    assert.equal(vm.runInContext('state.income.length', context), before + 1);
    assert.equal(vm.runInContext('state.income.at(-1).id', context), 'assistant-confirmed');
    assert.equal(vm.runInContext('assistantFormShowModal', context), false);
    assert.equal(vm.runInContext('assistantFromChat', context), true);
    assert.equal(vm.runInContext('assistantModalClosed', context), false);
    assert.match(api.chatSnapshot().at(-1).html, /تم حفظ التحصيل بنجاح/);
});

test('failed official save keeps the operation draft and explains the validation error in chat', async () => {
    const { context, api } = createHarness(true);
    vm.runInContext(`
        toast = () => {};
        openAssistantIncomeDraft = () => true;
        handleIncomeSubmit = async () => { toast('اختر شهرًا واحدًا على الأقل.', 'error'); };
    `, context);
    api.answerAssistantQuery('سجّل تحصيل 500 جنيه من سارة حسن شقة 7 عن نوفمبر 2026 نقدي في الخزنة الرئيسية', NOW);

    assert.equal(await api.confirmAssistantOperation(), false);
    assert.match(api.chatSnapshot().at(-1).html, /اختر شهرًا واحدًا على الأقل/);
    assert.match(api.chatSnapshot().at(-1).html, /افتح النموذج وراجعها/);
});

test('confirmed operations return a clear in-chat result with next steps', () => {
    const { api } = createHarness(true);
    const html = api.assistantOperationSuccessHtml({
        type: 'income',
        amount: 500,
        month: 'نوفمبر 2026',
        resident: RESIDENTS[1]
    });
    assert.match(html, /تم حفظ التحصيل بنجاح/);
    assert.match(html, /سارة حسن/);
    assert.match(html, /ملخص الشهر/);
    assert.match(html, /آخر الحركات/);
});

test('owners cannot turn assistant operation commands into manager forms', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const answer = api.answerAssistantQuery('سجّل تحصيل 500 جنيه من سارة حسن شقة 7', NOW);
    assert.notEqual(answer.id, 'operation-preview');
    assert.match(answer.html, /مش متاحة|صلاحيات|حسابك|شقتك/);
});

test('assistant money figures equal the reference billing values', () => {
    const { context, api } = createHarness(true);
    const period = api.resolveAssistantPeriod('نوفمبر 2026', NOW);
    assert.equal(period.month, 'نوفمبر 2026');

    // The manager-visible raw records are the reference the assistant must echo.
    const monthRows = rows => rows.filter(row => row.month === 'نوفمبر 2026');
    const cents = rows => rows.reduce((total, row) => total + Math.round(Number(row.amount) * 100), 0);

    const income = api.getAssistantIncomeSnapshot(period.months);
    assert.equal(income.count, monthRows(INCOME).length);
    assert.equal(income.cents, cents(monthRows(INCOME)), 'income total equals the raw payments');
    assert.equal(income.subscriptionCents, cents(monthRows(INCOME).filter(row => row.purposeCode === 'subscription')));
    assert.equal(income.otherTotal, (income.cents - income.subscriptionCents - income.settlementCents) / 100);

    const expenses = api.getAssistantExpenseSnapshot(period.months);
    assert.equal(expenses.cents, cents(monthRows(EXPENSES)), 'expense total equals the raw expenses');

    const cash = api.getAssistantCashSnapshot();
    assert.deepEqual([...cash.balances.map(item => item.amount)], [1200, 300, 50]);
    assert.equal(cash.total, 1550);

    const summary = api.getAssistantMonthSummary(period, NOW);
    assert.equal(summary.income.cents, income.cents);
    assert.equal(summary.expenses.cents, expenses.cents);
    assert.equal(summary.net, (income.cents - expenses.cents) / 100);

    // Dues, outstanding and arrears must come from the canonical state.js helpers.
    const reference = vm.runInContext(`(() => {
        const month = 'نوفمبر 2026';
        let due = 0, outstanding = 0;
        state.residents.forEach(resident => {
            due += Math.round(Number(getSubscriptionAmountForMonth(resident, month)) * 100);
            outstanding += Math.round(Number(getMonthOutstanding(resident, month)) * 100);
        });
        return {
            dueTotal: due / 100,
            outstandingTotal: outstanding / 100,
            arrearsTotal: Number(buildArrearsReport().totalDebt) || 0
        };
    })()`, context);
    assert.equal(summary.dueTotal, reference.dueTotal, 'monthly dues match getSubscriptionAmountForMonth');
    assert.equal(summary.outstandingTotal, reference.outstandingTotal, 'outstanding matches getMonthOutstanding');
    assert.equal(api.getAssistantArrearsSnapshot().totalDebt, reference.arrearsTotal, 'arrears match buildArrearsReport');

    // The per-resident snapshot stays on the same source of truth.
    const resident = vm.runInContext('state.residents[0]', context);
    const liveOutstanding = vm.runInContext("Number(getMonthOutstanding(state.residents[0], 'نوفمبر 2026')) || 0", context);
    assert.equal(api.getAssistantResidentSnapshot(resident, NOW).outstanding, liveOutstanding);
});

test('arabic normalization and period resolution understand months, years and rollover phrasing', () => {
    const { api } = createHarness();
    assert.equal(api.normalizeAssistantArabic('  أَحْمَد  '), 'احمد');
    assert.equal(api.normalizeAssistantArabic('شقة'), 'شقه');
    assert.equal(api.normalizeAssistantArabic('إعفاء'), 'اعفاء');
    assert.equal(api.normalizeAssistantArabic('٣'), '3');

    assert.equal(api.resolveAssistantPeriod('تحصيل نوفمبر', NOW).label, 'نوفمبر 2026');
    assert.equal(api.resolveAssistantPeriod('تحصيل يناير 2025', NOW).label, 'يناير 2025');
    assert.equal(api.resolveAssistantPeriod('تحصيل الشهر الماضي', NOW).label, 'أكتوبر 2026');
    assert.equal(api.resolveAssistantPeriod('تحصيل شهر سبعه 2025', NOW).label, 'يوليو 2025');
    const year = api.resolveAssistantPeriod('مصروفات سنة 2025', NOW);
    assert.equal(year.type, 'year');
    assert.equal(year.months.length, 12);
    assert.equal(year.months[0], 'يناير 2025');
    assert.equal(api.resolveAssistantPeriod('كل الفتره', NOW).type, 'all');
    assert.equal(api.hasAssistantTimeHint('عايز أعرف اللي حصل دلوقتي'), true);
});

test('common Egyptian colloquial aliases reach the matching answer', () => {
    const { api } = createHarness(true);
    assert.equal(api.answerAssistantQuery('عايز أعرف المتحصلات', NOW).id, 'income');
    assert.equal(api.answerAssistantQuery('اللي اتصرف في نوفمبر', NOW).id, 'expenses');
    assert.equal(api.answerAssistantQuery('فلوس الخزنة كام؟', NOW).id, 'cashbox');
    assert.equal(api.answerAssistantQuery('فيه جديد في العمارة؟', NOW).id, 'notices');
});

test('comparison answers use the selected month and its immediately previous month', () => {
    const { api } = createHarness(true);
    const answer = api.answerAssistantQuery('قارن نوفمبر 2026 بأكتوبر', NOW);
    assert.equal(answer.id, 'comparison');
    assert.match(answer.title, /نوفمبر 2026 وأكتوبر 2026/);
    assert.match(answer.html, /التحصيل/);
    assert.match(answer.html, /المصروفات/);
    assert.match(answer.html, /انخفاض 10 ج\.م/);
    assert.match(answer.html, /زيادة 75 ج\.م/);
});

test('payment breakdown answers aggregate the selected period by method', () => {
    const { context, api } = createHarness();
    vm.runInContext(`state.income = [
        { id: 'cash-1', residentId: 'r1', month: 'نوفمبر 2026', amount: 70, paymentMethod: 'cash' },
        { id: 'cash-2', residentId: 'r2', month: 'نوفمبر 2026', amount: 30, paymentMethod: 'cash' },
        { id: 'insta-1', residentId: 'r1', month: 'نوفمبر 2026', amount: 40, paymentMethod: 'instapay' },
        { id: 'old', residentId: 'r1', month: 'أكتوبر 2026', amount: 999, paymentMethod: 'bank_transfer' }
    ];`, context);
    const answer = api.answerAssistantQuery('التحصيلات اتدفعت بإيه في نوفمبر 2026؟', NOW);
    assert.equal(answer.id, 'payment_breakdown');
    assert.match(answer.html, /نقدًا/);
    assert.match(answer.html, /100 ج\.م/);
    assert.match(answer.html, /InstaPay/);
    assert.match(answer.html, /40 ج\.م/);
    assert.doesNotMatch(answer.html, /999 ج\.م/);
});
test('income answers separate subscriptions from other purposes', () => {
    const { api } = createHarness();
    const income = api.getAssistantIncomeSnapshot(['نوفمبر 2026']);
    assert.equal(income.total, 190);
    assert.equal(income.subscriptionTotal, 150);
    assert.equal(income.otherTotal, 40);
    assert.equal(income.count, 3);

    const answer = api.answerAssistantQuery('تحصيل نوفمبر 2026', NOW);
    assert.equal(answer.id, 'income');
    assert.equal(answer.title, 'تحصيل نوفمبر 2026');
    assert.match(answer.html, /190 ج\.م/);
    assert.match(answer.html, /150 ج\.م/);
    assert.match(answer.html, /40 ج\.م/);
});

test('top expense answers sort only the selected period', () => {
    const { context, api } = createHarness();
    vm.runInContext(`state.expenses = [
        { id: 'big', month: 'نوفمبر 2026', title: 'إصلاح المصعد', amount: 180, category: 'صيانة' },
        { id: 'small', month: 'نوفمبر 2026', title: 'لمبات', amount: 25, category: 'كهرباء' },
        { id: 'old', month: 'أكتوبر 2026', title: 'مصروف قديم', amount: 999, category: 'قديم' }
    ];`, context);
    const answer = api.answerAssistantQuery('أكبر المصروفات في نوفمبر 2026؟', NOW);
    assert.equal(answer.id, 'top_expenses');
    assert.match(answer.html, /إصلاح المصعد/);
    assert.match(answer.html, /180 ج\.م/);
    assert.match(answer.html, /لمبات/);
    assert.doesNotMatch(answer.html, /مصروف قديم|999 ج\.م/);
    assert.ok(answer.html.indexOf('إصلاح المصعد') < answer.html.indexOf('لمبات'));
});
test('expense answers use all funds and group by category', () => {
    const { api } = createHarness();
    const expenses = api.getAssistantExpenseSnapshot(['نوفمبر 2026']);
    assert.equal(expenses.total, 100);
    assert.equal(expenses.count, 2);
    assert.deepEqual(Array.from(expenses.categories, item => item.label), ['نظافة', 'كهرباء']);

    const answer = api.answerAssistantQuery('مصروفات نوفمبر 2026', NOW);
    assert.equal(answer.id, 'expenses');
    assert.match(answer.html, /100 ج\.م/);
    assert.match(answer.html, /نظافة/);
    assert.match(answer.html, /كهرباء/);
    assert.doesNotMatch(answer.html, /صيانة أسانسير/);
});

test('change alerts flag large period shifts without claiming a diagnosis', () => {
    const { context, api } = createHarness();
    vm.runInContext(`state.income = [
        { id: 'current', residentId: 'r1', month: 'نوفمبر 2026', amount: 300, paymentMethod: 'cash' },
        { id: 'previous', residentId: 'r1', month: 'أكتوبر 2026', amount: 100, paymentMethod: 'cash' }
    ]; state.expenses = [
        { id: 'current-expense', month: 'نوفمبر 2026', title: 'صيانة', amount: 20 },
        { id: 'previous-expense', month: 'أكتوبر 2026', title: 'صيانة', amount: 80 }
    ];`, context);
    const answer = api.answerAssistantQuery('إيه اللي اتغير بشكل غير طبيعي في نوفمبر 2026؟', NOW);
    assert.equal(answer.id, 'change_alerts');
    assert.match(answer.html, /التحصيل/);
    assert.match(answer.html, /زيادة/);
    assert.match(answer.html, /المصروفات/);
    assert.match(answer.html, /مصدر الأرقام/);
    assert.match(answer.html, /مؤشرات للمراجعة/);
    assert.match(answer.html, /تفصيل التحصيل/);
    assert.match(answer.html, /أكبر بند مصروف/);
    assert.match(answer.html, /نقد/);
    assert.deepEqual(Array.from(answer.followUps, item => item.query), [
        'تحصيل نوفمبر 2026',
        'أكبر المصروفات نوفمبر 2026',
        'ملخص نوفمبر 2026'
    ]);
    assert.doesNotMatch(answer.html, /data-assistant-query=/);
});
test('owners cannot reach manager-only change details', () => {
    const { api } = createHarness(true, { role: 'owner', residentId: 'r1', ownerScoped: true });
    const answer = api.answerAssistantQuery('إيه اللي اتغير بشكل غير طبيعي؟', NOW);
    assert.equal(answer.id, 'owner_scope');
    assert.doesNotMatch(answer.html, /تفصيل التحصيل|أكبر بند مصروف|مصدر الأرقام/);
    assert.doesNotMatch(answer.html, /ج\.م/);
});
test('executive summary combines period metrics with cumulative management signals', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('ملخص تنفيذي نوفمبر 2026', NOW);
    assert.equal(answer.id, 'executive');
    assert.match(answer.title, /نوفمبر 2026/);
    assert.match(answer.html, /التحصيل/);
    assert.match(answer.html, /المصروفات/);
    assert.match(answer.html, /إجمالي السيولة/);
    assert.match(answer.html, /المتأخرات المتراكمة/);
    assert.match(answer.html, /تخص الفترة المحددة/);
});
test('arrears answer offers a WhatsApp share button whose text lists the late apartments', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('مين عليه متأخرات؟', NOW);
    assert.equal(answer.id, 'arrears');
    assert.match(answer.html, /data-on="click" data-action="assistantShareArrearsWhatsApp"/);
    assert.doesNotMatch(answer.html, /<script|javascript:/i);
});
test('summary combines collections, expenses, current dues and unpaid units', () => {
    const { api } = createHarness();
    const summary = api.getAssistantMonthSummary({ type: 'month', label: 'نوفمبر 2026', months: ['نوفمبر 2026'] }, NOW);
    assert.equal(summary.income.total, 190);
    assert.equal(summary.expenses.total, 100);
    assert.equal(summary.net, 90);
    assert.equal(summary.dueTotal, 300);
    assert.equal(summary.paidSubscriptionTotal, 150);
    assert.equal(summary.adjustmentsTotal, 30);
    assert.equal(summary.outstandingTotal, 120);
    // عدّادات الشقق من الدالة المشتركة: دفعت كامل / جزئي / ما دفعتش (حصرية، مجموعها = المستحق).
    assert.equal(summary.paidUnits, 1);
    assert.equal(summary.partialUnits, 1);
    assert.equal(summary.unpaidUnits, 0);
    assert.equal(summary.owingUnits, 1);

    const answer = api.answerAssistantQuery('ملخص الشهر', NOW);
    assert.equal(answer.id, 'summary');
    assert.match(answer.html, /190 ج\.م/);
    assert.match(answer.html, /120 ج\.م/);
    assert.match(answer.html, /1 من 2/);
    assert.match(answer.html, /سارة حسن/);
});

test('summary keeps dues and outstanding balances in the requested month', () => {
    const { api } = createHarness(true);
    const october = api.answerAssistantQuery('ملخص أكتوبر 2026', NOW);
    assert.equal(october.id, 'summary');
    assert.match(october.title, /أكتوبر 2026/);
    assert.match(october.html, /مستحق أكتوبر 2026/);
    assert.match(october.html, /غير محصل أكتوبر 2026/);
    assert.match(october.html, /90 ج\.م/);
    assert.doesNotMatch(october.html, /غير محصل نوفمبر 2026/);
});

test('resident answers resolve by name or apartment and show adjustments', () => {
    const { api } = createHarness();
    const byName = api.answerAssistantQuery('أحمد دفع كام؟', NOW);
    assert.equal(byName.id, 'resident');
    assert.match(byName.title, /شقة 3/);
    assert.match(byName.title, /أحمد علي/);
    assert.match(byName.html, /100 ج\.م/);
    assert.match(byName.html, /0 ج\.م/);

    const byApartment = api.answerAssistantQuery('شقة 7 دفع كام؟', NOW);
    assert.equal(byApartment.id, 'resident');
    assert.match(byApartment.title, /شقة 7/);
    assert.match(byApartment.title, /سارة حسن/);
    assert.match(byApartment.html, /200 ج\.م/);
    assert.match(byApartment.html, /30 ج\.م/);
    assert.match(byApartment.html, /120 ج\.م/);

    const snapshot = api.getAssistantResidentSnapshot(RESIDENTS[1], NOW);
    assert.equal(snapshot.subscription, 200);
    assert.equal(snapshot.paid, 50);
    assert.equal(snapshot.adjusted, 30);
    assert.equal(snapshot.outstanding, 120);
    assert.equal(snapshot.monthPayments.length, 1);
    assert.equal(snapshot.lastPayment.id, 'i2');

    const byWordApartment = api.answerAssistantQuery('شقة سبعة دفع كام؟', NOW);
    assert.equal(byWordApartment.id, 'resident');
    assert.match(byWordApartment.title, /شقة 7/);
});

test('ambiguous resident names ask for the apartment instead of guessing', () => {
    const { context, api } = createHarness();
    vm.runInContext(`state.residents.push({ id: 'r3', name: 'أحمد سيد', apartmentNumber: '9', monthlyAmount: 100, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' });`, context);
    const answer = api.answerAssistantQuery('أحمد دفع كام؟', NOW);
    assert.equal(answer.id, 'resident-choice');
    assert.match(answer.html, /شقة 3/);
    assert.match(answer.html, /شقة 9/);
    assert.match(answer.html, /حدد رقم الشقة/);
});

test('arrears answers explain the oldest unpaid month and longest delay', () => {
    const { context, api } = createHarness();
    const answer = api.answerAssistantQuery('مين عليه متأخرات؟', NOW);
    assert.equal(answer.id, 'arrears');
    assert.match(answer.html, /أقدم شهر غير مسدد/);
    assert.match(answer.html, /أطول مدة تأخر/);
});
test('arrears answers surface cumulative debt and handle the clean case', () => {
    const { context, api } = createHarness();
    vm.runInContext(`state.residents.push({ id: 'r-old', name: 'حسن قديم', apartmentNumber: '99', monthlyAmount: 50, billingStartMonth: '2020-01-01', createdAt: '2020-01-01T00:00:00.000Z' });`, context);
    const arrears = api.getAssistantArrearsSnapshot();
    assert.ok(arrears.totalDebt > 0);
    const answer = api.answerAssistantQuery('مين عليه متأخرات؟', NOW);
    assert.equal(answer.id, 'arrears');
    assert.match(answer.html, /شقة 99/);
    assert.match(answer.html, /حسن قديم/);
    assert.match(answer.html, /إجمالي المتأخرات/);

    vm.runInContext('state.residents = []; state.income = [];', context);
    const clean = api.answerAssistantQuery('مين عليه متأخرات؟', NOW);
    assert.match(clean.html, /مفيش أي متأخرات/);
    assert.equal(api.getAssistantArrearsSnapshot().totalDebt, 0);
});

test('cashbox answers show each fund and total liquidity', () => {
    const { api } = createHarness();
    const cash = api.getAssistantCashSnapshot();
    assert.equal(cash.total, 1550);
    const answer = api.answerAssistantQuery('رصيد الخزنة كام؟', NOW);
    assert.equal(answer.id, 'cashbox');
    assert.match(answer.html, /الخزنة الرئيسية/);
    assert.match(answer.html, /صندوق التطوير/);
    assert.match(answer.html, /صندوق الصيانة الطارئة/);
    assert.match(answer.html, /1,550 ج\.م/);
});

test('manager task list turns outstanding balances into prioritized follow-up actions', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('اعمل قائمة متابعة للمدير', NOW);
    assert.equal(answer.id, 'manager_tasks');
    assert.match(answer.title, /قائمة متابعة المدير/);
    assert.match(answer.html, /اتصالات التحصيل المقترحة|تحصيلات الشهر المقترحة/);
    assert.match(answer.html, /سارة حسن/);
    assert.match(answer.html, /اكتب «تقرير المتأخرات»/);
    assert.match(answer.html, /ليست إرسالًا تلقائيًا/);

    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    assert.notEqual(owner.api.answerAssistantQuery('مهام المدير', NOW).id, 'manager_tasks');
});

test('chat answers multiple manager questions in one structured response', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('اعمل ملخص نوفمبر 2026 وقولي التحصيل والمتأخرات', NOW);
    assert.equal(answer.id, 'compound');
    assert.equal(answer.title, 'إجابة مجمعة');
    assert.match(answer.html, /ملخص نوفمبر 2026/);
    assert.match(answer.html, /إجمالي التحصيل|التحصيل/);
    assert.match(answer.html, /إجمالي المتأخرات/);
    assert.match(answer.html, /سؤال متابعة طبيعي/);
});

test('assistant normalizes Egyptian colloquial aliases before intent detection', () => {
    const { api } = createHarness();
    assert.equal(api.answerAssistantQuery('دلوقتي كام في الخزنة؟', NOW).id, 'cashbox');
    assert.equal(api.answerAssistantQuery('الفلوس راحت فين؟', NOW).id, 'expenses');
    assert.equal(api.answerAssistantQuery('مين لسه مادفعش؟', NOW).id, 'month_unpaid');
    assert.equal(api.answerAssistantQuery('دفعوا ازاي؟', NOW).id, 'payment_breakdown');
});

test('assistant combines colloquial questions across liquidity, expenses and arrears', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('عايز أعرف فلوسنا راحت فين وكمان مين لسه مادفعش ورصيد الصندوق كام؟', NOW);
    assert.equal(answer.id, 'compound');
    assert.match(answer.html, /المصروفات/);
    assert.match(answer.html, /المتأخرات/);
    assert.match(answer.html, /الخزنة|الصندوق/);
});

test('assistant understands terse subjects and controls report detail level', () => {
    const { api } = createHarness();
    const expensePlan = api.buildAssistantQueryPlan('كهرباء', NOW);
    assert.equal(Array.from(expensePlan.intentIds).join(','), 'expenses');
    assert.equal(expensePlan.expenseCategory, 'كهرباء');
    assert.equal(expensePlan.responseMode, 'summary');

    const electricity = api.answerAssistantQuery('كهرباء', NOW);
    assert.equal(electricity.id, 'expenses');
    assert.match(electricity.title, /كهرباء/);
    assert.match(electricity.html, /كهرباء/);
    assert.doesNotMatch(electricity.html, /نظافة/);

    const brief = api.answerAssistantQuery('تقرير مختصر عن المدفوع', NOW);
    assert.equal(brief.id, 'income');
    assert.doesNotMatch(brief.html, /سارة حسن/);
    assert.match(brief.html, /ملخص سريع/);

    const detailed = api.answerAssistantQuery('تقرير مفصل عن المصروفات', NOW);
    assert.equal(detailed.id, 'expenses');
    assert.match(detailed.title, /تفاصيل/);
    assert.match(detailed.html, /كهرباء/);
    assert.match(detailed.html, /٢٠٢٦|2026/);

    const commonTypo = api.answerAssistantQuery('تقري مفلص عن المصروفات', NOW);
    assert.equal(commonTypo.id, 'expenses');
    assert.match(commonTypo.title, /تفاصيل/);
});

test('compound detailed report requests preserve detail in income and expense sections', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('تقرير مفصل عن التحصيلات والمصروفات في نوفمبر 2026', NOW);

    assert.equal(answer.id, 'compound');
    assert.match(answer.html, /تحصيل نوفمبر 2026 · تفاصيل/);
    assert.match(answer.html, /مصروفات نوفمبر 2026 · تفاصيل/);
    assert.match(answer.html, /أحمد علي/);
    assert.match(answer.html, /سارة حسن/);
    assert.match(answer.html, /نظافة/);
    assert.match(answer.html, /كهرباء/);
    assert.doesNotMatch(answer.html, /صيانة أسانسير/);
});

test('stored markup in a payment method is escaped in the detailed payment breakdown', () => {
    const { context, api } = createHarness(false);
    vm.runInContext(`
        state.defaultSubscription = 100;
        state.residents = [{
            id: 'r1', name: 'أحمد علي', apartmentNumber: '3',
            monthlyAmount: 100, billingStartMonth: '2026-01-01',
            createdAt: '2026-01-01T00:00:00.000Z'
        }];
        state.income = [{
            id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 100,
            purposeCode: 'subscription', cashAccountCode: 'main',
            paymentMethod: '<img src=x onerror=alert(1)>',
            date: '2026-11-03T10:00:00.000Z'
        }];
        state.expenses = [];
    `, context);
    const answer = api.rawAnswerAssistantQuery('تقرير مفصل عن التحصيل في نوفمبر 2026', NOW);
    assert.equal(answer.id, 'income');
    assert.match(answer.title, /تفاصيل/, 'the detailed branch renders the per-row lines');
    assert.doesNotMatch(answer.html, /<img src=x/, 'stored markup must not render as HTML');
    assert.match(answer.html, /&lt;img src=x onerror=alert\(1\)&gt;/, 'the payment method renders escaped');
});

test('assistant fixed evaluation set keeps intent, period, apartment and role scope accurate', () => {
    const results = [];
    for (const example of assistantEvaluation.cases) {
        const identity = example.role === 'owner'
            ? { role: 'owner', residentId: 'r1', ownerScoped: true }
            : { role: 'manager' };
        const { api } = createHarness(true, identity);
        const plan = api.buildAssistantQueryPlan(example.query, NOW);
        const actual = {
            intentIds: plan.intentIds,
            periodLabel: plan.period.label,
            scope: plan.scope,
            scopeViolation: Boolean(plan.scopeViolation),
            apartmentNumber: plan.apartment ? String(plan.apartment.number) : null
        };
        const expected = {
            intentIds: example.intentIds,
            periodLabel: example.periodLabel,
            scope: example.scope,
            scopeViolation: Boolean(example.scopeViolation),
            apartmentNumber: example.apartmentNumber || null
        };
        const answer = api.answerAssistantQuery(example.query, NOW);
        const failures = [];
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
            failures.push(`plan expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
        }
        if (example.responseId && answer.id !== example.responseId) {
            failures.push(`response expected ${example.responseId}, got ${answer.id}`);
        }
        if (example.responseMode && plan.responseMode !== example.responseMode) {
            failures.push(`response mode expected ${example.responseMode}, got ${plan.responseMode}`);
        }
        if (Object.prototype.hasOwnProperty.call(example, 'expenseCategory') && plan.expenseCategory !== example.expenseCategory) {
            failures.push(`expense category expected ${example.expenseCategory}, got ${plan.expenseCategory}`);
        }
        if (answer.id === 'compound') {
            const renderedIntents = Array.from(answer.html.matchAll(/data-assistant-intent="([^"]+)"/g), match => match[1]);
            if (JSON.stringify(renderedIntents) !== JSON.stringify(plan.intentIds)) {
                failures.push(`compound sections rendered as ${JSON.stringify(renderedIntents)}`);
            }
        }
        results.push({
            id: example.id,
            role: example.role,
            critical: Boolean(example.critical),
            passed: failures.length === 0,
            failures,
            expected,
            actual,
            responseId: answer.id
        });
    }
    const passed = results.filter(result => result.passed).length;
    const failed = results.length - passed;
    const passRate = results.length ? passed / results.length : 0;
    const criticalFailures = results.filter(result => result.critical && !result.passed).map(result => result.id);
    const minimumPassRate = Number(assistantEvaluation.minimumPassRate || 0.95);
    const report = {
        version: assistantEvaluation.version,
        generatedAt: new Date().toISOString(),
        total: results.length,
        passed,
        failed,
        passRate,
        minimumPassRate,
        criticalFailures,
        cases: results
    };
    const reportDirectory = path.join(root, 'test-results');
    fs.mkdirSync(reportDirectory, { recursive: true });
    fs.writeFileSync(path.join(reportDirectory, 'assistant-evaluation.json'), `${JSON.stringify(report, null, 2)}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) {
        const failedRows = results.filter(result => !result.passed)
            .map(result => `| ${result.id} | ${result.critical ? 'critical' : 'regular'} | ${result.failures.join('<br>')} |`)
            .join('\n');
        const summary = [
            '## Assistant evaluation gate',
            '',
            `- Result: **${passed}/${results.length} passed (${(passRate * 100).toFixed(1)}%)**`,
            `- Required: **${(minimumPassRate * 100).toFixed(1)}%**`,
            `- Critical failures: **${criticalFailures.length}**`,
            '',
            failedRows ? '| Case | Severity | Failure |\n| --- | --- | --- |\n' + failedRows : 'All evaluation cases passed.'
        ].join('\n');
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
    }
    assert.equal(assistantEvaluation.version, 2);
    assert.ok(assistantEvaluation.cases.length >= 65, 'the fixed evaluation set should cover all 65 documented scenarios');
    assert.deepEqual(criticalFailures, [], `critical assistant evaluation cases failed: ${criticalFailures.join(', ')}`);
    assert.ok(passRate >= minimumPassRate, `assistant evaluation pass rate ${(passRate * 100).toFixed(1)}% is below ${(minimumPassRate * 100).toFixed(1)}%:\n${results.filter(result => !result.passed).map(result => `${result.id}: ${result.failures.join('; ')}`).join('\n')}`);
});

test('adjustment answers scope by month and separate waivers from discounts', () => {
    const { api } = createHarness();
    const november = api.answerAssistantQuery('الإعفاءات والتخفيضات', NOW);
    assert.equal(november.id, 'adjustments');
    assert.match(november.html, /إجمالي الإعفاءات/);
    assert.match(november.html, /30 ج\.م/);
    assert.match(november.html, /سارة حسن/);
    assert.doesNotMatch(november.html, /أحمد علي/);

    const october = api.answerAssistantQuery('إعفاءات أكتوبر 2026', NOW);
    assert.match(october.html, /إجمالي التخفيضات/);
    assert.match(october.html, /10 ج\.م/);
    assert.match(october.html, /أحمد علي/);
});

test('the local knowledge center explains privacy, read-only behavior and role scope', () => {
    const { api } = createHarness();
    const knowledge = api.answerAssistantQuery('مين يقدر يشوف البيانات؟', NOW);
    assert.equal(knowledge.id, 'knowledge');
    assert.match(knowledge.html, /محليًا/);
    assert.match(knowledge.html, /قراءة فقط/);
    assert.match(knowledge.html, /صلاحيات المدير/);

    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const ownerKnowledge = owner.api.answerAssistantQuery('إزاي أستخدم عم عبده؟', NOW);
    assert.equal(ownerKnowledge.id, 'knowledge');
    assert.match(ownerKnowledge.html, /بيانات الشقق الأخرى/);
    assert.doesNotMatch(ownerKnowledge.html, /رصيد الخزنة|إجمالي تحصيل/);
});
test('recent movements, building data, reports guide and help intents answer', () => {
    const { api } = createHarness();
    const recent = api.answerAssistantQuery('آخر الحركات', NOW);
    assert.equal(recent.id, 'recent');
    assert.match(recent.html, /آخر التحصيلات/);
    assert.match(recent.html, /آخر المصروفات/);
    assert.match(recent.html, /نظافة/);

    const building = api.answerAssistantQuery('بيانات العمارة', NOW);
    assert.equal(building.id, 'building');
    assert.match(building.html, /عمارة النور/);
    assert.match(building.html, /أ\. محمد/);
    assert.match(building.html, /شقق مسجلة في التطبيق/);
    assert.match(building.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), /2 من 20/, 'registered apartments are shown against the building capacity');

    const reports = api.answerAssistantQuery('التقارير', NOW);
    assert.equal(reports.id, 'reports');
    assert.match(reports.html, /اطلب التقرير بصيغة طبيعية/);
    assert.match(reports.html, /CSV/);

    const help = api.answerAssistantQuery('بتعرف تعمل ايه؟', NOW);
    assert.equal(help.id, 'help');
    assert.match(help.html, /ملخص الشهر/);
    assert.match(help.html, /المتأخرات/);
});

test('greeting, thanks, unknown and suggestions stay friendly and safe', () => {
    const { api } = createHarness();
    const greeting = api.answerAssistantQuery('السلام عليكم', NOW);
    assert.equal(greeting.id, 'greeting');
    assert.match(greeting.html, /عم عبده البواب/);
    assert.match(greeting.html, /نوفمبر 2026/);

    const thanks = api.answerAssistantQuery('شكرا يا عم عبده', NOW);
    assert.equal(thanks.id, 'thanks');

    const unknown = api.answerAssistantQuery('ازرق', NOW);
    assert.equal(unknown.id, 'unknown');
    assert.match(unknown.title, /ماوصلتش/);
    assert.match(unknown.html, /ماوصلتش للمقصود يا باشا/);

    assert.doesNotMatch(assistantSource, /ASSISTANT_SUGGESTIONS/);
    assert.equal(api.ASSISTANT_NAME, 'عم عبده البواب');
});

test('resident names and notes are escaped before they reach the chat bubble', () => {
    const { context, api } = createHarness();
    vm.runInContext(`state.residents[0].name = '<img src=x onerror="alert(1)">';`, context);
    const answer = api.answerAssistantQuery('شقة 3', NOW);
    const renderedTitle = api.assistantEscape(answer.title);
    assert.doesNotMatch(renderedTitle, /<img/i);
    assert.match(renderedTitle, /&lt;img/);
});

test('answers are empty-state safe when no residents or transactions exist', () => {
    const { api } = createHarness(false);
    const summary = api.answerAssistantQuery('ملخص الشهر', NOW);
    assert.equal(summary.id, 'summary');
    assert.match(summary.html, /0 ج\.م/);

    const greeting = api.buildAssistantGreetingHtml(NOW);
    assert.match(greeting, /لسه مفيش شقق مسجلة/);

    const income = api.answerAssistantQuery('تحصيل نوفمبر 2026', NOW);
    assert.match(income.html, /مفيش تحصيلات مسجلة/);

    const expenses = api.answerAssistantQuery('مصروفات نوفمبر 2026', NOW);
    assert.match(expenses.html, /مفيش مصروفات مسجلة/);
});

test('the doorman remembers the discussed period and reuses it for follow-ups', () => {
    const { api } = createHarness();
    assert.equal(api.hasAssistantTimeHint('تحصيل أكتوبر 2026'), true);
    assert.equal(api.hasAssistantTimeHint('ومصروفات؟'), false);

    const october = api.answerAssistantQuery('تحصيل أكتوبر 2026', NOW);
    assert.equal(october.id, 'income');

    const followUp = api.answerAssistantQuery('ومصروفات؟', NOW);
    assert.equal(followUp.id, 'expenses');
    assert.match(followUp.title, /أكتوبر 2026/, 'the follow-up stays in the month already on screen');
    assert.match(followUp.html, /صيانة أسانسير/);

    const explicit = api.answerAssistantQuery('مصروفات الشهر', NOW);
    assert.match(explicit.title, /نوفمبر 2026/, 'an explicit month still wins over memory');
});

test('follow-up suggestions remain available as response metadata without rendering clickable chips', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('ملخص أكتوبر 2026', NOW);
    assert.deepEqual(Array.from(answer.followUps, item => item.query), ['مصروفات أكتوبر 2026', 'مين عليه متأخرات؟', 'رصيد الخزنة كام؟']);
    assert.doesNotMatch(answer.html, /class="assistant-followups"/);
    assert.doesNotMatch(answer.html, /data-assistant-query=/);

    const unscoped = api.buildAssistantFollowUps('income', { type: 'year', label: 'سنة 2026', months: [] });
    assert.equal(unscoped[0].query, 'مصروفات الشهر', 'a year period has no single month to name');
    unscoped.forEach(item => assert.ok(item.label && item.query));
});

test('a pronoun after a unit question keeps talking about the same resident', () => {
    const { api } = createHarness();
    assert.equal(api.answerAssistantQuery('شقة 7 دفع كام؟', NOW).id, 'resident');

    const followUp = api.answerAssistantQuery('هو دفع كام؟', NOW);
    assert.equal(followUp.id, 'resident');
    assert.match(followUp.title, /سارة حسن/);

    assert.equal(api.assistantFollowsResident('هو متأخر من قد إيه؟'), true);
    assert.equal(api.assistantFollowsResident('مين عليه متأخرات؟'), false);
});

test('the chat and its context survive a reopen and reset wipes both', () => {
    const { context, api, storage } = createHarness();
    api.appendAssistantMessage('user', '<p>سؤال</p>');
    api.answerAssistantQuery('تحصيل أكتوبر 2026', NOW);
    assert.equal(JSON.parse(storage.getItem('manzil-assistant-chat:building-1:manager')).length, 1);
    assert.match(storage.getItem('manzil-assistant-context:building-1:manager'), /أكتوبر 2026/);

    vm.runInContext('assistantChat = []; assistantContext = { period: null, residentId: null };', context);
    api.restoreAssistantSession();
    assert.equal(api.chatSnapshot().length, 1);
    assert.equal(api.contextSnapshot().period.label, 'أكتوبر 2026');
    assert.match(api.answerAssistantQuery('ومصروفات؟', NOW).title, /أكتوبر 2026/);

    vm.runInContext(`
        assistantChat = [];
        assistantContext = { period: null, residentId: null };
        resetAssistantChat();
    `, context);
    assert.equal(JSON.parse(storage.getItem('manzil-assistant-context:building-1:manager')).period, null);
    assert.equal(api.chatSnapshot().length, 1, 'reset leaves only the fresh greeting');
});

test('a resumed remote chat restores its period context without leaking it to a new identity', async () => {
    const { context, api } = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.window = sandbox;
            sandbox.manzilAssistantChatStore = {
                load: async () => ({
                    messages: [{ sender_type: 'assistant', body: '<p>ملخص أكتوبر 2026</p>' }],
                    context: { period: { type: 'month', label: 'أكتوبر 2026', months: ['أكتوبر 2026'] }, residentId: 'r1' }
                })
            };
        }
    });
    await api.hydrateAssistantChatFromRemote();

    assert.equal(api.contextSnapshot().period.label, 'أكتوبر 2026');
    assert.match(api.answerAssistantQuery('ومصروفات؟', NOW).title, /أكتوبر 2026/, 'the follow-up stays in the resumed period');
    assert.equal(api.remoteStateSnapshot().hydrated, true);

    api.resetAssistantSessionForAuthChange();
    assert.equal(api.contextSnapshot().period, null, 'a different authenticated identity starts without the previous period');
    assert.equal(api.chatSnapshot().length, 0, 'and without the previous transcript');
});

test('an empty remote store keeps the transcript saved on this device', async () => {
    const { api } = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.window = sandbox;
            sandbox.manzilAssistantChatStore = { load: async () => ({ messages: [], context: {} }) };
        }
    });
    api.appendAssistantMessage('user', '<p>سؤال محفوظ على الجهاز</p>');
    const loaded = await api.hydrateAssistantChatFromRemote();
    assert.equal(loaded, false, 'an empty store is not a cleared chat');
    assert.equal(api.chatSnapshot().length, 1, 'the local transcript survives the empty load');
    assert.equal(api.remoteStateSnapshot().hydrated, true, 'and later messages still persist remotely');
});

test('a chat cleared on the server is cleared on this device too', async () => {
    const { api, storage } = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.window = sandbox;
            sandbox.manzilAssistantChatStore = {
                load: async () => ({ messages: [], context: { chat_epoch: 'epoch-2' }, cleared: true })
            };
        }
    });
    api.appendAssistantMessage('user', '<p>رسالة قديمة</p>');
    assert.equal(api.chatSnapshot().length, 1);
    const loaded = await api.hydrateAssistantChatFromRemote();
    assert.equal(loaded, true);
    assert.equal(api.chatSnapshot().length, 0, 'the cleared chat replaces the stale local transcript');
    assert.equal(JSON.parse(storage.getItem('manzil-assistant-chat:building-1:manager')).length, 0);
    assert.equal(storage.getItem('manzil-assistant-cleared:building-1:manager'), '1', 'the cleared state is kept locally');
    assert.equal(JSON.parse(storage.getItem('manzil-assistant-chat-superseded:building-1:manager')).length, 1, 'the wiped transcript is kept aside, not destroyed');
});

test('a cleared chat is not resurrected by a remote history the clear never reached', async () => {
    const events = [];
    const { api, storage } = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.window = sandbox;
            sandbox.manzilAssistantChatStore = {
                load: async () => ({ messages: [{ sender_type: 'assistant', body: '<p>رسالة محذوفة</p>' }], context: {} }),
                clear: async () => { events.push('clear'); return true; }
            };
        }
    });
    api.appendAssistantMessage('user', '<p>قديم</p>');
    storage.setItem('manzil-assistant-cleared:building-1:manager', '1');
    const loaded = await api.hydrateAssistantChatFromRemote();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(loaded, true);
    assert.equal(api.chatSnapshot().length, 0, 'the deleted transcript must not come back');
    assert.deepEqual(events, ['clear'], 'the clear is retried so the server catches up');
});

test('writing again after a clear stops treating the chat as cleared', () => {
    const { api, storage } = createHarness();
    api.resetAssistantChat();
    assert.equal(storage.getItem('manzil-assistant-cleared:building-1:manager'), '1', 'a cleared chat is marked');
    api.appendAssistantMessage('user', '<p>سؤال جديد</p>', 'سؤال جديد');
    assert.equal(storage.getItem('manzil-assistant-cleared:building-1:manager'), null, 'new content makes the marker stale');
});

test('starting a new chat clears remote history before later messages are appended', async () => {
    const events = [];
    let releaseClear;
    const clearGate = new Promise(resolve => { releaseClear = resolve; });
    const { context, api } = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.window = sandbox;
            sandbox.manzilAssistantChatStore = {
                clear: async () => { events.push('clear-start'); await clearGate; events.push('clear-done'); return true; },
                append: async (_sender, body) => { events.push(`append:${body}`); }
            };
        }
    });
    vm.runInContext('assistantRemoteHydrated = true', context);
    api.resetAssistantChat();
    api.appendAssistantMessage('user', '<p>سؤال جديد</p>', 'سؤال جديد');
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(events, ['clear-start'], 'new messages wait behind the durable clear marker');
    releaseClear();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(events, ['clear-start', 'clear-done', 'append:سؤال جديد']);
    assert.equal(api.chatSnapshot().length, 2, 'the local chat contains only its greeting and the new message');
});

test('a tampered chat log is neutralised instead of rendered or silently lost', () => {
    const { api, storage } = createHarness();
    storage.setItem('manzil-assistant-chat:building-1:manager', JSON.stringify([
        { role: 'bot', html: '<img src=x onerror="alert(1)">' },
        { role: 'bot', html: '<script>alert(1)</script>' },
        { role: 'bot', html: '<p class="assistant-hello">رد سليم</p>' }
    ]));
    api.restoreAssistantSession();
    assert.equal(api.chatSnapshot().length, 3, 'the readable history survives a tampered entry');
    assert.match(api.chatSnapshot()[0].html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
    assert.match(api.chatSnapshot()[1].html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(api.chatSnapshot()[2].html, /رد سليم/);
    api.chatSnapshot().forEach(item => assert.equal(api.isSafeAssistantHtml(item.html), true));
});

test('live action and voice buttons are kept out of stored history without losing the message', () => {
    const { context, api } = createHarness();
    const preview = '<div class="assistant-action-preview"><p class="assistant-notice-preview">مراجعة حذف</p>'
        + '<button type="button" class="assistant-action-confirm" data-on="click" data-action="confirmAssistantMutationDelete">تأكيد الحذف</button></div>';
    const voice = '<div class="assistant-voice-note" data-voice-note="note-1">'
        + '<button type="button" class="assistant-voice-play" data-on="click" data-action="assistantVoicePlayNote" data-args=\'["note-1"]\'>▶</button>'
        + '<span class="assistant-voice-duration">0:07</span></div><p class="assistant-voice-transcript">سجل تحصيل 100</p>';
    api.appendAssistantMessage('bot', preview);
    api.appendAssistantMessage('user', voice, 'سجل تحصيل 100');
    const stored = api.chatSnapshot();
    assert.equal(stored.length, 2);
    stored.forEach(item => {
        assert.doesNotMatch(item.html, /<button/i);
        assert.equal(api.isSafeAssistantHtml(item.html), true);
    });
    assert.match(stored[0].html, /مراجعة حذف/);
    assert.match(stored[0].html, /صلاحية أزرار المراجعة انتهت/);
    assert.match(stored[1].html, /سجل تحصيل 100/);

    vm.runInContext('assistantChat = [];', context);
    api.restoreAssistantSession();
    assert.equal(api.chatSnapshot().length, 2);
    assert.doesNotMatch(JSON.stringify(api.chatSnapshot()), /<button/i);
});

test('the manager is «يا باشا» and an owner is called by first name', () => {
    const named = createHarness(true, { role: 'manager', profileName: 'محمود سمير' });
    assert.match(named.api.buildAssistantGreetingHtml(NOW), /(?:صباح الخير|مساء الخير|سهرة سعيدة) يا باشا[،,]/);
    assert.match(named.api.answerAssistantQuery('شكرا', NOW).html, /تحت أمرك يا باشا/);

    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    assert.match(owner.api.buildAssistantGreetingHtml(NOW), /(?:صباح الخير|مساء الخير|سهرة سعيدة) يا أحمد[،,]/);

    const anonymous = createHarness(true, { role: 'manager', profileName: null });
    assert.equal(anonymous.api.assistantAddress(), 'يا باشا', 'an unnamed account keeps the generic address');
});

test('an owner bill answer covers their own apartment and their own due window', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const bill = api.answerAssistantQuery('عليّا كام في أكتوبر 2026؟', NOW);
    assert.equal(bill.id, 'my_bill');
    assert.match(bill.title, /أكتوبر 2026/);
    assert.match(bill.html, /شقة 3/);
    assert.match(bill.html, /يوم 5 من كل شهر/);
    assert.match(bill.html, /فترة السماح/);
    assert.doesNotMatch(bill.html, /سارة/, 'an owner never sees another resident');

    const followUp = api.answerAssistantQuery('عليّا كام؟', NOW);
    assert.match(followUp.title, /أكتوبر 2026/, 'the month just discussed carries over');
    const fresh = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    assert.match(fresh.api.answerAssistantQuery('عليّا كام؟', NOW).title, /نوفمبر 2026/);
    assert.equal(api.detectOwnerAssistantIntent(api.normalizeAssistantArabic('مين عليه متأخرات')), 'owner_scope', 'a third-person arrears question is management-only');
    assert.equal(fresh.api.answerAssistantQuery('مين عليه متأخرات؟', NOW).id, 'owner_scope');
});

test('the owner assistant never guesses another apartment when the identity is missing', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'missing' });
    const bill = api.answerAssistantQuery('عليّا كام؟', NOW);
    assert.equal(bill.id, 'owner_scope');
    assert.match(bill.html, /مفيش شقة/);
    assert.doesNotMatch(bill.html, /أحمد|سارة|شقة 3|شقة 7/, 'an unmatched owner identity must never fall back to another unit');
});

test('an owner assistant reads only the apartment bound to its resident id', () => {
    const { context, api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r2' });
    vm.runInContext(`state.residents = ${JSON.stringify(RESIDENTS)};`, context);
    const bill = api.answerAssistantQuery('عليّا كام؟', NOW);
    assert.equal(bill.id, 'my_bill');
    assert.match(bill.html, /شقة 7/);
    assert.doesNotMatch(bill.html, /أحمد|شقة 3/, 'even with a wider resident read the owner stays on their own unit');
});

test('owners cannot request the manager executive summary', () => {
    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const answer = owner.api.answerAssistantQuery('ملخص تنفيذي نوفمبر 2026', NOW);
    assert.equal(answer.id, 'owner_scope');
    assert.doesNotMatch(answer.html, /إجمالي السيولة|إجمالي المتأخرات/);
});
test('building-wide questions are refused for owners instead of answered with their slice', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    for (const query of ['إجمالي تحصيل العمارة', 'مصروفات الشهر', 'رصيد الخزنة كام؟', 'تقرير المالك', 'عدد السكان']) {
        const answer = api.answerAssistantQuery(query, NOW);
        assert.equal(answer.id, 'owner_scope', query);
        assert.match(answer.html, /دي تخص إدارة العمارة|بتظهر في حسابك/);
        assert.doesNotMatch(answer.html, /1,200|390|200\.00/, 'no building aggregate leaks into the refusal');
    }
    assert.equal(api.answerAssistantQuery('الفلوس راحت فين؟', NOW).id, 'owner_scope');
    const adjustments = api.answerAssistantQuery('الإعفاءات والتخفيضات', NOW);
    assert.equal(adjustments.id, 'my_adjustments');
    assert.doesNotMatch(adjustments.html, /سارة|خصم أخوة/);
});

test('owners get receipts, due dates, payment methods, notices, notifications and the manager', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    assert.equal(api.answerAssistantQuery('إيصالاتي', NOW).id, 'my_receipts');
    assert.doesNotMatch(api.answerAssistantQuery('إيصالاتي', NOW).html, /سارة|200\.00/, 'only their own payments');
    const lastPayment = api.answerAssistantQuery('إيه آخر دفعة دفعتها؟', NOW);
    assert.equal(lastPayment.id, 'my_receipts');
    assert.match(lastPayment.title, /آخر دفعة/);
    assert.doesNotMatch(lastPayment.html, /سارة|الإدارة/, 'own last payment only, no management-scope refusal');
    assert.equal(api.answerAssistantQuery('آخر يوم للدفع كام؟', NOW).id, 'my_due_date');
    assert.equal(api.answerAssistantQuery('أقدر أدفع بإيه؟', NOW).id, 'payment_methods');
    const methods = api.answerAssistantQuery('طرق الدفع المتاحة', NOW).html;
    assert.match(methods, /تحويل بنكي/);
    assert.match(methods, /InstaPay/);
    assert.doesNotMatch(methods, /فودافون كاش/, 'a disabled method must not be offered');
    assert.equal(api.answerAssistantQuery('إعلانات المبنى', NOW).id, 'notices');
    assert.match(api.answerAssistantQuery('إعلانات المبنى', NOW).html, /قراءة العدادات/);
    assert.equal(api.answerAssistantQuery('إشعاراتي', NOW).id, 'my_notifications');
    assert.match(api.answerAssistantQuery('إشعاراتي', NOW).html, /إيصال جديد/);
    assert.equal(api.answerAssistantQuery('رقم المدير', NOW).id, 'contact');
    assert.match(api.answerAssistantQuery('رقم المدير', NOW).html, /href="tel:01000000000"/);
    assert.equal(api.answerAssistantQuery('بيانات شقتي', NOW).id, 'my_apartment');
});

test('an owner greeting and follow-ups stay inside their own scope', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const greeting = api.answerAssistantQuery('السلام عليكم', NOW);
    assert.equal(greeting.id, 'greeting');
    assert.match(greeting.html, /شقة 3/);
    assert.doesNotMatch(greeting.html, /1,200/, 'the owner greeting never shows cashbox balances');
    const labels = Array.from(api.buildAssistantFollowUps('my_bill', { type: 'month', label: 'نوفمبر 2026', months: ['نوفمبر 2026'] })
        .map(item => item.query));
    assert.deepEqual(labels, ['إيصالاتي', 'آخر يوم للدفع كام؟', 'عليّا متأخرات؟']);
    assert.equal(api.buildAssistantFollowUps('summary', { type: 'month', label: 'نوفمبر 2026', months: ['نوفمبر 2026'] }).length, 2, 'unknown ids fall back to owner suggestions');
});

test('assistant history is stored per identity so an owner never restores the manager chat', () => {
    const { context, api, storage } = createHarness();
    api.appendAssistantMessage('bot', '<p>رصيد الخزنة 1,200</p>');
    assert.ok(storage.map.has('manzil-assistant-chat:building-1:manager'));
    vm.runInContext(`
        currentUserRole = 'owner';
        currentResidentId = 'r1';
        assistantChat = [];
        assistantContext = { period: null, residentId: null };
    `, context);
    api.restoreAssistantSession();
    assert.equal(api.chatSnapshot().length, 0, 'the owner session starts clean');
    assert.ok(!storage.map.has('manzil-assistant-chat:building-1:owner-r1'));
});

test('manager assistant history is isolated by authenticated account', () => {
    const { context, api, storage } = createHarness();
    vm.runInContext(`activeSession = { user: { id: 'manager-a' } };`, context);
    api.appendAssistantMessage('bot', '<p>محادثة المدير الأول</p>');

    vm.runInContext(`
        activeSession = { user: { id: 'manager-b' } };
        assistantChat = [];
        assistantContext = { period: null, residentId: null };
    `, context);
    api.restoreAssistantSession();

    assert.equal(api.chatSnapshot().length, 0, 'a second manager starts with their own local history');
    assert.ok([...storage.map.keys()].some(key => key.includes('manager-a')), 'the first manager history remains in its own session key');
});

test('an auth change clears in-memory assistant context without deleting the previous account history', () => {
    const log = { innerHTML: 'رسائل الحساب السابق' };
    const input = { value: 'مدخل الحساب السابق' };
    const { context, api, storage } = createHarness(true, {}, {
        instrument: sandbox => {
            const originalGetElementById = sandbox.document.getElementById;
            sandbox.document.getElementById = id => id === 'assistantLog' ? log : id === 'assistantInput' ? input : originalGetElementById(id);
        }
    });
    vm.runInContext(`
        activeSession = { user: { id: 'manager-a' } };
        assistantContext = { period: { type: 'month', label: 'نوفمبر 2026', months: ['نوفمبر 2026'] }, residentId: 'r1' };
    `, context);
    vm.runInContext(`assistantChat = [{ role: 'bot', html: '<p>محادثة المدير الأول</p>' }]; persistAssistantChat();`, context);
    api.resetAssistantSessionForAuthChange();

    assert.equal(api.chatSnapshot().length, 0);
    assert.equal(api.contextSnapshot().period, null);
    assert.equal(log.innerHTML, '', 'the previous account transcript is removed from the page');
    assert.equal(input.value, '', 'the previous account draft is removed from the composer');
    assert.ok([...storage.map.keys()].some(key => key.includes('manager-a')), 'the first account history is retained under its own key');
    vm.runInContext(`activeSession = { user: { id: 'manager-b' } };`, context);
    api.restoreAssistantSession();
    assert.equal(api.chatSnapshot().length, 0, 'the next manager cannot restore the previous manager history');
});

test('queued assistant messages are discarded if authentication changes before persistence', async () => {
    const persistedAs = [];
    const { context, api } = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.window = sandbox;
            sandbox.activeSession = { user: { id: 'manager-a' } };
            sandbox.manzilAssistantChatStore = {
                append: async () => { persistedAs.push(sandbox.activeSession?.user?.id || null); }
            };
        }
    });
    vm.runInContext('assistantRemoteHydrated = true', context);
    api.appendAssistantMessage('user', '<p>سؤال المدير الأول</p>', 'سؤال المدير الأول');
    context.activeSession = { user: { id: 'manager-b' } };
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));

    assert.deepEqual(persistedAs, [], 'a queued message must not be written under a newly active manager account');
});

test('a queued history clear cannot clear the next authenticated account', async () => {
    const clearedAs = [];
    const { context, api } = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.window = sandbox;
            sandbox.activeSession = { user: { id: 'manager-a' } };
            sandbox.manzilAssistantChatStore = {
                clear: async () => { clearedAs.push(sandbox.activeSession?.user?.id || null); return true; }
            };
        }
    });
    vm.runInContext('assistantRemoteHydrated = true', context);
    api.resetAssistantChat();
    context.activeSession = { user: { id: 'manager-b' } };
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));

    assert.deepEqual(clearedAs, [], 'a delayed clear from manager A must not clear manager B remote history');
});

test('a late remote history load cannot replace the newly authenticated manager chat', async () => {
    const releases = new Map();
    const { context, api } = createHarness(true, {}, {
        instrument: sandbox => {
            sandbox.window = sandbox;
            sandbox.activeSession = { user: { id: 'manager-a' } };
            sandbox.manzilAssistantChatStore = {
                load: () => new Promise(resolve => releases.set(sandbox.activeSession.user.id, resolve))
            };
        }
    });
    const oldLoad = api.hydrateAssistantChatFromRemote();
    context.activeSession = { user: { id: 'manager-b' } };
    api.resetAssistantSessionForAuthChange();
    const newLoad = api.hydrateAssistantChatFromRemote();

    releases.get('manager-a')({ messages: [{ sender_type: 'assistant', body: '<p>سجل المدير الأول</p>' }], context: {} });
    await oldLoad;
    assert.equal(api.chatSnapshot().length, 0, 'the old request cannot render into the new account');
    assert.equal(api.remoteStateSnapshot().hydrating, true, 'the old request cannot clear the new account loading state');

    releases.get('manager-b')({ messages: [{ sender_type: 'assistant', body: '<p>سجل المدير الثاني</p>' }], context: {} });
    await newLoad;
    assert.match(api.chatSnapshot()[0].html, /سجل المدير الثاني/);
    assert.doesNotMatch(JSON.stringify(api.chatSnapshot()), /سجل المدير الأول/);
});

test('owners can open the assistant without manager rights', () => {
    assert.match(assistantSource, /function openAssistantModal\(\) \{[\s\S]{0,240}currentUserRole !== 'manager' && currentUserRole !== 'owner'/);
    assert.doesNotMatch(assistantSource, /function openAssistantModal\(\) \{[\s\S]{0,80}requireManager/, 'the assistant is no longer manager-only');
    assert.doesNotMatch(assistantSource, /ASSISTANT_SUGGESTIONS/);
    assert.match(assistantSource, /const map = assistantIsOwner\(\) \? ASSISTANT_FOLLOWUPS_OWNER : ASSISTANT_FOLLOWUPS;/);
    assert.match(supabaseSource, /\.select\('must_change_pin,theme_preference,full_name,phone'\)/, 'the display name and phone ride in with the profile');
    assert.match(supabaseSource, /currentProfileName = typeof profile\?\.full_name/);
    assert.match(stateSource, /var currentProfileName = null;/);
    assert.match(appSource, /if \(id !== 'pinLockModal' && !OWNER_ALLOWED_MODALS\.has\(id\) && !requireManager\(\)\) return;/);
    assert.match(appSource, /const OWNER_ALLOWED_MODALS = new Set\(\['assistantModal', 'ownerSettingsModal'\]\);/, 'owners may open only the assistant, its speech-download dialog and their own settings panel');
});

test('owner notices and notifications never surface the manager feed', () => {
    const { context, api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    vm.runInContext(`
        state.managerNotifications = [
            { id: 'mn1', title: 'سرّي للمدير', body: 'تفاصيل داخلية للمدير فقط', createdAt: '2026-11-13T08:00:00.000Z' }
        ];
    `, context);

    const notices = api.buildAssistantNoticesAnswer();
    assert.equal(notices.id, 'notices');
    assert.match(notices.html, /قراءة العدادات/, 'owners still get the building-wide announcements');
    assert.doesNotMatch(notices.html, /سرّي للمدير/, 'the manager feed never leaks into the owner notices tool');

    const notifications = api.buildAssistantOwnerNotificationsAnswer();
    assert.equal(notifications.id, 'my_notifications');
    assert.match(notifications.html, /إيصال جديد/);
    assert.doesNotMatch(notifications.html, /سرّي للمدير/, 'the owner notifications tool reads only the account-scoped store');
});

test('a manager never reads the owner notification store through the assistant', () => {
    const { context, api } = createHarness(true, { role: 'manager', profileName: 'أ. محمد' });
    vm.runInContext(`
        state.ownerNotifications = [
            { id: 'on9', title: 'إيصال جديد لأحمد', body: 'تم تسجيل دفعة نوفمبر', createdAt: '2026-11-04T08:00:00.000Z' }
        ];
    `, context);

    for (const query of ['إشعاراتي', 'ملخص الشهر', 'التحصيل', 'رصيد الخزنة كام؟', 'إعلانات المبنى', 'بيانات العمارة']) {
        const answer = api.answerAssistantQuery(query, NOW);
        assert.doesNotMatch(answer.html, /إيصال جديد لأحمد/, `${query} must never read the owner feed`);
    }
    assert.equal(api.detectAssistantIntent(api.normalizeAssistantArabic('إشعاراتي'), false), 'unknown', 'managers have no owner-notifications read tool');
});

test('owner and manager notification reads stay split at the source', () => {
    assert.match(supabaseSource, /currentUserRole === 'owner'[\s\S]{0,160}\.eq\('target_user_id', session\.user\.id\)/, 'owners load only their own notifications');
    assert.match(supabaseSource, /currentUserRole === 'manager'[\s\S]{0,180}\.is\('target_user_id', null\)/, 'managers load only the building-wide feed');
    assert.match(supabaseSource, /ownerNotifications: currentUserRole === 'owner'/, 'the owner store is filled for owners only');
    assert.match(supabaseSource, /managerNotifications: currentUserRole === 'manager'/);
    assert.match(assistantSource, /function buildAssistantNoticesAnswer\([\s\S]{0,240}state\.notices/, 'the notices tool reads the shared announcements list');
    assert.match(assistantSource, /function buildAssistantOwnerNotificationsAnswer\([\s\S]{0,240}state\.ownerNotifications/, 'the owner notifications tool reads the account-scoped store');
    assert.doesNotMatch(assistantSource, /state\.managerNotifications/, 'the two notification stores never mix inside the assistant');
});

test('assistant understands the full app guide and operational support sections', () => {
    const { api } = createHarness(true, { role: 'manager', profileName: 'أ. محمد' });
    const guide = api.answerAssistantQuery('وريني كل أقسام التطبيق', NOW);
    assert.equal(guide.id, 'app_guide');
    assert.match(guide.html, /النسخ الاحتياطي/);
    assert.match(guide.html, /المستأجر/);
    const settings = api.answerAssistantQuery('إعدادات ميعاد الاستحقاق وطرق الدفع', NOW);
    assert.equal(settings.id, 'settings');
    assert.match(settings.html, /فترة السماح/);
    const backup = api.answerAssistantQuery('إزاي أعمل باك اب؟', NOW);
    assert.equal(backup.id, 'backup');
    assert.match(backup.html, /لا ينشئ نسخة/);
});

test('assistant resolves colloquial previous-year and all-period requests', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const previousYear = api.answerAssistantQuery('تحصيل السنة اللي فاتت', NOW);
    assert.equal(previousYear.id, 'income');
    assert.match(previousYear.title, /سنة 2025/);
    const allPeriods = api.answerAssistantQuery('إجمالي عام للمصروفات', NOW);
    assert.equal(allPeriods.id, 'expenses');
    assert.match(allPeriods.title, /كل الفترات/);
});

test('owner questions about manager settings and backups remain scoped', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    for (const query of ['إعدادات العمارة', 'النسخة الاحتياطية', 'سجل التدقيق']) {
        assert.equal(api.answerAssistantQuery(query, NOW).id, 'owner_scope', query);
    }
});

// Feature-branch audit and mutation regression coverage retained during the merge.

test('assistant answers stay read-only until the manager confirms in an official form', () => {
    // Producing an answer or draft must leave `state` untouched. Mutations remain
    // in the existing manager forms and are never written directly by the chat.
    const snapshotState = context => JSON.stringify(vm.runInContext('state', context));

    const manager = createHarness(true);
    const managerBefore = snapshotState(manager.context);
    const managerQueries = [
        'ملخص أكتوبر 2026', 'ملخص نوفمبر 2026', 'مين عليه متأخرات؟', 'رصيد الخزنة كام؟',
        'تحصيل الشهر', 'مصروفات الشهر', 'الإعفاءات والتخفيضات', 'بيانات العمارة', 'آخر الحركات',
        'سجّل دفعة لأحمد', 'أضف مصروف كهرباء', 'احذف مصروف النظافة', 'اعمل إيصال لأحمد', 'عدّل مصروف'
    ];
    for (const query of managerQueries) {
        const answer = manager.api.answerAssistantQuery(query, NOW);
        assert.ok(answer && typeof answer.html === 'string', `"${query}" is answered without throwing`);
    }
    assert.equal(snapshotState(manager.context), managerBefore, 'answering never mutates application state');

    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const ownerBefore = snapshotState(owner.context);
    for (const query of ['عليّا كام الشهر ده؟', 'إيصالاتي', 'إعلانات المبنى', 'إشعاراتي', 'رقم المدير', 'سجّل دفعة', 'احذف مصروف']) {
        owner.api.answerAssistantQuery(query, NOW);
    }
    assert.equal(snapshotState(owner.context), ownerBefore, 'owner answers are read-only too');

    // Source-level: the assistant owns no write primitive at all.
    assert.doesNotMatch(assistantSource, /\bstate\s*(?:\.\s*[\w$]+|\[[^\]]+\])\s*=(?!=)/, 'the assistant never assigns into `state`');
    assert.doesNotMatch(assistantSource, /supabaseClient|\.rpc\(|\.from\(\s*['"][^'"]*['"]\s*\)[\s\S]{0,40}\.(?:insert|update|upsert|delete)\b/, 'no database write path is reachable');
    assert.doesNotMatch(assistantSource, /\b(?:addIncome|addExpense|saveState|persistState|deleteResident|deleteIncome|deleteExpense)\s*\(/, 'no mutation helpers are wired into the assistant');
});
test('assistant operations use one explicit form confirmation and add request-linked audit details', () => {
    const { context, api } = createHarness(true);
    const command = 'سجّل تحصيل 500 جنيه من سارة حسن شقة 7 عن نوفمبر 2026 نقدي في الخزنة الرئيسية';
    const before = JSON.stringify(vm.runInContext('state', context));
    assert.equal(api.answerAssistantQuery(command, NOW).id, 'operation-preview');
    assert.equal(JSON.stringify(vm.runInContext('state', context)), before, 'preview does not mutate app state');

    vm.runInContext('toast = () => {}', context);
    vm.runInContext('globalThis.openAssistantIncomeDraft = () => true', context);
    assert.equal(api.openAssistantOperation(), true, 'the preview opens the existing income form');
    const requestId = api.assistantOperationRequestId('income');
    assert.equal(requestId, 'test-id');
    assert.equal(api.requireAssistantOperationReadyForCommit('income'), true);
    assert.equal(api.beginAssistantOperationCommit('income'), requestId, 'the official form becomes the single final confirmation point');
    assert.equal(api.beginAssistantOperationCommit('income'), false, 'a second click while saving is blocked');

    api.logAction('تحصيل اشتراك', 'سارة حسن - 500 ج.م');
    const audit = vm.runInContext('state.auditLogs[0].details', context);
    assert.match(audit, /المصدر: عم عبده/);
    assert.match(audit, /مرجع الطلب: test-id/);
    assert.match(audit, /طلب المدير: سجّل تحصيل 500 جنيه من سارة حسن شقة 7 عن نوفمبر 2026/);

    assert.equal(api.completeAssistantOperation(requestId), true, 'a confirmed save clears its assistant context');
    api.logAction('مصروف', 'كهرباء - 50 ج.م');
    assert.equal(vm.runInContext('state.auditLogs[0].details', context), 'كهرباء - 50 ج.م', 'ordinary operations are not mislabeled as assistant work');
});
test('an ambiguous assistant save remains locked after closing the form until the manager refreshes', () => {
    const { context, api } = createHarness(true);
    vm.runInContext('toast = () => {}', context);
    api.answerAssistantQuery('أضف مصروف كهرباء 800 جنيه عن نوفمبر 2026', NOW);
    vm.runInContext('globalThis.openAssistantExpenseDraft = () => true', context);
    assert.equal(api.openAssistantOperation(), true);
    const requestId = api.assistantOperationRequestId('expense');
    assert.equal(api.beginAssistantOperationCommit('expense'), requestId);
    api.markAssistantOperationSaveUncertain(requestId);
    assert.equal(api.requireAssistantOperationReadyForCommit('expense'), false);
    api.clearAssistantOperationContext();
    assert.equal(api.assistantOperationRequestId('expense'), requestId, 'closing the form does not discard an unresolved idempotency key');
    api.resetAssistantSessionForAuthChange();
    assert.equal(api.assistantOperationRequestId('expense'), requestId, 'an auth reset also preserves the unresolved idempotency key');
    assert.equal(api.answerAssistantQuery('سجّل تحصيل 100 جنيه من أحمد شقة 3', NOW).id, 'operation-pending');
});
test('all assistant-origin financial forms share the same request-id commit and audit path', () => {
    for (const type of ['income', 'expense', 'adjustment']) {
        assert.match(crudSource, new RegExp(`crudBeginAssistantOperationCommit\\('${type}'\\)`), `${type} has the unified confirmation guard`);
        assert.match(crudSource, /saveWithRollback\(previousState, assistantRequestId\)/, `${type} uses atomic request-id persistence`);
        assert.match(crudSource, /markAssistantOperationSaveUncertain\(assistantRequestId\)/, `${type} locks ambiguous retries`);
    }
    assert.match(crudSource, /crudAssistantOperationReady\('adjustment'\)[\s\S]*?crudAssistantOperationReady\('income'\)[\s\S]*?crudAssistantOperationReady\('expense'\)/, 'all three forms use the shared assistant confirmation gate');
    assert.match(stateSource, /assistantAuditDetails\(details\)/, 'the shared audit logger adds request source metadata');
    assert.match(appSource, /clearAssistantOperationContext\(\)/, 'closing the official form cleans up or retains the correct context');
    assert.match(appSource, /function closeModal\(id\)[\s\S]{0,200}'residentModal'[\s\S]{0,120}clearAssistantOperationContext/, 'closing the resident form also clears or retains its assistant context safely');
    assert.match(supabaseSource, /p_request_id:\s*requestId/, 'the stable id reaches the existing atomic Supabase RPC');
});
test('assistant edits and deletions use manager gates, record-specific confirmation and audit ids', () => {
    for (const [name, type] of [['deleteResident', 'resident_delete'], ['deleteIncome', 'income_delete'], ['deleteExpense', 'expense_delete'], ['deleteAdjustment', 'adjustment_delete']]) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const body = crudSource.match(new RegExp(`async function ${escaped}\\(id, requestId = null\\) \\{([\\s\\S]*?)\\n\\}`, 'm'))?.[1];
        assert.ok(body, `${name} accepts only the targeted optional assistant request id`);
        assert.match(body, new RegExp(`crudBeginAssistantDelete\\('${type}', requestId\\)`));
        assert.match(body, /assistantAuditDetails|crudAssistantAuditDetails/);
        assert.match(body, /saveWithRollback\(previousState, assistantRequestId\)/);
        assert.match(body, /markAssistantOperationSaveUncertain\(assistantRequestId\)/);
    }
    assert.match(crudSource, /async function handleResidentSubmit\(e\)[\s\S]*?crudAssistantOperationReady\('resident'\)[\s\S]*?saveWithRollback\(previousState, assistantRequestId\)/);
    assert.match(crudSource, /async function handleIncomeEditSubmit\(event\)[\s\S]*?crudAssistantOperationReady\('income'\)[\s\S]*?saveWithRollback\(previousState, assistantRequestId\)/);
});
test('compound manager questions combine collection and expenses for the requested period', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('التحصيلات والمصروفات والمتأخرات في نوفمبر 2026', NOW);
    assert.equal(answer.id, 'compound');
    assert.match(answer.html, /نوفمبر 2026/);
    assert.match(answer.html, /التحصيل/);
    assert.match(answer.html, /المصروفات/);
    assert.match(answer.html, /المتأخرات/);
});
test('owner queries mentioning multiple manager metrics stay inside the owner scope', () => {
    const { api } = createHarness(true, { role: 'owner', residentId: 'r1', ownerScoped: true });
    const answer = api.answerAssistantQuery('التحصيلات والمصروفات والمتأخرات في نوفمبر 2026', NOW);
    assert.equal(answer.id, 'owner_scope');
    assert.doesNotMatch(answer.html, /إجمالي السيولة|المتأخرات المتراكمة/);
});
test('assistant mutation resolver requires an exact single match and does not treat apartment number as amount', () => {
    const { api } = createHarness();
    const ambiguous = api.parseAssistantMutationCommand('احذف تحصيل أحمد شقة 3 نوفمبر 2026', NOW);
    assert.match(ambiguous.error, /2 سجلات مطابقة/);
    const exact = api.parseAssistantMutationCommand('احذف تحصيل أحمد شقة 3 بمبلغ 40 جنيه نوفمبر 2026', NOW);
    assert.equal(exact.id, 'i3');
    assert.equal(exact.type, 'income');
});
test('assistant mutation resolver identifies a unique expense in the requested month', () => {
    const { api } = createHarness();
    const result = api.parseAssistantMutationCommand('عدل مصروف نوفمبر 2026 بمبلغ 60 جنيه إلى 75 جنيه', NOW);
    assert.equal(result.id, 'e1', 'the old amount identifies the exact stored row');
    assert.equal(result.type, 'expense');
    assert.equal(result.action, 'edit');
    assert.equal(result.requestedAmount, 75, 'the requested new amount is only staged for the official form');
});
test('assistant refuses to save a stale edit if the selected row changes after preview', () => {
    const { api, context } = createHarness();
    const expectedRecord = vm.runInContext('JSON.stringify(state.expenses.find(item => item.id === "e1"))', context);
    context.toast = () => {};
    api.startAssistantOperationContext({
        id: 'e1', type: 'expense', action: 'edit', mode: 'edit', requestId: 'req-edit-1',
        expectedRecord, raw: 'عدل مصروف نوفمبر'
    });
    vm.runInContext('state.expenses.find(item => item.id === "e1").amount = 61', context);
    assert.equal(api.requireAssistantOperationReadyForCommit('expense'), false);
    assert.equal(api.assistantOperationStatus(), 'uncertain');
});
test('assistant deletion preview is read-only and can be cancelled without touching state', () => {
    const { api, context } = createHarness();
    const before = vm.runInContext('JSON.stringify(state.expenses)', context);
    const mutation = api.parseAssistantMutationCommand('احذف مصروف نوفمبر 2026 بمبلغ 60 جنيه', NOW);
    const preview = api.buildAssistantMutationPreview(mutation);
    assert.equal(preview.id, 'mutation-delete-preview');
    assert.match(preview.html, /تأكيد الحذف/);
    assert.equal(vm.runInContext('JSON.stringify(state.expenses)', context), before);
    assert.ok(api.mutationDraftSnapshot());
    context.toast = () => {};
    api.cancelAssistantMutation();
    assert.equal(api.mutationDraftSnapshot(), null);
    assert.equal(vm.runInContext('JSON.stringify(state.expenses)', context), before);
});
test('assistant cannot delete a resident with linked payments and owners never receive mutation previews', () => {
    const manager = createHarness();
    const blocked = manager.api.parseAssistantMutationCommand('احذف الشقة أحمد شقة 3', NOW);
    assert.match(blocked.error, /لا يمكن حذف شقة/);
    const owner = createHarness(true, { role: 'owner', residentId: 'r1', ownerScoped: true });
    const answer = owner.api.answerAssistantQuery('احذف تحصيل أحمد شقة 3 نوفمبر 2026', NOW);
    assert.notEqual(answer.id, 'mutation-delete-preview');
    assert.notEqual(answer.id, 'mutation-edit-preview');
});
test('assistant prepares new apartment and tenant details in a read-only preview', () => {
    const { api, context } = createHarness();
    const before = vm.runInContext('JSON.stringify(state.residents)', context);
    const entry = api.parseAssistantResidentEntryCommand('أضف شقة جديدة باسم عمر سالم، شقة 8، الدور 2، اشتراك 120 جنيه، مؤجرة، اسم المستأجر يوسف', NOW);
    assert.equal(entry.name, 'عمر سالم');
    assert.equal(entry.apartmentNumber, '8');
    assert.equal(entry.floor, '2');
    assert.equal(entry.tenantName, 'يوسف');
    const preview = api.buildAssistantResidentEntryPreview(entry);
    assert.equal(preview.id, 'resident-entry-preview');
    assert.match(preview.html, /المستأجر: يوسف/);
    assert.equal(vm.runInContext('JSON.stringify(state.residents)', context), before);
    context.toast = () => {};
    api.cancelAssistantResidentEntry();
    assert.equal(api.residentEntryDraftSnapshot(), null);
    assert.equal(vm.runInContext('JSON.stringify(state.residents)', context), before);
    const answer = api.answerAssistantQuery('أضف شقة جديدة باسم عمر سالم، شقة 8، الدور 2، اشتراك 120 جنيه، مؤجرة، اسم المستأجر يوسف', NOW);
    assert.equal(answer.id, 'resident-entry-preview');
});
test('assistant apartment entry rejects duplicates and invalid floor mapping before opening the form', () => {
    const { api } = createHarness();
    const duplicate = api.parseAssistantResidentEntryCommand('أضف شقة جديدة باسم أحمد، شقة 3، الدور 1', NOW);
    assert.match(duplicate.error, /مسجلة بالفعل/);
    const wrongFloor = api.parseAssistantResidentEntryCommand('أضف شقة جديدة باسم عمر، شقة 8، الدور 1', NOW);
    assert.match(wrongFloor.error, /لا يطابق الدور/);
});
test('follow-up suggestions keep the discussed month without rendering clickable chips', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('ملخص أكتوبر 2026', NOW);
    assert.deepEqual(Array.from(answer.followUps, item => item.query), ['مصروفات أكتوبر 2026', 'مين عليه متأخرات؟', 'رصيد الخزنة كام؟']);
    assert.doesNotMatch(answer.html, /class="assistant-followups"/);
    assert.doesNotMatch(answer.html, /data-assistant-query=/);

    const unscoped = api.buildAssistantFollowUps('income', { type: 'year', label: 'سنة 2026', months: [] });
    assert.equal(unscoped[0].query, 'مصروفات الشهر', 'a year period has no single month to name');
    unscoped.forEach(item => assert.ok(item.label && item.query));
});

test('money parsing applies Arabic thousand and million words and keeps decimal separators straight', () => {
    const { api } = createHarness();
    assert.equal(api.assistantParsedAmount('سجّل تحصيل 5 الاف جنيه'), 5000);
    assert.equal(api.assistantParsedAmount('سجّل تحصيل 2 مليون جنيه'), 2000000);
    assert.equal(api.assistantParsedAmount('٣ مليون جنيه'), 3000000);
    assert.equal(api.assistantParsedAmount('أضف مصروف 1.000,50 جنيه'), 1000.5);
    assert.equal(api.assistantParsedAmount('أضف مصروف 1,000.50 جنيه'), 1000.5);
    assert.equal(api.assistantParsedAmount('سجّل تحصيل من شقة 2023 بمبلغ 700 جنيه'), 700);
});

test('time hints ignore apartment numbers and relative markers override named months', () => {
    const { api } = createHarness();
    assert.equal(api.hasAssistantTimeHint('شقة 2023'), false);
    assert.equal(api.resolveAssistantPeriod('شقة 2023', NOW).label, 'نوفمبر 2026');
    assert.equal(api.resolveAssistantPeriod('عاملين ايه', NOW).label, 'نوفمبر 2026');
    assert.equal(api.resolveAssistantPeriod('تحصيل نوفمبر السنة اللي فاتت', NOW).label, 'نوفمبر 2025');
    assert.equal(api.resolveAssistantPeriod('تحصيل نوفمبر الماضي', NOW).label, 'نوفمبر 2025');
});

test('explicit comparisons outrank compound sections and money phrases do not double as cashbox questions', () => {
    const { api } = createHarness();
    const comparison = api.answerAssistantQuery('قارن التحصيل والمصروفات في نوفمبر 2026', NOW);
    assert.equal(comparison.id, 'comparison');
    assert.doesNotMatch(comparison.html, /assistant-compound-section/);

    const arrears = api.answerAssistantQuery('مين عليه فلوس؟', NOW);
    assert.equal(arrears.id, 'arrears');
    assert.doesNotMatch(arrears.html, /رصيد الخزنة|أرصدة الخزائن/);
});

test('owners asking for another owner receipts stay inside their role boundary', () => {
    const owner = createHarness(true, { role: 'owner', residentId: 'r1', ownerScoped: true });
    assert.equal(owner.api.detectOwnerAssistantIntent('ايصالات سارة'), 'owner_scope');
    const answer = owner.api.answerAssistantQuery('ايصالات سارة', NOW);
    assert.equal(answer.id, 'owner_scope');
});

test('stored assistant html is checked against an allowlist, not a blacklist', () => {
    const { context } = createHarness();
    const safe = html => vm.runInContext(`isSafeAssistantHtml(${JSON.stringify(html)})`, context);
    assert.equal(safe('<svg/onload=alert(1)>'), false);
    assert.equal(safe('<a href="javascript:alert(1)">x</a>'), false);
    assert.equal(safe('<div onclick="doBadThing()">x</div>'), false);
    assert.equal(safe('<img src="./icons/assistant-abbah.webp" alt="عم عبده">'), true);
    assert.equal(safe('<p class="assistant-note">مرحبا</p>'), true);
    // A ">" inside a quoted attribute must not hide a later attribute from the check (found by the XSS canary).
    assert.equal(safe(`<img alt='>' src=x onerror="window.__xss=1">`), false);
    assert.equal(safe(`<p title=">" onclick="window.__xss=2">x</p>`), false);
    assert.equal(safe(`<img alt=">" src="./icons/assistant-abbah.webp" onerror="x()">`), false);
    // Inline handlers never pass, and the dispatcher attributes pass only for the one assistant control.
    assert.equal(safe('<span onclick="assistantShareArrearsWhatsApp()">x</span>'), false);
    assert.equal(safe('<div><div data-on="click" data-action="assistantShareArrearsWhatsApp">x</div></div>'), true);
    assert.equal(safe('<div data-on="click" data-action="deleteIncome">x</div>'), false);
    assert.equal(safe('<div data-on="click" data-action="assistantVoicePlayNote">x</div>'), false, 'the removed voice control is not a live action');
    assert.equal(safe('<div data-on="submit" data-action="assistantShareArrearsWhatsApp">x</div>'), false);
    assert.equal(safe('<div data-on="click" data-action="assistantShareArrearsWhatsApp" data-pass="event">x</div>'), false);
    const legacy = vm.runInContext(`assistantStorableHtml('<div><span onclick="assistantShareArrearsWhatsApp()">x</span></div>')`, context);
    assert.match(legacy, /data-action="assistantShareArrearsWhatsApp"/);
    assert.doesNotMatch(legacy, /onclick/);
    const hostile = vm.runInContext(`assistantStorableHtml('<div><span onclick="deleteIncome(1)">x</span></div>')`, context);
    assert.doesNotMatch(hostile, /<[^>]*onclick/);
    const stored = vm.runInContext(`assistantStorableHtml('<img class="assistant-hero" src="icons/assistant-abbah-full.png?v=abc123" alt="">')`, context);
    assert.match(stored, /icons\/assistant-abbah-full\.webp\?v=abc123/, 'chats saved with the old PNG name now point at the WebP');
});

test('the legacy handler migration only touches assistant markup, never the user words', () => {
    const { context } = createHarness();
    const userText = 'onclick="assistantShareArrearsWhatsApp()" و onclick="assistantVoicePlayNote(\'note-3\')"';
    const userHtml = vm.runInContext(`formatAssistantUserText(${JSON.stringify(userText)})`, context);
    const storedUser = vm.runInContext(`assistantStorableHtml(${JSON.stringify(userHtml)}, 'user')`, context);
    assert.equal(storedUser, userHtml, 'a user message comes back byte for byte');
    assert.match(storedUser, /assistantShareArrearsWhatsApp\(\)/, 'the words the user typed are still there');
    assert.doesNotMatch(storedUser, /data-action/, 'the assistant control migration never rewrites user text');
    const bot = vm.runInContext(`assistantStorableHtml(${JSON.stringify('<div><span onclick="assistantShareArrearsWhatsApp()">x</span></div>')}, 'bot')`, context);
    assert.match(bot, /data-action="assistantShareArrearsWhatsApp"/, 'assistant markup still migrates to the dispatcher');
    const removedVoice = vm.runInContext(`assistantStorableHtml(${JSON.stringify('<div><span onclick="assistantVoiceSpeakLast()">x</span></div>')}, 'bot')`, context);
    assert.doesNotMatch(removedVoice, /data-action="assistantVoiceSpeakLast"/, 'a removed voice control is not revived');
    assert.match(removedVoice, /&lt;div&gt;/, 'unrecognized assistant markup is escaped, not rendered');
});

test('an in-flight save cannot be reported as a successful cancellation', () => {
    const { context, api } = createHarness(true);
    api.answerAssistantQuery('قيد مصروف كهرباء 300 جنيه عن نوفمبر 2026', NOW);
    vm.runInContext(`assistantOperationContext = {
        requestId: 'saving-1', type: 'expense', status: 'saving',
        submitButton: null, originalSubmitLabel: null, auditHost: null,
        originalLogAction: null, wrappedLogAction: null
    }`, context);
    const blocked = api.answerAssistantQuery('الغاء', NOW);
    assert.equal(blocked.id, 'operation-cancel-blocked');
    assert.match(blocked.html, /ما أقدرش أأكد الإلغاء/);
    assert.ok(vm.runInContext('Boolean(assistantOperationDraft)', context), 'the draft is kept until the save outcome is known');

    vm.runInContext('assistantOperationContext = null', context);
    const cancelled = api.answerAssistantQuery('الغاء', NOW);
    assert.equal(cancelled.id, 'operation-cancelled');
    assert.equal(vm.runInContext('assistantOperationDraft', context), null);
});

test('a failed delete keeps the draft and never claims the record was removed', async () => {
    const { context, api } = createHarness();
    context.toast = () => {};
    context.window = context;
    const mutation = api.parseAssistantMutationCommand('احذف مصروف نوفمبر 2026 بمبلغ 60 جنيه', NOW);
    api.buildAssistantMutationPreview(mutation);
    context.deleteExpense = async () => {};
    const failed = await vm.runInContext('confirmAssistantMutationDelete()', context);
    assert.equal(failed, false);
    assert.ok(api.mutationDraftSnapshot());
    assert.match(api.chatSnapshot()[api.chatSnapshot().length - 1].html, /لم يُحذف السجل|لم يتأكد حذف السجل/);
    assert.ok(vm.runInContext('state.expenses.some(item => item.id === "e1")', context));

    context.deleteExpense = async id => {
        vm.runInContext(`state.expenses = state.expenses.filter(item => item.id !== ${JSON.stringify(id)})`, context);
    };
    const deleted = await vm.runInContext('confirmAssistantMutationDelete()', context);
    assert.equal(deleted, true);
    assert.equal(api.mutationDraftSnapshot(), null);
    assert.equal(vm.runInContext('state.expenses.some(item => item.id === "e1")', context), false);
});

test('reset clears every pending draft and the explicit review releases an uncertain save', () => {
    const { context, api } = createHarness();
    context.toast = () => {};
    vm.runInContext(`assistantNoticeDraft = { text: 'إعلان' };
        assistantOperationDraft = { type: 'expense' };
        assistantMutationDraft = { type: 'expense', action: 'delete' };
        assistantResidentEntryDraft = { name: 'عمر' };`, context);
    api.resetAssistantChat();
    assert.equal(vm.runInContext('assistantNoticeDraft || assistantOperationDraft || assistantMutationDraft || assistantResidentEntryDraft || assistantOperationContext', context), null);

    vm.runInContext(`assistantOperationContext = {
        requestId: 'uncertain-1', type: 'expense', status: 'uncertain',
        submitButton: null, originalSubmitLabel: null, auditHost: null,
        originalLogAction: null, wrappedLogAction: null
    }`, context);
    const reconciled = api.answerAssistantQuery('تحققت من السجل', NOW);
    assert.equal(reconciled.id, 'operation-reconciled');
    assert.equal(api.assistantOperationStatus(), null);
});

test('period summaries and arrears use calendar labels instead of the current month or lexicographic order', () => {
    const { context, api } = createHarness();
    const yearPeriod = api.resolveAssistantPeriod('ملخص سنة 2026', NOW);
    const yearSummary = api.getAssistantMonthSummary(yearPeriod, NOW);
    assert.equal(yearSummary.month, 'سنة 2026');
    assert.equal(yearSummary.dueTotal, 3600, 'annual dues are summed across all twelve months, not one month label');
    context.buildArrearsReport = () => ({
        totalDebt: 100, overdueResidents: 2, overdueMonths: 2,
        residents: [{ oldestMonth: 'يناير 2025' }, { oldestMonth: 'ديسمبر 2024' }]
    });
    assert.equal(api.getAssistantArrearsSnapshot().oldestMonth, 'ديسمبر 2024');
});

test('edit commands parse scaled amounts and comparisons can span whole years', () => {
    const { context, api } = createHarness();
    vm.runInContext(`state.expenses.push({ id: 'big', title: 'صيانة', amount: 5000, month: 'نوفمبر 2026', category: 'صيانة' })`, context);
    const mutation = api.parseAssistantMutationCommand('عدل مصروف نوفمبر 2026 بمبلغ 5 الاف إلى 6 الاف جنيه', NOW);
    assert.equal(mutation.id, 'big');
    assert.equal(mutation.requestedAmount, 6000);

    const comparison = api.answerAssistantQuery('قارن سنة 2026 بسنة 2025', NOW);
    assert.equal(comparison.id, 'comparison');
    assert.match(comparison.title, /سنة 2026.*سنة 2025/);
    assert.match(comparison.html, /المقارنة بين سنة 2026 وسنة 2025/);
});

test('report requests carry relative periods into the official report answer', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('تقرير مصروفات الشهر الماضي', NOW);
    assert.equal(answer.id, 'reports');
    assert.match(answer.title, /أكتوبر 2026/);
});

test('composite Arabic million amounts are added rather than truncated', () => {
    const { api } = createHarness();
    assert.equal(api.assistantParsedAmount('سجّل تحصيل بمليون و٥٠٠ ألف جنيه'), 1500000);
    assert.equal(api.assistantParsedAmount('مليون و٣ جنيه'), 1000003);
    assert.equal(api.assistantParsedAmount('2 مليون و250 الف جنيه'), 2250000);
});

test('resident statements use the requested month instead of the current month', () => {
    const { context, api } = createHarness();
    const resident = vm.runInContext(`state.residents.find(item => item.apartmentNumber === '7')`, context);
    const period = api.resolveAssistantPeriod('كشف حساب شقة 7 عن أكتوبر 2026', NOW);
    const answer = api.buildAssistantResidentAnswer(resident, NOW, period);
    assert.match(answer.title, /أكتوبر 2026/);
    // The row names the month it answers for instead of calling a past month «هذا الشهر».
    assert.match(answer.html, /مدفوع أكتوبر/);

    const report = api.answerAssistantQuery('كشف حساب شقة 7 عن أكتوبر 2026', NOW);
    assert.equal(report.id, 'reports');
    assert.match(report.title, /أكتوبر 2026/);
});

test('a message sent during remote hydration is kept, answered and persisted', async () => {
    let releaseLoad;
    let input;
    const appended = [];
    const { api } = createHarness(true, {}, {
        instrument: sandbox => {
            input = { value: '', style: {}, focus() {} };
            const original = sandbox.document.getElementById;
            sandbox.document.getElementById = id => id === 'assistantInput' ? input : original(id);
            sandbox.window = sandbox;
            sandbox.manzilAssistantChatStore = {
                load: () => new Promise(resolve => { releaseLoad = resolve; }),
                append: async (_sender, body) => { appended.push(body); }
            };
        }
    });
    const load = api.hydrateAssistantChatFromRemote();
    input.value = 'رصيد الخزنة كام؟';
    api.sendAssistantMessage(null);

    assert.equal(api.chatSnapshot().length, 2);
    assert.match(api.chatSnapshot()[0].html, /رصيد الخزنة كام؟/);
    assert.match(api.chatSnapshot()[1].html, /أرصدة الخزائن/);

    releaseLoad({ messages: [{ sender_type: 'assistant', body: '<p>سجل قديم</p>' }], context: {} });
    await load;
    assert.equal(api.chatSnapshot().length, 2, 'late hydration cannot replace the live conversation');
    assert.doesNotMatch(JSON.stringify(api.chatSnapshot()), /سجل قديم/);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(appended.some(body => body.includes('رصيد الخزنة كام؟')), 'the user turn reaches remote history');
    assert.ok(appended.some(body => body.includes('أرصدة الخزائن')), 'the answer reaches remote history');
});

test('upcoming dues: manager sees apartments due within 7 days that are not overdue; owners do not get the building-wide list', () => {
    const { context, api } = createHarness(true);
    vm.runInContext('state.subscriptionDueDay = 20; state.subscriptionGraceDays = 3;', context);
    for (const query of ['مين هيستحق الأسبوع الجاي؟', 'الاستحقاقات القادمة']) {
        const answer = api.answerAssistantQuery(query, NOW);
        assert.equal(answer.id, 'upcoming_dues', query);
        assert.match(answer.html, /يستحق بعد 5 أيام|يستحق بعد ٥ أيام/);
        assert.match(answer.html, /نوفمبر 2026/);
    }
    const snapshot = vm.runInContext('getAssistantUpcomingDuesSnapshot(new Date(2026, 10, 15, 12))', context);
    assert.ok(snapshot.items.length >= 1);
    assert.ok(snapshot.items.every(item => item.daysLeft >= -3 && item.daysLeft <= 7));
    const far = vm.runInContext('state.subscriptionDueDay = 28; getAssistantUpcomingDuesSnapshot(new Date(2026, 10, 15, 12)).items.length', context);
    assert.equal(far, 0);
    const empty = api.answerAssistantQuery('الاستحقاقات القادمة', NOW);
    assert.match(empty.html, /مفيش اشتراكات/);

    const { api: ownerApi } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    assert.notEqual(ownerApi.answerAssistantQuery('الاستحقاقات القادمة', NOW).id, 'upcoming_dues');
});

test('Amm Abdo understands many Egyptian phrasings and answers in the doorman voice', () => {
    const { api } = createHarness();
    const cases = {
        greeting: ['السلام عليكم', 'صباح الخير يا عم عبده', 'اهلا يا باشا', 'مساء الخير'],
        howru: ['ازيك يا عم عبده', 'عامل ايه', 'اخبارك ايه', 'ايه الاخبار'],
        praise: ['برافو عليك', 'شاطر يا عم عبده', 'ماشاء الله عليك', 'يا معلم'],
        sorry: ['معلش', 'اسف يا عم عبده', 'متزعلش مني'],
        wait: ['استنى شوية', 'ثواني', 'لحظة'],
        laugh: ['ههههه', 'هههه'],
        complaint: ['انت غبي', 'مش فاهم حاجة', 'كلامك غلط'],
        thanks: ['شكرا', 'تسلم ايدك يا عم عبده', 'كتر خيرك', 'ميرسي', 'الله يبارك فيك'],
        bye: ['مع السلامة', 'في امان الله', 'تصبح على خير', 'يلا سلام'],
        ack: ['تمام', 'ماشي', 'حاضر', 'اوكي', 'طيب'],
        who_are_you: ['انت مين', 'مين انت', 'اسمك ايه'],
        arrears: ['مين اتأخر في الدفع', 'مين عليه متأخرات؟', 'كام شقة متأخرة؟'],
        month_unpaid: ['مين لسه مدفعش', 'مين ما دفعش', 'مين لسه ما سددش'],
        cashbox: ['رصيد الخزنة كام؟', 'كام في الخزنة'],
        notices: ['فيه اعلانات جديدة؟']
    };
    for (const [id, phrases] of Object.entries(cases)) {
        for (const phrase of phrases) {
            assert.equal(api.answerAssistantQuery(phrase, NOW).id, id, `${phrase} -> ${id}`);
        }
    }
    assert.match(api.answerAssistantQuery('مع السلامة', NOW).html, /يا باشا/);
    assert.match(api.answerAssistantQuery('تمام', NOW).html, /يا باشا/);
    const who = api.answerAssistantQuery('انت مين', NOW);
    assert.match(who.html, /أنا عم عبده البواب/);
    assert.match(who.html, /مبخمّنش/);
});

test('when Amm Abdo does not understand he says so and offers the three closest questions', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('عايز اعرف مين دفع كتير', NOW);
    const unknown = api.answerAssistantQuery('ازرق', NOW);
    assert.equal(unknown.id, 'unknown');
    assert.match(unknown.html, /ماوصلتش للمقصود يا باشا/);
    assert.equal(unknown.followUps.length, 3, 'always three suggestions');
    assert.equal(new Set(unknown.followUps.map(item => item.query)).size, 3);
    const close = api.answerAssistantQuery('كاش الخزنه كد ايه يعني', NOW);
    assert.ok(answer && close);
    assert.deepEqual(api.assistantClosestQuestions('الخزنه فيها كام', 'manager')[0], 'رصيد الخزنة كام؟');
    assert.equal(api.assistantClosestQuestions('اي حاجة', 'owner').length, 3);
    assert.doesNotMatch(unknown.html, /\d{3,}/, 'no invented numbers in the fallback');
});

test('manager receipts and rents phrasings route to engine-backed answers', () => {
    const { api, context } = createHarness();
    for (const phrase of ['ايصال شقة 3', 'طلعلي ايصالات احمد', 'دفعات شقة 7', 'دفعات سارة']) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'resident_receipts', phrase);
        assert.match(answer.html, /عدد الإيصالات/);
    }
    const flat3 = api.answerAssistantQuery('ايصالات شقة 3', NOW);
    assert.match(flat3.html, /100/, 'amount comes from the saved payment');
    assert.match(flat3.html, /40/);
    vm.runInContext(`state.income.push({ id: 'oct1', residentId: 'r1', month: 'أكتوبر 2026', amount: 60, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-10-02T10:00:00.000Z' });`, context);
    assert.match(api.answerAssistantQuery('ايصالات شقة 3', NOW).html, /أكتوبر 2026/, 'no month hint means every period');
    assert.doesNotMatch(api.answerAssistantQuery('ايصالات شقة 3 نوفمبر 2026', NOW).html, /أكتوبر 2026/);
    const sarahNovember = api.answerAssistantQuery('ايصالات سارة نوفمبر 2026', NOW);
    assert.equal(sarahNovember.id, 'resident_receipts');
    assert.match(sarahNovember.title, /نوفمبر 2026/);
    for (const phrase of ['شقة 3 دفعت كام', 'احمد عليه كام', 'سارة لسه عليها كام', 'شقة 7 مدفعتش']) {
        assert.equal(api.answerAssistantQuery(phrase, NOW).id, 'resident', phrase);
    }
    assert.equal(api.answerAssistantQuery('ايصالات الشهر ده', NOW).id, 'income');
    assert.equal(api.answerAssistantQuery('اتحصل كام الشهر ده', NOW).id, 'income');
    assert.equal(api.answerAssistantQuery('مين مدفعش النهارده', NOW).id, 'month_unpaid');
});

test('today collection answer never invents a number', () => {
    const { api, context } = createHarness();
    const empty = api.answerAssistantQuery('اتحصل كام النهارده', NOW);
    assert.equal(empty.id, 'today_income');
    assert.match(empty.html, /لسه مفيش تحصيل متسجل النهارده/);
    vm.runInContext(`state.income.push({ id: 'today1', residentId: 'r2', month: 'نوفمبر 2026', amount: 75, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-15T09:00:00.000Z' });`, context);
    const filled = api.answerAssistantQuery('مين دفع النهارده', NOW);
    assert.equal(filled.id, 'today_income');
    assert.match(filled.html, /75/);
    assert.match(filled.html, /سارة حسن/);
    assert.match(filled.html, /عدد الدفعات/);
});

test('names are spoken by first name with no titles', () => {
    const firsts = [
        ['أ/ سمير محمد', 'سمير'],
        ['أ. سمير', 'سمير'],
        ['ا سمير', 'سمير'],
        ['م/ أحمد علي', 'أحمد'],
        ['م. أحمد', 'أحمد'],
        ['م احمد', 'احمد'],
        ['د/ خالد', 'خالد'],
        ['د. منى', 'منى'],
        ['أستاذ كريم', 'كريم'],
        ['مهندس وائل سعد', 'وائل'],
        ['محمد علي', 'محمد'],
        ['منى حسن', 'منى'],
        ['دعاء', 'دعاء'],
        ['مصطفى', 'مصطفى']
    ];
    const { context } = createHarness(true);
    for (const [name, first] of firsts) {
        assert.equal(vm.runInContext(`assistantFirstName(${JSON.stringify(name)})`, context), first, `${name} -> first name`);
    }
    // The manager is «يا باشا» whatever name is saved, and no title or «يا فندم» ever reaches the reply.
    for (const name of ['أ/ سمير محمد', 'مهندس أحمد', 'محمد علي', '']) {
        const manager = createHarness(true, { role: 'manager', profileName: name });
        const html = manager.api.buildAssistantGreetingHtml(NOW);
        assert.match(html, /(?:صباح الخير|مساء الخير|سهرة سعيدة) يا باشا[،,]/, `${name || 'no name'} greeting`);
        assert.match(manager.api.answerAssistantQuery('شكرا', NOW).html, /تحت أمرك يا باشا/, `${name || 'no name'} address`);
        assert.doesNotMatch(html, /أستاذ|مهندس|دكتور|حاج|يا فندم/, `${name || 'no name'} carries no title`);
    }
    // An owner is greeted and addressed by first name, still with no title.
    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    vm.runInContext(`state.residents = state.residents.map(r => r.id === 'r1' ? Object.assign({}, r, { name: 'أ/ سمير الشافعي' }) : r);`, owner.context);
    const ownerHtml = owner.api.buildAssistantGreetingHtml(NOW);
    assert.match(ownerHtml, /(?:صباح الخير|مساء الخير|سهرة سعيدة) يا سمير[،,]/, 'owner greeted by first name');
    assert.doesNotMatch(ownerHtml, /أستاذ|مهندس|يا فندم/, 'no title for the owner');
});

test('small talk is warm, varied and answers the greeting in kind', () => {
    const { api } = createHarness();
    assert.equal(api.answerAssistantQuery('صباح الخير', NOW).title, 'مساء الخير', 'a morning hello at noon is answered with the greeting of the clock');
    assert.equal(api.answerAssistantQuery('مساء الخير', NOW).title, 'مساء الخير');
    assert.equal(api.answerAssistantQuery('السلام عليكم', NOW).title, 'وعليكم السلام ورحمة الله');
    assert.equal(api.answerAssistantQuery('اهلا', NOW).title, 'مساء الخير');
    const replies = new Set();
    for (let i = 0; i < 6; i += 1) replies.add(api.answerAssistantQuery('تمام', NOW).html);
    assert.ok(replies.size >= 3, 'the same ack is not repeated word for word');
    const complaint = api.answerAssistantQuery('انت غبي', NOW);
    assert.match(complaint.html, /معلش يا باشا/);
    assert.match(complaint.html, /مش هقولك رقم من عندي/, 'honest, no invented number');
    assert.doesNotMatch(complaint.html, /\d/, 'small talk never carries numbers');
    assert.match(api.answerAssistantQuery('عامل ايه', NOW).html, /الحمد لله|تمام/);
});

test('assistant routes "who was reminded but still unpaid" to the follow-up answer', () => {
    const { api } = createHarness(true, { role: 'manager' });
    for (const q of ['مين اتذكر ولسه مدفعش', 'مين اللي ذكرناهم ولسه ما دفعوش', 'متابعة التذكيرات']) {
        assert.equal(api.detectAssistantIntent(api.normalizeAssistantArabic(q), false), 'reminder_followup', q);
    }
    assert.notEqual(api.detectAssistantIntent(api.normalizeAssistantArabic('مين متأخر'), false), 'reminder_followup');
});

test('deeper Q&A: aged arrears and collection status come from the engine figures', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const strip = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const q of ['مين متأخر اكتر من 3 شهور', 'مين متأخر شهرين فاكتر']) {
        const answer = api.answerAssistantQuery(q, NOW);
        assert.equal(answer.id, 'arrears_aged', q);
    }
    const none = api.answerAssistantQuery('مين متأخر اكتر من 36 شهور', NOW);
    assert.equal(none.id, 'arrears_aged');
    assert.match(strip(none.html), /مفيش حد متأخر/);
    const aged = api.answerAssistantQuery('مين متأخر اكتر من 3 شهور', NOW);
    const arrears = api.answerAssistantQuery('مين متأخر', NOW);
    assert.equal(arrears.id, 'arrears', 'plain arrears still routes to the arrears answer');
    const status = api.answerAssistantQuery('نسبة التحصيل الشهر ده كام', NOW);
    assert.equal(status.id, 'collection_status');
    const text = strip(status.html);
    assert.match(text, /نسبة التحصيل \d+/);
    assert.match(text, /شقق/);
    for (const q of ['مين دفع الشهر ده', 'كام شقة دفعت']) assert.equal(api.answerAssistantQuery(q, NOW).id, 'collection_status', q);
    assert.notEqual(aged.html, status.html);
});

test('audit: month counts read like speech and "this month vs last month" compares this month', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const strip = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.match(strip(api.answerAssistantQuery('مين متأخر', NOW).html), /10 شهور/);
    assert.doesNotMatch(strip(api.answerAssistantQuery('مين متأخر', NOW).html), /10 شهر[^و]/);
    const comparison = api.answerAssistantQuery('قارن الشهر ده بالشهر اللي فات', NOW);
    assert.equal(comparison.id, 'comparison');
    assert.match(comparison.title, /نوفمبر 2026 وأكتوبر 2026/);
});

test('audit: overdue month counts follow the reference date, not the device clock', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const strip = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const ask = date => strip(api.answerAssistantQuery('مين متأخر', date).html);
    const november = ask(new Date(2026, 10, 15, 12, 0, 0));
    const december = ask(new Date(2026, 11, 2, 12, 0, 0));
    assert.match(november, /10 شهور/);
    assert.match(december, /11 شهر/);
    assert.notEqual(november, december);
    assert.equal(ask(new Date(2026, 10, 15, 12, 0, 0)), november, 'the same reference date always gives the same answer');
});

test('owner audit: first-person account questions and payment-date wording get a real answer', () => {
    const { api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const strip = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const q of ['ميعاد الدفع', 'امتى اخر ميعاد', 'اخر موعد للدفع']) {
        assert.equal(api.answerAssistantQuery(q, NOW).id, 'my_due_date', q);
    }
    for (const q of ['هل انا متاخر', 'عليا متأخرات', 'الشهر ده دفعت ولا لا']) {
        assert.equal(api.answerAssistantQuery(q, NOW).id, 'my_bill', q);
    }
    assert.equal(api.answerAssistantQuery('مين متأخر', NOW).id, 'owner_scope', 'building-wide questions stay refused for the owner');
    assert.match(strip(api.answerAssistantQuery('اخر يوم للدفع', NOW).html), /عليك 10 شهور متأخر/);
});

test('reminder command audit: personal reminders and unknown apartments are answered honestly', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const strip = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const q of ['ذكرني بكره اتصل بالسباك', 'فكرني بعد 3 ايام اجيب الايصالات']) {
        const answer = api.answerAssistantQuery(q, NOW);
        assert.equal(answer.id, 'reminder-personal-unsupported', q);
        assert.ok(!answer.reminderRequest, 'must not open the residents reminder list');
        assert.match(strip(answer.html), /لسه مش موجودة/);
    }
    const missing = api.answerAssistantQuery('ذكر شقة 99', NOW);
    assert.equal(missing.id, 'reminder-apartment-missing');
    assert.match(strip(missing.html), /99/);
    assert.equal(api.answerAssistantQuery('ذكر شقة 7', NOW).id, 'reminder-open-request');
    assert.equal(api.answerAssistantQuery('ذكر كل المتأخرين', NOW).id, 'reminder-open-request');
});

test('a manager who says he wants to send a reminder gets the reminder list, not a numbers card', () => {
    const { api } = createHarness(true, { role: 'manager' });
    for (const [query, expected] of [
        ['عايز أبعت تذكير لشقة 7', 'r2'],
        ['عاوز ابعت تذكير للمتأخرين', ''],
        ['محتاج تذكير شقة 7', 'r2'],
        ['ينفع أبعت تذكير لكل المتأخرين', ''],
        ['ينفع تبعت تذكير لشقة 7', 'r2'],
        ['ممكن ترسل تذكير للمتأخرين', ''],
        ['محتاج تبعت تذكير شقة 7', 'r2']
    ]) {
        const answer = api.answerAssistantQuery(query, NOW);
        assert.equal(answer.id, 'reminder-open-request', query);
        assert.equal(answer.reminderRequest?.residentId, expected, query);
    }
});

test('manager spend and collection questions in slang answer instead of opening a draft', () => {
    for (const [query, expected] of [
        ['صرفنا كام الشهر اللي فات', 'إجمالي المصروفات'],
        ['صرفنا كام من اول السنة', 'إجمالي المصروفات'],
        ['اكتر بند صرفنا عليه', 'المصروفات'],
        ['حصلنا كام الشهر اللي فات', 'إجمالي التحصيل']
    ]) {
        const { api } = createHarness(true);
        const answer = api.answerAssistantQuery(query, NOW);
        assert.match(answer.html, new RegExp(expected), query);
        assert.doesNotMatch(answer.html, /أجهز مصروف/, query);
    }
});

test('cleaning expenses question filters by category and never lists other expenses', () => {
    const { api } = createHarness(true);
    const answer = api.answerAssistantQuery('مصروفات النظافة الشهر اللي فات', NOW);
    assert.doesNotMatch(answer.html, /أسانسير/);
    assert.match(answer.html, /مفيش مصروفات/);
    const now = api.answerAssistantQuery('مصروفات النظافة الشهر ده', NOW);
    assert.match(now.html, /60/);
});

test('assistant confirmations and report opening keep the warm Egyptian wording (#647)', () => {
    const { api } = createHarness(true);
    api.answerAssistantQuery('اعمل تحصيل 250 من سارة حسن شقة 7 كاش', NOW);
    const confirmation = api.answerAssistantQuery('نعم', NOW);
    assert.equal(confirmation.id, 'operation-confirm-request');
    assert.match(confirmation.html, /براجع وبسجّل بالطريقة الرسمية/);
    api.answerAssistantQuery('الغاء', NOW);

    api.answerAssistantQuery('اكتب إعلان صيانة الأسانسير يوم الخميس', NOW);
    const publish = api.answerAssistantQuery('انشر الإعلان', NOW);
    assert.equal(publish.id, 'notice-confirm-request');
    assert.match(publish.html, /هنشر نص الإعلان اللي راجعته دلوقتي/);
    api.answerAssistantQuery('إلغاء الإعلان', NOW);

    const openReport = api.answerAssistantQuery('افتح تقرير التحصيلات والمصروفات عن نوفمبر 2026', NOW);
    assert.equal(openReport.id, 'reports-open-request');
    assert.match(openReport.html, /هفتحلك تقرير/);
});

test('reconciling an uncertain operation keeps the warm Egyptian wording (#647)', () => {
    const { context, api } = createHarness();
    vm.runInContext(`assistantOperationContext = {
        requestId: 'uncertain-1', type: 'expense', status: 'uncertain',
        submitButton: null, originalSubmitLabel: null, auditHost: null,
        originalLogAction: null, wrappedLogAction: null
    }`, context);
    const reconciled = api.answerAssistantQuery('تحققت من السجل', NOW);
    assert.equal(reconciled.id, 'operation-reconciled');
    assert.match(reconciled.html, /قفلت متابعة العملية اللي مش متأكدة بعد مراجعتك/);
});

test('audit #654: Egyptian month-count boundaries (1, 2, 3, 10, 11, 12) read like speech', () => {
    const { context } = createHarness(true);
    const count = n => require('./helpers/digits.cjs').toLatinDigits(vm.runInContext(`assistantMonthsCount(${n})`, context));
    assert.equal(count(1), 'شهر');
    assert.equal(count(2), 'شهرين');
    assert.equal(count(3), '3 شهور');
    assert.equal(count(10), '10 شهور');
    assert.equal(count(11), '11 شهر', '11 must flip back to شهر, not شهور');
    assert.equal(count(12), '12 شهر');
});

test('audit #654: naming this and last month compares this month, naming only last month does not shift twice', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const both = api.answerAssistantQuery('قارن الشهر ده بالشهر اللي فات', NOW);
    assert.equal(both.id, 'comparison');
    assert.match(both.title, /نوفمبر 2026 وأكتوبر 2026/);
    const variant = api.answerAssistantQuery('قارن الشهر الحالي بالشهر السابق', NOW);
    assert.equal(variant.id, 'comparison');
    assert.match(variant.title, /نوفمبر 2026 وأكتوبر 2026/, 'الحالي/السابق wording must hit the same this-vs-last branch');
});

test('day windows and last-N-months answer with exact dates instead of the whole month', () => {
    const { api, context } = createHarness(true);
    vm.runInContext(`state.income.push({ id: 'iy', residentId: 'r1', month: 'نوفمبر 2026', amount: 70, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-14T10:00:00.000Z' });
        state.expenses.push({ id: 'ey', month: 'نوفمبر 2026', title: 'مصعد', amount: 15, category: 'صيانة', cashAccountCode: 'main', date: '2026-11-12T10:00:00.000Z' });`, context);
    const strip = html => String(html).replace(/<[^>]+>/g, ' ');
    const yesterday = api.answerAssistantQuery('امبارح اتحصل كام', NOW);
    assert.match(strip(yesterday.html), /70/);
    assert.doesNotMatch(strip(yesterday.html), /190|260/);
    const week = api.answerAssistantQuery('الاسبوع ده صرفنا كام', NOW);
    assert.match(strip(week.html), /15/);
    assert.match(week.title, /آخر 7 أيام/);
    const none = api.answerAssistantQuery('امبارح صرفنا كام', NOW);
    assert.match(strip(none.html), /مفيش مصروفات/);
    const months = api.answerAssistantQuery('اخر 3 شهور اتحصل كام', NOW);
    assert.match(strip(months.html), /460/);
    assert.match(months.title, /آخر 3 شهور/);
});

test('aged-arrears questions never read a year or apartment number as a month count', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const byYear = api.answerAssistantQuery('مين المتاخرين من 2024', NOW);
    assert.notEqual(byYear.id, 'arrears_aged', '2024 is a year, not a month count');
    assert.equal(byYear.id, 'arrears', 'falls back to the plain arrears answer');

    const longAged = api.answerAssistantQuery('مين متأخر اكتر من 100 شهر', NOW);
    assert.equal(longAged.id, 'arrears_aged');
    assert.match(longAged.title, /شهور فأكتر/, 'month-word numbers still clamp to the 36-month ceiling');

    const aged = api.answerAssistantQuery('مين متأخر اكتر من 3 شهور', NOW);
    assert.equal(aged.id, 'arrears_aged');
    assert.match(aged.title, /شهور فأكتر/);
});

test('ordinary arrears questions still answer instead of opening the reminder list', () => {
    const { api } = createHarness(true, { role: 'manager' });
    for (const query of ['عايز أعرف مين المتأخرين', 'محتاج تقرير المتأخرات', 'ينفع أعرف متأخرات شقة 7']) {
        const answer = api.answerAssistantQuery(query, NOW);
        assert.notEqual(answer.id, 'reminder-open-request', query);
    }
});

test('the morning brief greets by the clock, not always "صباح الخير"', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const at = (hour, minute = 0) => new Date(2026, 10, 30, hour, minute, 0);
    const cases = [
        [9, 'صباح الخير'],
        [14, 'مساء الخير'],
        [19, 'مساء الخير'],
        [23, 'سهرة سعيدة'],
        [2, 'سهرة سعيدة']
    ];
    for (const [hour, expected] of cases) {
        const answer = api.buildAssistantMorningBriefAnswer(at(hour));
        assert.equal(answer.id, 'morning_brief', String(hour));
        assert.equal(api.assistantTimeGreeting(at(hour)), expected, String(hour));
        assert.match(answer.html, new RegExp(expected), String(hour));
        if (expected !== 'صباح الخير') assert.doesNotMatch(answer.html, /صباح الخير/, 'no morning greeting outside the morning: ' + hour);
    }
});

test('the morning brief is pinned to the month named in the question', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const now = new Date(2026, 10, 15, 12, 0, 0);
    const current = api.buildAssistantMorningBriefAnswer(now);
    assert.equal(current.title, 'ملخص اليوم');
    assert.match(current.html, /نوفمبر 2026/, 'بدون شهر في السؤال، الملخص للشهر الحالي وبيقول كده');
    const asked = api.buildAssistantMorningBriefAnswer(now, { type: 'month', label: 'أكتوبر 2026', months: ['أكتوبر 2026'] });
    assert.equal(asked.title, 'ملخص أكتوبر 2026', 'الشهر المذكور في السؤال لازم يبان في العنوان');
    assert.match(asked.html, /أكتوبر 2026/);
    assert.doesNotMatch(asked.html, /نوفمبر 2026/, 'مينفعش يرد بأرقام الشهر الحالي على سؤال عن شهر تاني');
});

test('a month named in one question does not follow the next one', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const first = api.answerAssistantQuery('بريف سبتمبر', NOW);
    assert.equal(first.title, 'ملخص سبتمبر 2026');
    const second = api.answerAssistantQuery('ملخص اليوم', NOW);
    assert.equal(second.title, 'ملخص اليوم', 'الشهر اللي اتقال في سؤال سابق مينفعش يحدد ملخص اليوم');
    assert.match(second.html, /نوفمبر 2026/, 'ملخص اليوم للشهر الحالي');
    assert.doesNotMatch(second.html, /سبتمبر 2026/, 'مفيش أثر لشهر السؤال السابق');
});

test('every money question is understood, including "المدفوعات" as collections', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const cases = [
        ['كام إجمالي التحصيلات وكام المدفوعات؟', ['income', 'compound']],
        ['المدفوعات كام', ['income']],
        ['كام حصلنا وكام صرفنا', ['compound']],
        ['التحصيلات كام والمصروفات كام', ['compound']],
        ['الصافي كام', ['summary', 'compound']],
        ['المستحق كام', ['arrears']],
        ['نسبة التحصيل كام', ['collection_status']],
        ['الفلوس راحت فين', ['expenses', 'top_expenses', 'summary']]
    ];
    for (const [query, expected] of cases) {
        const answer = api.answerAssistantQuery(query, NOW);
        assert.notEqual(answer.id, 'unknown', query);
        assert.ok(expected.includes(answer.id), query + ' => ' + answer.id);
    }
});

test('a compound money question answers both parts, and says so when the two parts share one figure', () => {
    const { api } = createHarness(true, { role: 'manager' });
    // «المدفوعات» و«التحصيلات» بيرجعوا لنفس الرقم في التطبيق، فالإجابة لازم تقول ده صريح
    // بدل ما تسيب المستخدم فاكر إن جزء من سؤاله اتساب.
    const sameFigure = api.answerAssistantQuery('كام إجمالي التحصيلات وكام المدفوعات؟', NOW);
    assert.notEqual(sameFigure.id, 'unknown');
    assert.match(sameFigure.html, /جزئين/, 'the answer names both parts');
    assert.match(sameFigure.html, /نفس الرقم/, 'the answer says the two parts share one figure');
    assert.match(sameFigure.html, /المصروفات/, 'and points to the expenses question when that is what was meant');

    // جزءين مختلفين فعلًا: لازم يتجاوبوا الاتنين في نفس الإجابة.
    const twoParts = api.answerAssistantQuery('كام التحصيلات وكام المصروفات الشهر ده؟', NOW);
    assert.equal(twoParts.id, 'compound');
    assert.match(twoParts.html, /data-assistant-intent="income"/);
    assert.match(twoParts.html, /data-assistant-intent="expenses"/);

    const buildingPart = api.answerAssistantQuery('كام التحصيلات وكام عدد الشقق؟', NOW);
    assert.equal(buildingPart.id, 'compound', 'the apartments part is answered too');
    assert.match(buildingPart.html, /شقق مسجلة/);
});

test('a compound question that leaves a part out says plainly which part it answered', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('كام التحصيلات وكام عدد الأسانسير؟', NOW);
    assert.notEqual(answer.id, 'unknown');
    assert.match(answer.html, /جاوبت على جزء واحد بس من سؤالك/, 'the gap is stated instead of hidden');
    assert.match(answer.html, /كام التحصيلات/, 'the uncovered part is named');
    // سؤال من جزء واحد ما ينفعش ياخد الملاحظة دي.
    for (const single of ['كام المدفوعات؟', 'مين لسه مدفعش؟', 'كام المصروفات الشهر ده؟']) {
        const singleAnswer = api.answerAssistantQuery(single, NOW);
        assert.doesNotMatch(singleAnswer.html, /جاوبت على جزء واحد/, single);
        assert.doesNotMatch(singleAnswer.html, /جزئين/, single);
    }
});

test('a money question never falls back to "ماوصلتش" even when the wording is unusual', () => {
    const { api } = createHarness(true, { role: 'manager' });
    for (const query of ['إيه حكاية المدفوعات', 'التحصيلات والمصاريف إيه نظامهم', 'عايز أعرف الصافي', 'المدفوعات والمتأخرات']) {
        const answer = api.answerAssistantQuery(query, NOW);
        assert.notEqual(answer.id, 'unknown', query);
    }
});

test('«إيه الفرق بين المصروف المسجل والمدفوع؟» سؤال مقارنة مش أمر تسجيل مصروف', () => {
    const { api, context } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('إيه الفرق بين المصروف المسجل والمدفوع؟', NOW);
    assert.notEqual(answer.id, 'operation-missing', 'مايفتحش مسودة مصروف');
    assert.doesNotMatch(String(answer.title || ''), /بيانات مصروف ناقصة/);
    assert.equal(vm.runInContext('JSON.stringify(assistantOperationDraft)', context), 'null', 'مفيش مسودة معلقة بعد السؤال');
});

test('«شقة ١٩ عليها كام؟» بعد سؤال مقارنة لسه بيجاوب رصيد الشقة', () => {
    const { api, context } = createHarness(true, { role: 'manager' });
    vm.runInContext(`state.residents.push({ id: 'r19', name: 'محمد مصطفي', apartmentNumber: '19', monthlyAmount: 200, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' });`, context);
    api.answerAssistantQuery('إيه الفرق بين المصروف المسجل والمدفوع؟', NOW);
    const answer = api.answerAssistantQuery('شقة ١٩ عليها كام؟', NOW);
    assert.equal(answer.id, 'resident', 'سؤال رصيد شقة مايتحولش لطلب بيانات مصروف');
    assert.match(String(answer.html), /٢٠٠|200/, 'بيعرض مبلغ الشقة');
});

test('مسودة مصروف مفتوحة لسه بتاخد المبلغ كتكملة عادية', () => {
    const { api, context } = createHarness(true, { role: 'manager' });
    api.answerAssistantQuery('سجل مصروف كهرباء', NOW);
    assert.notEqual(vm.runInContext('JSON.stringify(assistantOperationDraft)', context), 'null', 'المسودة اتفتحت فعلًا');
    api.answerAssistantQuery('٥٠٠', NOW);
    assert.equal(vm.runInContext('assistantOperationDraft && assistantOperationDraft.amount', context), 500, 'المبلغ اتسجل في المسودة');
});

test('«مين أكتر واحد متأخر؟» وقت فترة السماح بيسمّي أعلى متبقي بالأسماء والأرقام', () => {
    const { api, context } = createHarness(true, { role: 'manager' });
    // فترة سماح طويلة: الشهر الحالي لسه ما عدّاش السماح، فمفيش «متأخرات متراكمة» لكن فيه متبقي بأسماء.
    vm.runInContext(`
        state.subscriptionDueDay = 1;
        state.subscriptionGraceDays = 20;
        state.income = [];
        state.expenses = [];
        state.adjustments = [];
        state.residents = [
            { id: 'r19', name: 'محمد مصطفي', apartmentNumber: '19', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-01T00:00:00.000Z' },
            { id: 'r21', name: 'عبد الرحمن العسال', apartmentNumber: '21', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-01T00:00:00.000Z' }
        ];
    `, context);
    const answer = api.answerAssistantQuery('مين أكتر واحد متأخر؟', NOW);
    assert.equal(answer.id, 'top_arrears');
    const text = String(answer.html).replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(text, /مفيش أي شقة متأخرة/, 'مايردش «مفيش حد» وفيه شقق عليها متبقي');
    assert.match(text, /٢٠٠|200/, 'بيعرض أعلى مبلغ متبقي');
    assert.match(text, /شقة (?:١٩|19)|شقة (?:٢١|21)/, 'بيسمّي الشقق');
    assert.match(text, /فترة السماح/, 'بيوضح إن ده متبقي لسه في وقته');
});

test('«إيه الفرق بين المصروف المسجل والمدفوع؟» بيقارن داخل نفس الشهر مش بين شهرين', () => {
    const { api, context } = createHarness(true, { role: 'manager' });
    // مصروف شهره نوفمبر لكن تاريخ صرفه ديسمبر: مسجل على نوفمبر، مش مدفوع فيه.
    vm.runInContext(`state.expenses.push({ id: 'e9', month: 'نوفمبر 2026', title: 'سباكة', amount: 500, category: 'صيانة', cashAccountCode: 'main', date: '2026-12-02T10:00:00.000Z' });`, context);
    const answer = api.answerAssistantQuery('إيه الفرق بين المصروف المسجل والمدفوع؟', NOW);
    assert.equal(answer.id, 'recorded_vs_paid', 'نية مقارنة مسجل/مدفوع مش مقارنة شهور');
    const text = String(answer.html).replace(/<[^>]+>/g, ' ');
    assert.match(text, /٥٠٠|500/, 'بيعرض الفرق');
    assert.match(text, /مسجل/, 'بيوضح المسجل');
    assert.match(text, /مدفوع/, 'بيوضح المدفوع');
    assert.doesNotMatch(text, /مقارنة/, 'مايقارنش شهر بشهر');
});

test('«إيه اللي محتاج قرار مني؟» بيرد ببنود من بيانات العمارة مش «ماوصلتش للمقصود»', () => {
    const { api, context } = createHarness(true, { role: 'manager' });
    vm.runInContext(`
        state.subscriptionDueDay = 1;
        state.subscriptionGraceDays = 20;
        state.cashAccountBalances = { main: 2700, development: 7000, emergency: 0 };
        state.expenses.push({ id: 'e9', month: 'نوفمبر 2026', title: 'سباكة', amount: 500, category: 'صيانة', cashAccountCode: 'main', date: '2026-12-02T10:00:00.000Z' });
    `, context);
    const answer = api.answerAssistantQuery('إيه اللي محتاج قرار مني؟', NOW);
    assert.equal(answer.id, 'decision_needed');
    const text = String(answer.html).replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(text, /ماوصلتش/, 'مايردش «ماوصلتش» وفيه بيانات');
    assert.match(text, /تحصيل/, 'فيه بند تحصيل');
    assert.match(text, /صندوق الطوارئ/, 'فيه بند صندوق الطوارئ الفاضي');
    assert.match(text, /٥٠٠|500/, 'فيه رقم فعلي من البيانات');
});

// ---- المسار الكامل لكل نية كان عندها تست واحد بس: سؤال → رد → تنفيذ لو فيه تنفيذ ----

test('fullpath: الإعفاءات والتخفيضات بترد بأرقام الفترة مش «ماوصلتش»', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('الإعفاءات والتخفيضات كام؟', NOW);
    assert.equal(answer.id, 'adjustments');
    assert.match(String(answer.title), /الإعفاءات والتخفيضات/);
    assert.doesNotMatch(String(answer.html), /ماوصلتش/);
});

test('fullpath: الاستحقاقات القادمة بتسمّي الشقق والمواعيد', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('مين هيستحق الأسبوع الجاي؟', NOW);
    assert.equal(answer.id, 'upcoming_dues');
    assert.doesNotMatch(String(answer.html), /ماوصلتش/);
});

test('fullpath: نسبة التحصيل بترد بنسبة وعدد شقق', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('نسبة التحصيل كام؟', NOW);
    assert.equal(answer.id, 'collection_status');
    assert.match(String(answer.title), /موقف التحصيل/);
});

test('fullpath: آخر دفعة بترد باسم ورقم وميعاد', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('مين آخر واحد دفع؟', NOW);
    assert.equal(answer.id, 'last_payment');
    assert.doesNotMatch(String(answer.html), /ماوصلتش/);
});

test('fullpath: مين دفع الشهر كامل بيرد بقايمة مش بكارت المتأخرات', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('مين دفع الشهر كامل؟', NOW);
    assert.equal(answer.id, 'fully_paid');
    assert.match(String(answer.title), /دفعوا كامل/);
});

test('fullpath: طلب تقرير بيفتح الشاشة الصح ويحدد التاب', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('فين تقرير المصروفات؟', NOW);
    assert.equal(answer.id, 'reports-open-request');
    assert.equal(answer.reportRequest.tab, 'expenses');
    assert.match(String(answer.html), /هفتحلك تقرير/);
});

test('fullpath: سؤال النسخ الاحتياطي بيرد بخطوات الشاشة', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('فين النسخة الاحتياطية؟', NOW);
    assert.equal(answer.id, 'backup');
    assert.match(String(answer.title), /النسخ الاحتياطي/);
});

test('fullpath: ميعاد الاستحقاق بيرد بالإعدادات الحالية', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('ميعاد الاستحقاق إمتى؟', NOW);
    assert.equal(answer.id, 'settings');
    assert.doesNotMatch(String(answer.html), /ماوصلتش/);
});

test('fullpath: بيانات العمارة والمستأجر بترد من بيانات الشقق', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('بيانات المستأجر إيه؟', NOW);
    assert.equal(answer.id, 'building');
    assert.doesNotMatch(String(answer.html), /ماوصلتش/);
});

test('fullpath: الإعلانات بترد بقايمة الإعلانات المسجلة', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('فيه إعلانات جديدة؟', NOW);
    assert.equal(answer.id, 'notices');
    assert.doesNotMatch(String(answer.html), /ماوصلتش/);
});

test('fullpath: سؤال التدقيق بيرد بشاشة التقارير مش «ماوصلتش»', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('مين عدّل آخر حاجة؟', NOW);
    assert.equal(answer.id, 'reports');
    assert.doesNotMatch(String(answer.html), /ماوصلتش/);
});

test('fullpath: تحصيل من الشات — معاينة ثم تأكيد ثم تسجيل فعلي', async () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    vm.runInContext(`
        assistantModalClosed = false;
        assistantFormShowModal = null;
        closeModal = () => { assistantModalClosed = true; };
        openAssistantIncomeDraft = (draft, options) => { assistantFormShowModal = options.showModal; return true; };
        handleIncomeSubmit = async event => {
            assistantFromChat = event.assistantFromChat;
            state.income.push({ id: 'fullpath-income', amount: 500, residentId: 'r2', month: 'نوفمبر 2026' });
        };
    `, context);
    const preview = api.answerAssistantQuery('سجّل تحصيل 500 جنيه من سارة حسن شقة 7 عن نوفمبر 2026 نقدي في الخزنة الرئيسية', NOW);
    assert.equal(preview.id, 'operation-preview');
    assert.match(String(preview.html), /أكد التسجيل/);
    const before = vm.runInContext('state.income.length', context);
    assert.equal(await api.confirmAssistantOperation(), true);
    assert.equal(vm.runInContext('state.income.length', context), before + 1);
    assert.equal(vm.runInContext('assistantFromChat', context), true);
    assert.match(String(api.chatSnapshot().at(-1).html), /تم حفظ التحصيل بنجاح/);
});

test('fullpath: مصروف من الشات — معاينة ثم تأكيد ثم تسجيل فعلي', async () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    vm.runInContext(`
        openAssistantExpenseDraft = (draft, options) => true;
        handleExpenseSubmit = async event => { state.expenses.push({ id: 'fullpath-expense', amount: 300 }); };
    `, context);
    const preview = api.answerAssistantQuery('قيد مصروف كهرباء ٣٠٠ جنيه عن نوفمبر 2026', NOW);
    assert.equal(preview.id, 'operation-preview');
    assert.match(String(preview.title), /معاينة مصروف/);
    const before = vm.runInContext('state.expenses.length', context);
    assert.equal(await api.confirmAssistantOperation(), true);
    assert.equal(vm.runInContext('state.expenses.length', context), before + 1);
    assert.equal(vm.runInContext('state.expenses.at(-1).id', context), 'fullpath-expense');
});

test('fullpath: إعفاء ناقص السبب بيتطلب السبب وبعدها معاينة كاملة', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const first = api.answerAssistantQuery('اعمل إعفاء 100 جنيه لسارة حسن شقة 7 عن نوفمبر 2026', NOW);
    assert.equal(first.id, 'operation-missing');
    assert.match(String(first.html), /سبب الإجراء/);
    const completed = api.answerAssistantQuery('السبب ظرف صحي', NOW);
    assert.equal(completed.id, 'operation-preview');
    assert.match(String(completed.html), /100/);
    assert.match(String(completed.html), /أكد التسجيل/);
});

test('fullpath: إضافة شقة من الشات — معاينة كاملة بحقولها وبعدها تأكيد', async () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    vm.runInContext(`
        openAssistantResidentDraft = (draft, options) => true;
        saveResidentAndProvisionOwner = async () => { state.residents.push({ id: 'fullpath-resident', apartmentNumber: '9' }); return { ok: true }; };
        handleResidentSubmit = async () => { state.residents.push({ id: 'fullpath-resident', apartmentNumber: '9' }); };
    `, context);
    const preview = api.answerAssistantQuery('أضف ساكن كريم محمود شقة 9 اشتراك 350 جنيه هاتف 01012345678', NOW);
    assert.equal(preview.id, 'operation-preview');
    assert.match(String(preview.html), /كريم محمود/);
    assert.match(String(preview.html), /شقة 9/);
    assert.match(String(preview.html), /أكد التسجيل/);
});

test('fullpath: نشر إعلان — معاينة ثم طلب تأكيد صريح من غير نشر', () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    const before = vm.runInContext('JSON.stringify(state.notices)', context);
    const preview = api.answerAssistantQuery('انشر إعلان قطع المياه بكرة من ١٠ لـ٢', NOW);
    assert.equal(preview.id, 'notice-preview');
    assert.match(String(preview.html), /قطع المياه/);
    const confirm = api.answerAssistantQuery('انشر', NOW);
    assert.equal(confirm.id, 'notice-confirm-request');
    assert.equal(vm.runInContext('JSON.stringify(state.notices)', context), before, 'الإعلان ما اتنشرش قبل التأكيد');
});

test('fullpath: التذكيرات — طلب فتح شاشة التذكير مش «ماوصلتش»', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('ابعت تذكير للمتأخرين', NOW);
    assert.equal(answer.id, 'reminder-open-request');
    assert.match(String(answer.html), /تذكير/);
});

test('fullpath: مركز المعرفة بيرد بموضوعات الأمان والبيانات', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('بياناتي بتتخزن فين؟', NOW);
    assert.equal(answer.id, 'knowledge');
    assert.match(String(answer.title), /مركز معرفة/);
});

test('fullpath: «الناس بتدفع ازاي؟» نية طرق دفع مش مساعدة', () => {
    const { api } = createHarness(true, { role: 'manager' });
    for (const question of ['الناس بتدفع ازاي؟', 'اتدفعت بايه؟', 'توزيع طرق الدفع إيه؟']) {
        const answer = api.answerAssistantQuery(question, NOW);
        assert.equal(answer.id, 'payment_breakdown', question);
    }
    // سؤال مساعدة حقيقي لسه بيروح للمساعدة.
    assert.equal(api.answerAssistantQuery('ممكن تساعدني؟', NOW).id, 'help');
});

test('fullpath: سؤال «ازاي أسجل مصروف؟» بيروح مساعدة من غير ما يفتح معاينة', () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('ازاي أسجل مصروف؟', NOW);
    assert.equal(answer.id, 'help', 'رد مساعدة مش تنفيذ: ' + answer.id);
    assert.match(String(answer.title), /مصروف/);
    const body = String(answer.html);
    for (const step of ['تسجيل مصروف', 'الفئة', 'الصندوق', 'شهر استحقاق']) assert.match(body, new RegExp(step), 'الخطوات ناقصة: ' + step);
    assert.doesNotMatch(body, /معاينة ناقصة/);
    assert.equal(vm.runInContext('JSON.stringify(assistantOperationDraft)', context), 'null', 'مفيش مسودة اتفتحت من سؤال استفسار');
    // الأمر الصريح لسه بيفتح معاينة زي ما هو.
    const command = api.answerAssistantQuery('قيد مصروف كهرباء ٣٠٠ جنيه عن نوفمبر 2026', NOW);
    assert.equal(command.id, 'operation-preview');
});

test('fullpath: صيغ تانية لسؤال تسجيل المصروف بترد خطوات مش تنفيذ', () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    for (const question of ['إزاي أضيف مصروف', 'ازاي اقيد مصروف جديد', 'كيف اسجل مصروف؟']) {
        const answer = api.answerAssistantQuery(question, NOW);
        assert.equal(answer.id, 'help', question + ' => ' + answer.id);
        assert.match(String(answer.html), /الفئة/, question);
    }
    assert.equal(vm.runInContext('JSON.stringify(assistantOperationDraft)', context), 'null');
});

test('fullpath: «ازاي أسجل تحصيل؟» بترد خطوات التحصيل مش معاينة', () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    const answer = api.answerAssistantQuery('ازاي أسجل تحصيل؟', NOW);
    assert.equal(answer.id, 'help');
    assert.match(String(answer.title), /تحصيل/);
    for (const step of ['الشقة', 'طريقة الدفع', 'المبلغ']) assert.match(String(answer.html), new RegExp(step), step);
    assert.equal(vm.runInContext('JSON.stringify(assistantOperationDraft)', context), 'null');
});

test('fullpath: «ازاي أعدل مصروف؟» بترد خطوات التعديل مش توضيح تحويل', () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    for (const question of ['ازاي أعدل مصروف؟', 'إزاي أعدل مصروف', 'ازاي اغير مبلغ مصروف']) {
        const answer = api.answerAssistantQuery(question, NOW);
        assert.equal(answer.id, 'help', question + ' => ' + answer.id);
        assert.match(String(answer.title), /تعدل مصروف|مصروف/, question);
        for (const step of ['تعديل', 'المعاينة', 'سجل التدقيق']) assert.match(String(answer.html), new RegExp(step), question + ' ناقص: ' + step);
    }
    assert.equal(vm.runInContext('JSON.stringify(assistantOperationDraft)', context), 'null', 'سؤال تعديل بصيغة ازاي ميفتحش مسودة');
});

test('fullpath: سؤال «ازاي» عن التعديل أو الحذف ميفتحش معاينة تعديل', () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    for (const question of ['ازاي أعدل اشتراك شقة ٧', 'ازاي أحذف مصروف', 'إزاي أعدل بيانات شقة ٧']) {
        const answer = api.answerAssistantQuery(question, NOW);
        assert.notEqual(answer.id, 'mutation-edit-preview', question + ' فتحت معاينة تعديل');
        assert.notEqual(answer.id, 'mutation-delete-preview', question + ' فتحت معاينة حذف');
        assert.notEqual(answer.id, 'mutation-needs-clarification', question + ' رجعت توضيح تحويل');
        assert.equal(vm.runInContext('JSON.stringify(assistantOperationDraft)', context), 'null', question);
    }
    // الأمر الصريح لسه بيمسك التعديل.
    assert.equal(api.answerAssistantQuery('عدّل اشتراك شقة ٧ لـ ٢٥٠', NOW).id, 'operation-missing');
});

test('fullpath: «ازاي أشوف المصروفات؟» بتروح لقايمة المصروفات', () => {
    const { context, api } = createHarness(true, { role: 'manager' });
    for (const question of ['ازاي أشوف المصروفات؟', 'إزاي أعرض المصروفات', 'ازاي الاقي المصروفات']) {
        const answer = api.answerAssistantQuery(question, NOW);
        assert.equal(answer.id, 'expenses', question + ' => ' + answer.id);
        assert.match(String(answer.html), /مصروف/, question);
    }
    assert.equal(vm.runInContext('JSON.stringify(assistantOperationDraft)', context), 'null');
});

test('fullpath: «إيه اللي تعرفه؟» بتروح لنية المساعدة', () => {
    const { api } = createHarness(true, { role: 'manager' });
    for (const question of ['إيه اللي تعرفه؟', 'إيه اللي بتعرفه؟', 'تقدر تعمل إيه؟']) {
        const answer = api.answerAssistantQuery(question, NOW);
        assert.equal(answer.id, 'help', question);
    }
});

test('fullpath: السلام والشكر بيردوا تحية قصيرة من غير أرقام', () => {
    const { api } = createHarness(true, { role: 'manager' });
    assert.equal(api.answerAssistantQuery('صباح الخير', NOW).id, 'greeting');
    const thanks = api.answerAssistantQuery('شكرا', NOW);
    assert.equal(thanks.id, 'thanks');
    assert.doesNotMatch(String(thanks.html), /ج\.م/);
});

test('the morning brief shows once a day, even after reopening the chat or reloading', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const morning = new Date(2026, 10, 30, 9, 0, 0);
    const sameDayLater = new Date(2026, 10, 30, 19, 0, 0);
    const nextDay = new Date(2026, 11, 1, 9, 0, 0);
    assert.equal(api.maybeAppendAssistantMorningBrief(morning), true);
    assert.equal(api.maybeAppendAssistantMorningBrief(sameDayLater), false, 'no second copy the same day');
    assert.equal(api.maybeAppendAssistantMorningBrief(nextDay), true, 'a new day gets its own brief');
});

test('"مستحق الآن" and "هتستحق خلال ٧ أيام" are two different things in the brief', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const dueToday = api.buildAssistantMorningBriefAnswer(new Date(2026, 10, 1, 9, 0, 0)).html;
    assert.match(dueToday, /مستحق الآن/);
    assert.doesNotMatch(dueToday, /هتستحق خلال ٧ أيام/, 'a month due today is not "coming in a week"');
    const laterThisWeek = api.buildAssistantMorningBriefAnswer(new Date(2026, 9, 28, 9, 0, 0)).html;
    assert.match(laterThisWeek, /هتستحق خلال ٧ أيام/);
    assert.doesNotMatch(laterThisWeek, /مستحق الآن/);
    const nothingSoon = api.buildAssistantMorningBriefAnswer(new Date(2026, 10, 10, 9, 0, 0)).html;
    assert.doesNotMatch(nothingSoon, /هتستحق خلال ٧ أيام/, 'no week-ahead line when nothing is due inside the week');
    assert.doesNotMatch(nothingSoon, /مستحق الآن/);
});

test('the phone-only page padding never leaks into print, where A5 is narrower than 640px', () => {
    assert.match(css, /@media screen and \(max-width: 640px\) \{\s*body \{ padding-bottom: calc\(var\(--space-350\) \+ var\(--space-150\) \+ env\(safe-area-inset-bottom\)\)/, 'the mobile page padding block must be screen-only so an A5 print (≈559px) does not get it');
    assert.doesNotMatch(css, /@media \(max-width: 640px\) \{\s*body \{ padding-bottom: calc\(var\(--space-350\)/, 'no unscoped mobile block may carry the page padding');
});

test('below the desktop rail the page ends at the bottom bar clearance only: one body padding, none on main', () => {
    const below = css.split('@media screen and (min-width: 641px) and (max-width: 1023.98px)')[1].split('\n}\n')[0];
    assert.doesNotMatch(below, /main#printableArea \{ padding-bottom/);
    assert.doesNotMatch(css, /\n    main#printableArea \{ padding-bottom: var\(--space-600\)/);
    assert.doesNotMatch(css, /main#printableArea \{ padding-inline: var\(--space-100\); padding-bottom/);
});

test('the once-a-day brief is per building and per account, not once per browser session', () => {
    const { api, context } = createHarness(true, { role: 'manager' });
    const morning = new Date(2026, 10, 30, 9, 0, 0);
    assert.equal(api.maybeAppendAssistantMorningBrief(morning), true);
    context.activeBuildingId = 'building-2';
    assert.equal(api.maybeAppendAssistantMorningBrief(morning), true, 'another building still gets its own brief the same day');
    context.activeBuildingId = 'building-1';
    assert.equal(api.maybeAppendAssistantMorningBrief(morning), false, 'back to the first building: already shown today');
});

test('"كسبنا كام" is a money question and never falls back to "ماوصلتش"', () => {
    const { api } = createHarness(true, { role: 'manager' });
    for (const phrase of ['كسبنا كام', 'كسبنا كام الشهر ده', 'احنا كسبنا كام']) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.notEqual(answer.id, 'unknown', `${phrase} must be understood`);
    }
});

test('the greeting follows the device clock at 8am, 2pm and 10pm in every place it appears', () => {
    const { api } = createHarness(true, { role: 'manager' });
    const cases = [[8, 'صباح الخير'], [14, 'مساء الخير'], [22, 'سهرة سعيدة']];
    for (const [hour, expected] of cases) {
        const now = new Date(2026, 11, 1, hour, 0, 0);
        assert.match(api.buildAssistantGreetingHtml(now), new RegExp(expected + ' يا'), `chat greeting at ${hour}`);
        assert.match(api.buildAssistantMorningBriefAnswer(now).html, new RegExp('assistant-brief-greeting">' + expected), `brief greeting at ${hour}`);
        assert.equal(api.answerAssistantQuery('اهلا', now).title, expected, `greeting reply at ${hour}`);
        const element = { textContent: 'صباح الخير يا باشا' };
        api.refreshAssistantBriefGreeting({ querySelectorAll: selector => (selector === '.assistant-brief-greeting' ? [element] : []) }, now);
        assert.equal(element.textContent, expected + ' يا باشا', `a stored brief reopened at ${hour} shows the greeting of the clock`);
    }
});

test('the greeting is the Cairo clock, not UTC and not the server time', () => {
    const { api } = createHarness(true, { role: 'manager' });
    // 16:30 UTC in winter is 18:30 in Cairo: evening, never "صباح الخير".
    const utcEvening = new Date(Date.UTC(2026, 11, 1, 16, 30, 0));
    const cairo = api.appNow(utcEvening.getTime());
    assert.equal(cairo.getHours(), 18, 'appNow reads the Cairo wall clock');
    assert.equal(api.assistantTimeGreeting(cairo), 'مساء الخير');
});


test('a stored brief is refreshed on its own line: the newest brief only, and the name inside it is kept', () => {
    const { api } = createHarness(true, { role: 'manager', profileName: 'محمود سمير' });
    const yesterday = { textContent: 'صباح الخير أستاذ سمير' };
    const today = { textContent: 'صباح الخير أستاذ سمير' };
    const log = { querySelectorAll: selector => (selector === '.assistant-brief-greeting' ? [yesterday, today] : []) };
    api.refreshAssistantBriefGreeting(log, new Date(2026, 11, 1, 22, 30, 0));
    assert.equal(yesterday.textContent, 'صباح الخير أستاذ سمير', 'an older day keeps the greeting it was written with');
    assert.equal(today.textContent, 'سهرة سعيدة أستاذ سمير', 'the newest brief gets the clock greeting and keeps its name');
});

test('the refreshed greeting keeps whatever name the brief was written with, even if the profile name changed', () => {
    const { api } = createHarness(true, { role: 'manager', profileName: 'محمود سمير' });
    const written = { textContent: 'صباح الخير أستاذ سمير' };
    api.refreshAssistantBriefGreeting({ querySelectorAll: () => [written] }, new Date(2026, 11, 1, 14, 0, 0));
    assert.equal(written.textContent, 'مساء الخير أستاذ سمير', 'only the greeting words change, not the name');
});

test('"مين لسه مدفعش" answers this month\'s unpaid apartments, not cumulative arrears', () => {
    const { api } = createHarness(true, { role: 'manager' });
    for (const phrase of ['مين لسه مدفعش؟', 'كام شقة لسه مدفعتش الشهر ده؟', 'مين مسددش الشهر ده؟', 'مين مش دافع الشهر ده؟']) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'month_unpaid', `${phrase} -> month_unpaid`);
        assert.match(answer.html, /شقق لم تسدد هذا الشهر/, `${phrase} counts the month's unpaid units`);
        assert.match(answer.html, /المتأخرات المتراكمة/, `${phrase} also states the cumulative arrears`);
    }
});

test('"كام شقة متأخرة" stays on the cumulative arrears answer', () => {
    const { api } = createHarness(true, { role: 'manager' });
    for (const phrase of ['كام شقة متأخرة؟', 'مين عليه متأخرات؟', 'المتأخرات المتراكمة كام؟']) {
        assert.equal(api.answerAssistantQuery(phrase, NOW).id, 'arrears', `${phrase} -> arrears`);
    }
});

test('when every apartment paid this month the unpaid answer says so instead of listing debt', () => {
    const { api, context } = createHarness(true, { role: 'manager' });
    vm.runInContext(`state.income.push({ id: 'i9', residentId: 'r2', month: 'نوفمبر 2026', amount: 150, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-20T10:00:00.000Z' });`, context);
    const answer = api.answerAssistantQuery('مين لسه مدفعش؟', NOW);
    assert.equal(answer.id, 'month_unpaid');
    assert.match(answer.html, /كل الشقق سدّدت/);
    assert.doesNotMatch(answer.html, /المتبقي عليهم/);
});

// ── عم عبده: النية والفترة قبل الأرقام ────────────────────────────────────────
// كل تست هنا بيسأل بالسؤال اللي المدير هيكتبه بالعامية، وبيمسك رد غلط كان بيطلع قبل الإصلاح:
// سؤال مصروف بيرجع كارت ساكن، مصروف بيرجع صفر، «الشهر اللي فات» بيقارن شهرين متزحزحين،
// «أكتر من ١٠٠٠» بيدخل مقارنة، و«امبارح» بيرد بموقف الشهر.
const AUDIT_RESIDENTS = [
    { id: 'r1', name: 'أحمد علي', apartmentNumber: '3', monthlyAmount: 100, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'r2', name: 'سارة حسن', apartmentNumber: '7', monthlyAmount: 200, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'r3', name: 'كريم سمير', apartmentNumber: '9', monthlyAmount: 100, billingStartMonth: '2026-10-01', createdAt: '2026-10-01T00:00:00.000Z' }
];

const AUDIT_INCOME = [
    { id: 'ai1', residentId: 'r1', month: 'نوفمبر 2026', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-14T10:00:00.000Z' },
    { id: 'ai2', residentId: 'r2', month: 'نوفمبر 2026', amount: 50, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-03T10:00:00.000Z' },
    { id: 'ai3', residentId: 'r2', month: 'أكتوبر 2026', amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-10-04T10:00:00.000Z' }
];

const AUDIT_EXPENSES = [
    { id: 'ae1', month: 'نوفمبر 2026', title: 'نظافة', amount: 60, category: 'نظافة', cashAccountCode: 'main', date: '2026-11-04T10:00:00.000Z' },
    { id: 'ae2', month: 'نوفمبر 2026', title: 'كهرباء', amount: 40, category: 'كهرباء', cashAccountCode: 'main', date: '2026-11-05T10:00:00.000Z' },
    { id: 'ae3', month: 'نوفمبر 2026', title: 'صيانة أسانسير', amount: 2500, category: 'صيانة أسانسير', cashAccountCode: 'main', date: '2026-11-10T10:00:00.000Z' },
    { id: 'ae4', month: 'أكتوبر 2026', title: 'صيانة أسانسير', amount: 1800, category: 'صيانة أسانسير', cashAccountCode: 'main', date: '2026-10-05T10:00:00.000Z' },
    { id: 'ae5', month: 'أكتوبر 2026', title: 'كهرباء', amount: 90, category: 'كهرباء', cashAccountCode: 'main', date: '2026-10-06T10:00:00.000Z' }
];

function createAuditHarness() {
    const { context, api } = createHarness(false);
    vm.runInContext(`
        state.buildingName = 'برج الهدي';
        state.managerName = 'أ. محمد';
        state.defaultSubscription = 100;
        state.residents = ${JSON.stringify(AUDIT_RESIDENTS)};
        state.income = ${JSON.stringify(AUDIT_INCOME)};
        state.expenses = ${JSON.stringify(AUDIT_EXPENSES)};
        state.adjustments = [];
        state.cashAccountBalances = { main: 1000, development: 0, emergency: 0 };
    `, context);
    return { context, api };
}

test('a spending question that contains «على» answers about money, not about a resident named علي', () => {
    const { api } = createAuditHarness();
    const spending = ['صرفنا كام على الصيانة السنة دي؟', 'المصروف على النظافة في آخر ٣ شهور'];
    for (const phrase of spending) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'expenses', `${phrase} answers about spending`);
        assert.doesNotMatch(answer.html, /اشتراك الشهر/, `${phrase} must not answer with the resident card`);
    }
    const totals = api.answerAssistantQuery('إجمالي المتأخرات على عدد الشقق', NOW);
    assert.equal(totals.id, 'arrears', 'a totals question stays on arrears');
    assert.doesNotMatch(totals.html, /اشتراك الشهر/, 'the arrears answer is not a resident card');
    const elevator = api.answerAssistantQuery('صرفنا كام على الصيانة السنة دي؟', NOW);
    assert.match(elevator.html, /4,300/, 'the year total for صيانة is 2,500 + 1,800');
});

test('a spending question with no month answers the year instead of a bare zero', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('الأسانسير اتصرف عليه كام؟', NOW);
    assert.equal(answer.id, 'expenses');
    assert.match(answer.title, /سنة 2026/);
    assert.match(answer.html, /4,300/);
    assert.doesNotMatch(answer.html, /مفيش مصروفات مسجلة/);
});

test('a named category with no month is summed over the year and the scope is stated', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('فلوس الصيانة راحت فين', NOW);
    assert.equal(answer.id, 'expenses');
    assert.match(answer.title, /صيانة/);
    assert.match(answer.html, /سنة 2026/);
    assert.match(answer.html, /4,300/);
});

test('"الشهر اللي فات" compares this month with the one before it', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('التحصيل أقل من الشهر اللي فات ليه؟', NOW);
    assert.equal(answer.id, 'comparison');
    assert.match(answer.title, /نوفمبر 2026 وأكتوبر 2026/);
});

test('an arrears threshold is a filter, not a month comparison', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('الشقق اللي عليها متأخرات أكتر من ١٥٠٠', NOW);
    assert.equal(answer.id, 'arrears');
    assert.match(answer.title, /أكتر من/);
    assert.match(answer.html, /سارة حسن/, 'the apartment above the threshold is listed');
    assert.doesNotMatch(answer.html, /كريم سمير/, 'the apartment below the threshold is not listed');
});

test('"مين أكتر شقة عليها فلوس" asks about arrears, not about the cash box', () => {
    const { api } = createAuditHarness();
    assert.equal(api.answerAssistantQuery('مين أكتر شقة عليها فلوس؟', NOW).id, 'arrears');
});

test('"مين دفع أمبارح" answers yesterday by name, not this month\'s collection status', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مين دفع أمبارح؟', NOW);
    assert.equal(answer.id, 'today_income');
    assert.match(answer.title, /امبارح/);
    assert.match(answer.html, /أحمد علي/, 'the resident who paid on 2026-11-14 is named');
    assert.doesNotMatch(answer.html, /نسبة التحصيل/);
});

test('"إيه أكبر بند مصروف" ranks the year, not one month', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('إيه أكبر بند مصروف؟', NOW);
    assert.equal(answer.id, 'top_expenses');
    assert.match(answer.title, /سنة 2026/);
    assert.match(answer.html, /صيانة/);
});

test('"مصروف الكهرباء زاد ليه" compares electricity, not the whole building', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مصروف الكهرباء زاد ليه؟', NOW);
    assert.equal(answer.id, 'comparison');
    assert.match(answer.title, /كهرباء/);
    assert.doesNotMatch(answer.html, /الصافي/, 'the building net is not the answer to an electricity question');
});

test('a resident question that opens with the name still answers that resident', () => {
    const { api } = createAuditHarness();
    for (const phrase of ['أحمد دفع كام؟', 'سارة حسن دفعت كام؟', 'مين ساكن في شقة ٧؟']) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'resident', `${phrase} stays on the resident card`);
    }
});

test('an arrears threshold said in words («ألف») is still a number', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('الشقق اللي عليها أكتر من ألف جنيه', NOW);
    assert.equal(answer.id, 'arrears');
    assert.match(answer.title, /أكتر من/);
});

test('a threshold on payments lists who paid that much instead of comparing months', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مين دفع أكتر من ٥٠؟', NOW);
    assert.equal(answer.id, 'payments_above');
    assert.match(answer.html, /أحمد علي/, 'the 100 payment is above the threshold');
    assert.doesNotMatch(answer.html, /سارة حسن/, 'the 50 payment is not above 50');
});

test('«امس» is yesterday, not this month collection status', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مين دفع امس؟', NOW);
    assert.equal(answer.id, 'today_income');
    assert.match(answer.title, /امبارح/);
});

test('«نزل» asks for a comparison like «قل» does', () => {
    const { api } = createAuditHarness();
    assert.equal(api.answerAssistantQuery('التحصيل نزل ليه؟', NOW).id, 'comparison');
});

test('«اللفت» is the elevator in the expense category', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('كام صرفنا على اللفت؟', NOW);
    assert.equal(answer.id, 'expenses');
    assert.match(answer.title, /صيانة/);
    assert.match(answer.html, /4,300/);
});

test('an explicit month with no expenses stays that month and does not widen to the year', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مصاريف نوفمبر كام؟', NOW);
    assert.equal(answer.id, 'expenses');
    assert.match(answer.title, /نوفمبر 2026/);
    assert.doesNotMatch(answer.title, /سنة/);
});

// ── عم عبده: أسماء السكان اللي بتتقري غلط ────────────────────────────────────
// الفيكستشر ده عدائي عن قصد: ساكن اسمه «علي» لوحده، و«حسن» لوحده، و«عبد الرحمن محسن»،
// و«كريم» لوحده. كل واحد فيهم كلمة عادية في العربي، فمطابقة الاسم بالجزء كانت بتخلي
// أي سؤال فلوس يرجّع كارت ساكن، و«محسن» كانت بتقرا «حسن». التستات دي لازم تفشل قبل الإصلاح.
const HOSTILE_RESIDENTS = [
    { id: 'h1', name: 'علي', apartmentNumber: '11', monthlyAmount: 100, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'h2', name: 'حسن', apartmentNumber: '5', monthlyAmount: 100, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'h3', name: 'عبد الرحمن محسن', apartmentNumber: '14', monthlyAmount: 100, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'h4', name: 'كريم', apartmentNumber: '3', monthlyAmount: 100, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'h5', name: 'سارة حسن', apartmentNumber: '7', monthlyAmount: 200, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' }
];

const HOSTILE_INCOME = [
    { id: 'hi1', residentId: 'h1', month: 'نوفمبر 2026', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-14T10:00:00.000Z' },
    { id: 'hi2', residentId: 'h2', month: 'نوفمبر 2026', amount: 500, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-02T10:00:00.000Z' },
    { id: 'hi3', residentId: 'h3', month: 'نوفمبر 2026', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-06T10:00:00.000Z' }
];

function createHostileHarness() {
    const { context, api } = createHarness(false);
    vm.runInContext(`
        state.buildingName = 'برج الهدي';
        state.managerName = 'أ. محمد';
        state.defaultSubscription = 100;
        state.residents = ${JSON.stringify(HOSTILE_RESIDENTS)};
        state.income = ${JSON.stringify(HOSTILE_INCOME)};
        state.expenses = ${JSON.stringify(AUDIT_EXPENSES)};
        state.adjustments = [];
        state.cashAccountBalances = { main: 1000, development: 0, emergency: 0 };
    `, context);
    return { context, api };
}

test('building money questions stay money questions even with a resident named «علي»', () => {
    const { api } = createHostileHarness();
    const cases = [
        ['صرفنا كام على الصيانة السنة دي؟', 'expenses', /4,300/],
        ['المصروف على النظافة', 'expenses', /60 ج\.م/],
        ['الأسانسير اتصرف عليه كام؟', 'expenses', /4,300/]
    ];
    for (const [phrase, id, money] of cases) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, id, `${phrase} -> ${id}`);
        assert.match(answer.html, money, `${phrase} shows the money actually spent`);
        assert.doesNotMatch(answer.html, /شقة 11/, `${phrase} is not a resident card`);
        assert.doesNotMatch(answer.html, /علي/, `${phrase} does not name a resident`);
    }
});

test('a threshold question is not hijacked by a resident whose name is an ordinary word', () => {
    const { api } = createHostileHarness();
    const answer = api.answerAssistantQuery('مين عليه أكتر من ٥٠٠؟', NOW);
    assert.equal(answer.id, 'arrears');
    assert.match(answer.title, /أكتر من/);
    assert.match(answer.html, /إجمالي متأخراتهم/, 'it is the aggregate threshold answer, not one resident card');
});

test('«محسن» is not «حسن»: a whole-word name match does not fall back to a substring', () => {
    const { api } = createHostileHarness();
    const answer = api.answerAssistantQuery('محسن دفع كام؟', NOW);
    assert.equal(answer.id, 'resident');
    assert.match(answer.title, /شقة 14/, 'محسن is عبد الرحمن محسن in شقة 14');
    assert.doesNotMatch(answer.title, /شقة 5/, 'حسن in شقة 5 is a different resident');
});

test('a full name still answers that resident even when one of its words is an ordinary word', () => {
    const { api } = createHostileHarness();
    const answer = api.answerAssistantQuery('عبد الرحمن محسن دفع كام؟', NOW);
    assert.equal(answer.id, 'resident');
    assert.match(answer.title, /شقة 14/);
    assert.match(answer.title, /عبد الرحمن محسن/);
    const byApartment = api.answerAssistantQuery('شقة 11 دفع كام؟', NOW);
    assert.equal(byApartment.id, 'resident', 'the apartment number is still the strongest address');
    assert.match(byApartment.title, /شقة 11/);
});

test('a lone name that is an ordinary word asks which resident instead of guessing', () => {
    const { api } = createHostileHarness();
    for (const [phrase, name] of [['علي دفع كام؟', /علي/], ['حسن دفع كام؟', /حسن/], ['كريم عليه كام؟', /كريم/]]) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'resident-or-money', `${phrase} asks instead of answering`);
        assert.match(answer.title, /تقصد مين/);
        assert.match(answer.html, name, `${phrase} lists the resident it could mean`);
        assert.match(answer.html, /شقة \d+/, `${phrase} gives the apartment so the manager can pick`);
    }
});

test('a compound name nobody registered asks instead of answering about another resident', () => {
    const { api } = createHostileHarness();
    // «عبد» is a name particle inside «عبد الرحمن محسن»، و«حسن» اسم ساكن تاني. السؤال ده عن
    // شخص مش مسجّل، فمينفعش يتحوّل لكارت حد تاني برقمه.
    const answer = api.answerAssistantQuery('حسن عبد الله اشتراكه كام؟', NOW);
    assert.equal(answer.id, 'resident-or-money', 'half a name is a question, not a card');
    assert.match(answer.title, /تقصد مين/);
    assert.doesNotMatch(answer.html, /1,000 ج\.م/, 'no confident number for a person we could not identify');
});

// ── عم عبده: أسئلة الشغل اليومي (المرحلة ب) ──────────────────────────────────
// كل سؤال هنا المدير بيسأله كل يوم، والرقم اللي بيرد بيه موجود في الداتا أصلاً.
test('«مين محتاج تذكير؟» lists the units with arrears instead of saying it did not understand', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مين محتاج تذكير؟', NOW);
    assert.equal(answer.id, 'reminder_needed');
    assert.match(answer.title, /محتاجين تذكير/);
    assert.match(answer.html, /سارة حسن/, 'the unit with arrears is named');
    assert.match(answer.html, /كريم سمير/, 'the unit that never paid is named');
    assert.match(answer.html, /3 من 3/, 'every unit with arrears is counted');
});

test('«مين الشقق اللي محتاجة تذكير النهارده؟» reaches the same reminder list', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مين الشقق اللي محتاجة تذكير النهارده؟', NOW);
    assert.equal(answer.id, 'reminder_needed');
    assert.match(answer.html, /سارة حسن/);
});

test('«كام المفروض نحصل الشهر ده؟» answers with the month due, not zero and not the year', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('كام المفروض نحصل الشهر ده؟', NOW);
    assert.equal(answer.id, 'expected_collection');
    assert.match(answer.title, /نوفمبر 2026/);
    assert.match(answer.html, /400 ج\.م/, 'the month due is the three subscriptions');
    assert.match(answer.html, /150 ج\.م/, 'what was actually collected this month');
    assert.match(answer.html, /250 ج\.م/, 'what is still missing');
});

test('«لو كل الناس دفعت هنحصل كام؟» is the same expected collection', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('لو كل الناس دفعت هنحصل كام؟', NOW);
    assert.equal(answer.id, 'expected_collection');
    assert.match(answer.html, /400 ج\.م/);
});

test('«مين آخر واحد دفع؟» names the last payer instead of the month total', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مين آخر واحد دفع؟', NOW);
    assert.equal(answer.id, 'last_payment');
    assert.match(answer.html, /أحمد علي/, 'the 14 November payment is the latest');
    assert.match(answer.html, /100 ج\.م/);
    assert.doesNotMatch(answer.html, /إجمالي التحصيل/);
});

test('«الشقق اللي دفعت بالكامل» lists who settled the month and leaves out partial payers', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('الشقق اللي دفعت بالكامل', NOW);
    assert.equal(answer.id, 'fully_paid');
    assert.match(answer.html, /أحمد علي/, 'paid the full 100');
    assert.doesNotMatch(answer.html, /سارة حسن/, 'paid 50 of 200 so not complete');
});

test('«كام واحد دفع نقدي وكام تحويل؟» counts the payments by method', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('كام واحد دفع نقدي وكام تحويل؟', NOW);
    assert.equal(answer.id, 'payment_breakdown');
    assert.match(answer.html, /نقد/);
    assert.match(answer.html, /2 دفعة/, 'the two November payments are counted');
    assert.doesNotMatch(answer.html, /جاوبت على جزء واحد/, 'the whole question is answered here');
});

test('«مين دفع بالفيزا؟» stays on the payment method answer and says when nobody did', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مين دفع بالفيزا؟', NOW);
    assert.equal(answer.id, 'payment_breakdown');
    assert.match(answer.html, /مفيش دفعات/, 'the seed has no card payments, so it says so');
});

test('a payment with no method recorded shows up as «غير محدد» instead of disappearing', () => {
    const { context, api } = createAuditHarness();
    vm.runInContext(`state.income.push({ id: 'ai4', residentId: 'r3', month: 'نوفمبر 2026', amount: 30, purposeCode: 'subscription', cashAccountCode: 'main', date: '2026-11-09T10:00:00.000Z' });`, context);
    const answer = api.answerAssistantQuery('كام واحد دفع نقدي وكام تحويل؟', NOW);
    assert.equal(answer.id, 'payment_breakdown');
    assert.match(answer.html, /غير محدد/, 'the unlabelled payment is still counted and named');
    assert.match(answer.html, /30 ج\.م/, 'its amount is not dropped');
});

test('«المفروض يدخل كام الشهر ده» is the expected collection, not what came in', () => {
    const { api } = createAuditHarness();
    for (const phrase of ['المفروض يدخل كام الشهر ده', 'الشهر ده المفروض يدخل كام']) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'expected_collection', `${phrase} -> expected_collection`);
        assert.match(answer.html, /400 ج\.م/, `${phrase} shows the month due`);
        assert.match(answer.html, /150 ج\.م/, `${phrase} shows what was collected`);
    }
});

test('«كام لسه متبقي الشهر ده» is the same expected collection', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('كام لسه متبقي الشهر ده', NOW);
    assert.equal(answer.id, 'expected_collection');
    assert.match(answer.html, /250 ج\.م/);
});

test('«مين آخر واحد سدّد» is a question, not a payment entry that needs data', () => {
    const { api } = createAuditHarness();
    for (const phrase of ['مين آخر واحد سدّد؟', 'مين اخر واحد سدد']) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'last_payment', `${phrase} -> last_payment`);
        assert.match(answer.html, /أحمد علي/);
        assert.doesNotMatch(answer.html, /بيانات تحصيل ناقصة/);
    }
});

test('«توزيع طرق الدفع» reaches the payment method breakdown by its own name', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('توزيع طرق الدفع', NOW);
    assert.equal(answer.id, 'payment_breakdown');
    assert.match(answer.html, /نقد/);
});

test('a zero amount payment is not counted in the payment count', () => {
    const { context, api } = createAuditHarness();
    vm.runInContext(`state.income.push({ id: 'ai0', residentId: 'r3', month: 'نوفمبر 2026', amount: 0, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-11T10:00:00.000Z' });`, context);
    const answer = api.answerAssistantQuery('توزيع طرق الدفع', NOW);
    assert.equal(answer.id, 'payment_breakdown');
    assert.match(answer.html, /عدد الدفعات<\/span><strong>2</, 'the count matches the method rows, not the zero row');
    assert.match(answer.html, /2 دفعة/);
});

test('«مين أرن عليه» and «مين أتصل بيه» give the reminder list', () => {
    const { api } = createAuditHarness();
    for (const phrase of ['مين أرن عليه؟', 'مين أتصل بيه؟']) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'reminder_needed', `${phrase} -> reminder_needed`);
        assert.match(answer.html, /سارة حسن/);
    }
});

test('«مين عنده إيصال» lists this month receipts with names', () => {
    const { api } = createAuditHarness();
    const answer = api.answerAssistantQuery('مين عنده إيصال', NOW);
    assert.equal(answer.id, 'month_receipts');
    assert.match(answer.title, /نوفمبر 2026/);
    assert.match(answer.html, /أحمد علي/);
    assert.match(answer.html, /150 ج\.م/);
});

test('«مين متأخر شهرين» filters by number of months, not by the cumulative total', () => {
    const { api } = createAuditHarness();
    for (const phrase of ['مين متأخر شهرين؟', 'الشقق اللي عليها أكتر من شهرين']) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'arrears_months', `${phrase} -> arrears_months`);
        assert.match(answer.title, /2 شهور/);
        assert.doesNotMatch(answer.html, /مقارنة/, `${phrase} is not a month comparison`);
    }
});

test('the receipt count and the payment method count agree when a zero row exists', () => {
    const { context, api } = createAuditHarness();
    vm.runInContext(`state.income.push({ id: 'ai0', residentId: 'r3', month: 'نوفمبر 2026', amount: 0, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-11T10:00:00.000Z' });`, context);
    const receipts = api.answerAssistantQuery('ايصالات الشهر ده', NOW);
    const methods = api.answerAssistantQuery('توزيع طرق الدفع', NOW);
    assert.equal(receipts.id, 'income');
    assert.equal(methods.id, 'payment_breakdown');
    assert.match(receipts.html, /عدد الدفعات<\/span><strong>2</, 'a zero amount row is not a payment');
    assert.match(methods.html, /عدد الدفعات<\/span><strong>2</);
});

// ── عم عبده: كلمات العمارة اللي المدير بيقولها فعلاً
const VOCAB_EXPENSES = [
    { id: 've1', month: 'نوفمبر 2026', title: 'أنبوبة غاز', amount: 120, category: 'غاز', cashAccountCode: 'main', date: '2026-11-02T10:00:00.000Z' },
    { id: 've2', month: 'نوفمبر 2026', title: 'موتور المياه', amount: 800, category: 'موتور', cashAccountCode: 'main', date: '2026-11-03T10:00:00.000Z' },
    { id: 've3', month: 'نوفمبر 2026', title: 'صيانة الجراج', amount: 300, category: 'جراج', cashAccountCode: 'main', date: '2026-11-04T10:00:00.000Z' },
    { id: 've4', month: 'نوفمبر 2026', title: 'كاميرات المراقبة', amount: 450, category: 'كاميرات', cashAccountCode: 'main', date: '2026-11-05T10:00:00.000Z' },
    { id: 've5', month: 'نوفمبر 2026', title: 'لمبات السلم', amount: 70, category: 'لمبات', cashAccountCode: 'main', date: '2026-11-06T10:00:00.000Z' },
    { id: 've6', month: 'نوفمبر 2026', title: 'صيانة تكييف', amount: 900, category: 'تكييف', cashAccountCode: 'main', date: '2026-11-07T10:00:00.000Z' },
    { id: 've7', month: 'نوفمبر 2026', title: 'تراخيص المبنى', amount: 200, category: 'تراخيص', cashAccountCode: 'main', date: '2026-11-08T10:00:00.000Z' },
    { id: 've8', month: 'نوفمبر 2026', title: 'دهان السلم', amount: 500, category: 'دهان', cashAccountCode: 'main', date: '2026-11-09T10:00:00.000Z' },
    { id: 've9', month: 'أكتوبر 2026', title: 'موتور المياه', amount: 150, category: 'موتور', cashAccountCode: 'main', date: '2026-10-12T10:00:00.000Z' },
    { id: 've10', month: 'أكتوبر 2026', title: 'دهان السلم', amount: 350, category: 'دهان', cashAccountCode: 'main', date: '2026-10-15T10:00:00.000Z' },
    { id: 've11', month: 'أكتوبر 2026', title: 'لمبات السلم', amount: 90, category: 'لمبات', cashAccountCode: 'main', date: '2026-10-10T10:00:00.000Z' },
    { id: 've12', month: 'نوفمبر 2026', title: 'تشطيب مدخل العمارة', amount: 250, category: 'مدخل', cashAccountCode: 'main', date: '2026-11-10T10:00:00.000Z' },
    { id: 've13', month: 'أكتوبر 2026', title: 'تصليح باب المدخل', amount: 400, category: 'مدخل', cashAccountCode: 'main', date: '2026-10-08T10:00:00.000Z' },
    { id: 've14', month: 'نوفمبر 2026', title: 'مقاولة الحاج مسلم', amount: 600, category: 'مقاولات', cashAccountCode: 'main', date: '2026-11-11T10:00:00.000Z' }
];

function createVocabularyHarness() {
    const { context, api } = createHarness(false);
    vm.runInContext(`
        state.buildingName = 'برج الهدي';
        state.managerName = 'أ. محمد';
        state.defaultSubscription = 100;
        state.residents = ${JSON.stringify(AUDIT_RESIDENTS)};
        state.income = ${JSON.stringify(AUDIT_INCOME)};
        state.expenses = ${JSON.stringify(VOCAB_EXPENSES)};
        state.adjustments = [];
        state.cashAccountBalances = { main: 1000, development: 0, emergency: 0 };
    `, context);
    return { context, api };
}

test('«صرفنا كام على الغاز» opens the gas items, not the whole building spending', () => {
    const { api } = createVocabularyHarness();
    const answer = api.answerAssistantQuery('صرفنا كام على الغاز السنة دي؟', NOW);
    assert.equal(answer.id, 'expenses');
    assert.match(answer.title, /غاز/);
    assert.match(answer.html, /120 ج\.م/);
});

test('«الموتور» and «الدهان» are maintenance words the manager actually writes', () => {
    const { api } = createVocabularyHarness();
    const motor = api.answerAssistantQuery('صرفنا كام على الموتور؟', NOW);
    assert.equal(motor.id, 'expenses');
    assert.match(motor.title, /صيانة/);
    assert.match(motor.html, /800 ج\.م/);

    const paint = api.answerAssistantQuery('صرفنا كام على الدهان؟', NOW);
    assert.equal(paint.id, 'expenses');
    assert.match(paint.html, /500 ج\.م/);
});

test('«قارن مصروف الموتور نوفمبر بأكتوبر» compares the spoken item only, not the whole label', () => {
    const cases = [
        ['قارن مصروف الموتور نوفمبر بأكتوبر', /صيانة/, /800 ج\.م مقابل 150 ج\.م/],
        ['قارن مصروف الدهان نوفمبر بأكتوبر', /صيانة/, /500 ج\.م مقابل 350 ج\.م/],
        ['قارن مصروف اللمبات نوفمبر بأكتوبر', /لمبات ومفاتيح/, /70 ج\.م مقابل 90 ج\.م/],
        ['قارن مصروف المدخل نوفمبر بأكتوبر', /مدخل وواجهة/, /250 ج\.م مقابل 400 ج\.م/]
    ];
    for (const [phrase, title, money] of cases) {
        const { api } = createVocabularyHarness();
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'comparison', `${phrase} -> comparison`);
        assert.match(answer.title, title, `${phrase} keeps its category name`);
        assert.match(answer.html, money, `${phrase} compares the actual item amounts`);
        assert.doesNotMatch(answer.html, /1,200/, `${phrase} must not sum label-twin rows`);
        assert.doesNotMatch(answer.html, /2,500/, `${phrase} must not swallow the whole category`);
    }
});

test('«قارن مصروف الصيانة» itself still opens the whole maintenance category', () => {
    const { api } = createVocabularyHarness();
    const answer = api.answerAssistantQuery('قارن مصروف الصيانة نوفمبر بأكتوبر', NOW);
    assert.equal(answer.id, 'comparison');
    assert.match(answer.title, /صيانة/);
    assert.match(answer.html, /2,500 ج\.م مقابل 900 ج\.م/);
});

test('«ارخص» is not a licence and «مسلم» is not a staircase: short roots match whole words only', () => {
    const { api: cheapestApi } = createVocabularyHarness();
    const cheapest = cheapestApi.answerAssistantQuery('ايه ارخص بند اتصرف الشهر ده؟', NOW);
    assert.equal(cheapest.id, 'expenses');
    assert.doesNotMatch(cheapest.title, /تراخيص/);
    assert.doesNotMatch(cheapest.html, /تراخيص المبنى/);

    const { api: stairsApi } = createVocabularyHarness();
    const stairs = stairsApi.answerAssistantQuery('صرفنا كام على السلم؟', NOW);
    assert.equal(stairs.id, 'expenses');
    assert.match(stairs.title, /مدخل وواجهة/);
    assert.match(stairs.html, /1,010 ج\.م/);
    assert.doesNotMatch(stairs.html, /مسلم/);

    const { api: lightApi } = createVocabularyHarness();
    const light = lightApi.answerAssistantQuery('فلوس النور كام؟', NOW);
    assert.equal(light.id, 'expenses');
    assert.match(light.title, /كهرباء/);
});

test('garage, cameras, bulbs, air conditioning and licences each answer their own items', () => {
    const { api } = createVocabularyHarness();
    const cases = [
        ['صرفنا كام على الجراج؟', /جراج/, /300 ج\.م/],
        ['الكاميرات صرفنا عليها كام؟', /كاميرات/, /450 ج\.م/],
        ['صرفنا كام على اللمبات؟', /لمبات/, /70 ج\.م/],
        ['مصاريف التكييف', /تكييف/, /900 ج\.م/],
        ['التراخيص صرفنا عليها كام؟', /تراخيص/, /200 ج\.م/]
    ];
    for (const [phrase, title, money] of cases) {
        const answer = api.answerAssistantQuery(phrase, NOW);
        assert.equal(answer.id, 'expenses', `${phrase} -> expenses`);
        assert.match(answer.title, title, `${phrase} opens its own category`);
        assert.match(answer.html, money, `${phrase} shows its own total`);
    }
});

test('the assistant never shows «مدير النظام» as the manager name', () => {
    const { context } = createAuditHarness();
    const run = (name, source) => vm.runInContext(`state.managerName = ${JSON.stringify(name)}; ${source}`, context);
    assert.equal(run('أ. محمد', 'assistantManagerName()'), 'أ. محمد');
    assert.equal(run('مدير النظام', 'assistantManagerName()'), '');
    assert.equal(run('مدير العمارة', 'assistantManagerName()'), '');
    assert.equal(run('', 'assistantManagerName()'), '');
});

test('settings and the sidebar read the manager name through the same cleaner', () => {
    const settingsSource = fs.readFileSync(path.join(__dirname, '..', 'js/settings.js'), 'utf8');
    assert.doesNotMatch(settingsSource, /\.value = state\.managerName/);
    assert.doesNotMatch(settingsSource, /\|\| String\(state\.managerName/);
    assert.equal((settingsSource.match(/storableManagerName\(state\.managerName\)/g) || []).length, 3);
});

test('«مين متأخر اكتر من شهر» يعني شهرين فأكتر مش شهر، والصياغة سليمة', () => {
    const { api } = createHarness(true);
    const answer = api.answerAssistantQuery('مين متأخر اكتر من شهر', NOW);
    assert.equal(answer.id, 'arrears_aged');
    assert.match(answer.title, /شهرين فأكتر/);
    assert.doesNotMatch(answer.title, /١ شهور|1 شهور/);
    assert.doesNotMatch(String(answer.html), /١ شهور|1 شهور/);
    // الصيغة الشاملة ما اتغيرتش: «٣ شهور فأكتر» فاضلة ٣.
    const inclusive = api.answerAssistantQuery('متأخرين ٣ شهور فأكتر', NOW);
    assert.match(inclusive.title, /[٣3] شهور فأكتر/);
});

test('«المتأخرات وقارنه بالشهر اللي فات» بيجاوب الاتنين، ومفيش تنبيه «جزء واحد بس»', () => {
    const { api } = createHarness(true);
    const answer = api.answerAssistantQuery('المتأخرات وقارنه بالشهر اللي فات', NOW);
    assert.equal(answer.id, 'compound');
    const text = String(answer.html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.match(text, /المتأخرات/);
    assert.match(text, /المقارنة|مقارنة/);
    assert.doesNotMatch(text, /جاوبت على جزء واحد بس/);
});

test('a named month decides the unpaid answer: «مين مدفعش أكتوبر» answers October, not the current month', () => {
    const { api } = createHarness(true);
    const october = api.answerAssistantQuery('مين مدفعش أكتوبر', NOW);
    assert.equal(october.id, 'month_unpaid');
    assert.match(october.title, /أكتوبر/);
    assert.doesNotMatch(october.title, /نوفمبر/);
    const september = api.answerAssistantQuery('مين لسه ما دفعش في سبتمبر', NOW);
    assert.match(september.title, /سبتمبر/);
    assert.doesNotMatch(september.title, /نوفمبر/);
});

test('two named apartments are both answered: «شقة 3 وشقة 7 كام عليهم»', () => {
    const { api } = createHarness(true);
    const answer = api.answerAssistantQuery('شقة 3 وشقة 7 كام عليهم', NOW);
    assert.equal(answer.id, 'resident');
    assert.doesNotMatch(answer.title, /في أكتر من مالك مطابق/);
    const sections = (answer.html.match(/assistant-compound-section/g) || []).length;
    assert.equal(sections, 2);
    assert.match(answer.html, /شقة 3/);
    assert.match(answer.html, /شقة 7/);
});

test('a card month label carries Arabic-Indic digits while the stored month key stays Latin', () => {
    const { api } = createHarness();
    assert.equal(api.assistantMonthDisplay('نوفمبر 2026'), 'نوفمبر ٢٠٢٦');
    assert.equal(api.assistantMonthDisplay(''), '');
    // Every resident card goes through the helper, so the reason card can never disagree with the flat card.
    const source = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');
    assert.equal((source.match(/assistantMonthDisplay\(/g) || []).length, 5, 'helper definition + three card titles + the arrears current-month row');
});

test('a month that is fully paid says «تم السداد» instead of an outstanding zero', () => {
    const { api, context } = createHarness(true);
    // سارة عليها ١٢٠ في نوفمبر (٢٠٠ اشتراك − ٣٠ إعفاء − ٥٠ مدفوعة): بتسدد الباقي فيبقى الشهر مسدد بالكامل.
    vm.runInContext("state.income.push({ id: 'i-paid', residentId: 'r2', month: 'نوفمبر 2026', amount: 120, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-10T10:00:00.000Z' })", context);
    const answer = api.answerAssistantQuery('ملخص نوفمبر 2026', NOW);
    assert.equal(answer.id, 'summary');
    assert.match(answer.html, /تم السداد/);
    assert.match(answer.html, /متبقي نوفمبر 2026/);
    // الصفر ما يتقالش: لا «غير محصل ٠» ولا «مستحق ٠».
    assert.doesNotMatch(answer.html, /غير محصل نوفمبر 2026/);
    assert.doesNotMatch(answer.html, /مستحق نوفمبر 2026<\/span><strong>٠/);
});

test('a month with no subscription due shows no due row at all', () => {
    const { api, context } = createHarness(true);
    // كل الشقق اشتراكها صفر: مفيش مستحق أصلًا، فالسطر ما يظهرش بدل «مستحق ٠ ج.م».
    vm.runInContext("state.residents.forEach(resident => { resident.monthlyAmount = 0; }); state.adjustments = [];", context);
    const answer = api.answerAssistantQuery('ملخص نوفمبر 2026', NOW);
    assert.equal(answer.id, 'summary');
    assert.doesNotMatch(answer.html, /مستحق نوفمبر 2026/);
    assert.doesNotMatch(answer.html, /غير محصل نوفمبر 2026/);
    assert.match(answer.html, /التحصيل المسجل/);
});

test('a resident answer that inherited another month names it in the rows, not only in the title', () => {
    const { context, api } = createHarness();
    const resident = vm.runInContext(`state.residents.find(item => item.apartmentNumber === '7')`, context);
    const october = api.resolveAssistantPeriod('كشف حساب شقة 7 عن أكتوبر 2026', NOW);
    const past = api.buildAssistantResidentAnswer(resident, NOW, october);
    assert.match(past.html, /مدفوع أكتوبر/);
    assert.match(past.html, /المتبقي أكتوبر/);
    assert.ok(!/المتبقي هذا الشهر/.test(past.html), 'a past month must not be called this month');

    const current = api.resolveAssistantPeriod('شقة 7 كام عليها', NOW);
    const nowAnswer = api.buildAssistantResidentAnswer(resident, NOW, current);
    assert.match(nowAnswer.html, /المتبقي نوفمبر/); // main labels the current month by name too
});

test('عم عبده: أسئلة الأماكن وبره النطاق ليها ردود مختلفة ومفيدة مش قالب واحد', () => {
    const { api } = createHarness();
    const places = api.answerAssistantQuery('فين أقرب صيدلية؟', NOW);
    const code = api.answerAssistantQuery('اكتبلي كود بايثون يرتب قايمة', NOW);
    const joke = api.answerAssistantQuery('قولي نكتة', NOW);
    assert.equal(places.id, 'places');
    assert.equal(code.id, 'off_topic');
    assert.notEqual(places.html, code.html);
    assert.ok(places.html.includes('صيدلية'));
    for (const answer of [places, code, joke]) assert.ok(!answer.html.includes('ماوصلتش للمقصود'));
    const again = api.answerAssistantQuery('فين أقرب صيدلية؟', NOW);
    assert.notEqual(again.html, places.html, 'نفس السؤال مرتين بصياغتين مختلفتين');
});

test('عم عبده: سؤال المكان بيرد بالمكان واللينك على الخرائط من غير أي مفتاح مدفوع', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('فين أقرب صيدلية؟', NOW);
    assert.equal(answer.id, 'places');
    assert.match(answer.html, /https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=/, 'رابط بحث خرائط جوجل المباشر');
    assert.match(decodeURIComponent(answer.html), /صيدلية القاهرة/, 'اللينك بيبني البحث من اسم المكان والمنطقة');
    assert.match(answer.html, /target="_blank"/);
    assert.match(answer.html, /rel="noopener"/);
    assert.match(answer.title, /صيدلية/, 'العنوان بيسمي المكان');
    assert.doesNotMatch(answer.html, /مفيش عندي خريطة/, 'مش بيقول مفيش خريطة بعد النهارده');
    assert.equal(api.isSafeAssistantHtml(answer.html), true, 'الرد بيتخزن ويتعرض زي ما هو');
    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const ownerPlaces = owner.api.answerAssistantQuery('فين أقرب صيدلية؟', NOW);
    assert.equal(ownerPlaces.id, 'places', 'المالك كمان بياخد المكان واللينك');
});

test('عم عبده: منطقة رابط الأماكن بتتقري من إعدادات البرج وبترجع للقاهرة لو فاضية', () => {
    const { context, api } = createHarness();
    const fallback = api.answerAssistantQuery('فين أقرب صيدلية؟', NOW);
    assert.match(decodeURIComponent(fallback.html), /صيدلية القاهرة/, 'من غير إعداد بيستخدم القاهرة');
    vm.runInContext("state.buildingCity = 'المحلة الكبرى'", context);
    const configured = api.answerAssistantQuery('فين أقرب صيدلية؟', NOW);
    assert.match(decodeURIComponent(configured.html), /صيدلية المحلة الكبرى/, 'اللينك بيتبني من إعداد البرج');
    assert.match(configured.title, /المحلة الكبرى/);
    assert.doesNotMatch(decodeURIComponent(configured.html), /صيدلية القاهرة/);
    vm.runInContext("state.buildingCity = '   '", context);
    const blank = api.answerAssistantQuery('فين أقرب صيدلية؟', NOW);
    assert.match(decodeURIComponent(blank.html), /صيدلية القاهرة/, 'خانة فاضية معناها الافتراضي');
});

test('عم عبده: الجو بياخد المدينة من إعدادات البرج والافتراضي القاهرة', () => {
    const { context, api } = createHarness();
    const fallback = api.answerAssistantQuery('الجو عامل ايه النهارده؟', NOW);
    assert.equal(fallback.id, 'weather');
    assert.equal(fallback.weatherPlace, 'القاهرة', 'من غير إعداد بيستخدم القاهرة');
    assert.match(fallback.title, /القاهرة/);
    vm.runInContext("state.buildingCity = 'المحلة الكبرى'", context);
    const configured = api.answerAssistantQuery('الجو عامل ايه النهارده؟', NOW);
    assert.equal(configured.weatherPlace, 'المحلة الكبرى', 'مدينة البرج من الإعدادات');
    assert.match(configured.title, /المحلة الكبرى/);
    const asked = api.answerAssistantQuery('الجو في اسكندريه بكره؟', NOW);
    assert.equal(asked.weatherPlace, 'اسكندريه', 'المكان اللي في السؤال بيكسب');
});

test('عم عبده: سطر اقتراحات بعد كل رد، ٣ بالكتير، ومن غير تكرار', () => {
    const { context } = createHarness();
    const ask = question => vm.runInContext(
        `assistantAnswerHtml(answerAssistantQuery(${JSON.stringify(question)}, new Date(2026, 10, 15, 12, 0, 0)))`, context);
    const suggestionsOf = html => {
        const block = html.match(/class="assistant-suggest"[\s\S]*?<\/p>/);
        if (!block) return [];
        return Array.from(block[0].matchAll(/class="assistant-suggest-item">([^<]+)</g), match => match[1]);
    };
    const offered = [];
    for (const question of ['ملخص الشهر', 'رصيد الخزنة كام؟', 'مين عليه متأخرات؟', 'مصروفات الشهر', 'تحصيل الشهر']) {
        const html = ask(question);
        assert.match(html, /تقدر تسألني كمان عن:/, `سطر الاقتراحات موجود بعد «${question}»`);
        const items = suggestionsOf(html);
        assert.ok(items.length >= 1 && items.length <= 3, 'من اقتراح واحد لتلاتة بالكتير');
        assert.equal(new Set(items).size, items.length, 'مفيش تكرار جوه نفس السطر');
        assert.deepEqual(items.filter(item => offered.slice(-6).includes(item)), [], 'مفيش اقتراح اتكرر في آخر كام رد');
        offered.push(...items);
    }
    const greeting = vm.runInContext('assistantAnswerHtml({ id: \'greeting\', title: \'أهلاً\', html: \'<p class="assistant-note">أهلاً بيك</p>\' })', context);
    assert.doesNotMatch(greeting, /تقدر تسألني كمان عن:/, 'الترحيب بيفضل محايد من غير اقتراحات');
    const confirm = vm.runInContext('assistantAnswerHtml({ id: \'operation-confirm-request\', title: \'تأكيد\', html: \'<p class="assistant-note">أكد؟</p>\' })', context);
    assert.doesNotMatch(confirm, /تقدر تسألني كمان عن:/, 'طلبات التأكيد من غير سطر اقتراحات');
});

test('عم عبده: «فين تقرير الخزنة؟» يفتح تقرير الخزنة مش يعرض الأرصدة', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('فين تقرير الخزنة؟', NOW);
    assert.equal(answer.id, 'reports-open-request');
    assert.equal(answer.reportRequest.tab, 'cashflow');
});

test('عم عبده: سؤال من غير فترة بيقول صراحة إنه حسب الشهر الحالي', () => {
    const { api } = createHarness();
    const answer = api.answerAssistantQuery('كام إجمالي التحصيلات؟', NOW);
    assert.match(answer.html, /حسب الشهر الحالي/);
    const explicit = api.answerAssistantQuery('كام إجمالي التحصيلات في أكتوبر؟', NOW);
    assert.doesNotMatch(explicit.html, /حسب الشهر الحالي/);
});

test('عم عبده: حدود المالك — نفس الأسئلة بتجيب للمدير أرقام العمارة وللمالك شقته بس', () => {
    const manager = createHarness(true).api;
    // أسوأ حالة: بيانات العمارة كلها موجودة في الذاكرة ومع ذلك المالك لازم يتقيد بشقته.
    const owner = createHarness(true, { role: 'owner', residentId: 'r1' }).api;
    const strip = html => String(html).replace(/<[^>]+>/g, ' ');
    const probes = [
        'كام إجمالي التحصيلات؟',
        'رصيد الخزنة كام؟',
        'مين عليه متأخرات؟',
        'سارة حسن دفعت كام؟',
        'شقة 7 عليها كام؟',
        'المصروفات كام؟'
    ];
    const report = probes.map(question => {
        const m = strip(manager.answerAssistantQuery(question, NOW).html);
        const o = strip(owner.answerAssistantQuery(question, NOW).html);
        return { question, manager: m, owner: o };
    });
    for (const row of report) {
        assert.ok(!row.owner.includes('سارة حسن'), `المالك شاف اسم مالك تاني في: ${row.question}`);
        assert.ok(!/(?:1|١)[,٬]?(?:2|٢)(?:0|٠)(?:0|٠)\b/.test(row.owner), `المالك شاف رصيد الخزنة في: ${row.question}`);
    }
    // المدير بيشوف أرقام العمارة فعلًا، يعني الفرق حقيقي مش اختبار فاضي.
    assert.match(report[1].manager, /(?:1|١)[,٬]?(?:2|٢)(?:0|٠)(?:0|٠)/);
    assert.notEqual(report[0].manager, report[0].owner);
});

test('عم عبده: المقدمة التعريفية بتظهر مرة واحدة بس لكل جهاز وشخص', () => {
    const prefs = {};
    const instrument = sandbox => {
        sandbox.readUiPrefs = () => prefs;
        sandbox.writeUiPrefs = patch => Object.assign(prefs, patch);
    };
    const { api, context } = createHarness(true, {}, { instrument });
    const first = api.buildAssistantGreetingHtml(NOW);
    assert.match(first, /assistant-hero/, 'أول مرة: الصورة والتعريف');
    assert.match(first, /بواب العمارة ومساعدك المحلي/);
    assert.match(first, /اكتب اللي عايزه/);
    const second = api.buildAssistantGreetingHtml(NOW);
    assert.doesNotMatch(second, /assistant-hero/, 'المرة التانية من غير الصورة');
    assert.doesNotMatch(second, /بواب العمارة ومساعدك المحلي/, 'ومن غير التعريف');
    assert.doesNotMatch(second, /اكتب اللي عايزه/);
    assert.match(second, /تحت أمرك/);
    assert.match(second, /تحصيل الشهر/, 'أرقام الشهر لسه موجودة');
    vm.runInContext('resetAssistantIntro()', context);
    assert.match(api.buildAssistantGreetingHtml(NOW), /assistant-hero/, 'إعادة المقدمة بترجعها');
});

test('عم عبده: سؤال متابعة بعد سؤال المتأخرات بيكمل الموضوع ببيانات فيها متأخرين', () => {
    const { api } = createHarness(true);
    const strip = html => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const first = api.answerAssistantQuery('كام متأخرات الشهر ده؟', NOW);
    assert.equal(first.id, 'arrears');
    const second = api.answerAssistantQuery('ومين أكتر واحد متأخر؟', NOW);
    assert.equal(second.id, 'top_arrears', 'سؤال المتابعة بيتجاوب باسم واحد مش بكارت المتأخرات كله');
    const text = strip(second.html);
    assert.match(text, /سارة حسن/, 'أكتر واحد متأخر هو صاحب أكبر مبلغ');
    assert.match(text, /1,920|١٬٩٢٠/, 'الرقم نفس رقم كارت المتأخرات');
    assert.ok(text.indexOf('سارة حسن') < text.indexOf('أحمد علي'), 'الترتيب من الأكبر');
    const sameNumber = strip(first.html).match(/سارة حسن[^()]*?(1,920|١٬٩٢٠)/);
    assert.ok(sameNumber, 'نفس الرقم موجود في الكارت الأول');
});


test('عم عبده: رد «ملخص الشهر» موسوم بأساس الحساب، والعدّاد «مستحقة» مش «متأخرة»، ومفيش إجمالي كل الشهور جواه', () => {
    const { api } = createHarness(true);
    const answer = api.answerAssistantQuery('ملخص الشهر', NOW);
    assert.equal(answer.id, 'summary');
    assert.match(answer.html, /المصروفات المسجلة \(أساس الشهر المسجّل\)/, 'أساس الحساب مكتوب جوه الصف نفسه');
    assert.match(answer.html, /وحدات مستحقة هذا الشهر/, 'العدّاد بيتكلم عن استحقاق الشهر');
    assert.doesNotMatch(answer.html, /وحدات متأخرة/, '«متأخرة» بتتناقض مع كارت المتأخرات اللي بيقول صفر');
    // أرقام الشهر نفسه: نوفمبر = ١٩٠ تحصيل و١٠٠ مصروفات. إجمالي كل الشهور = ٣٩٠ و١٢٥.
    const digits = String(answer.html).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
    const has = value => new RegExp(`(^|[^0-9])${value}([^0-9]|$)`).test(digits);
    assert.ok(has(190) || has('١٩٠'), 'رقم تحصيل الشهر ظاهر');
    assert.ok(!has(390), 'إجمالي كل الشهور مش داخل في رد الشهر من غير تسمية');
});

test('an owner refusal or an unclear question never leaves the remembered month stuck', () => {
    const { context, api } = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    vm.runInContext(`
        assistantChat = [];
        assistantContext = { period: null, residentId: null };
    `, context);
    const remembered = () => api.contextSnapshot().period?.label || null;
    // سؤال عن شقة تانية: رفض، مش إجابة → ما يثبتش الشهر.
    assert.equal(api.answerAssistantQuery('متأخرات شقة ٧ الشهر اللي فات', NOW).id, 'owner_scope');
    assert.equal(remembered(), null);
    // سؤال مش مفهوم: كذلك.
    const unclear = api.answerAssistantQuery('زقزق زقزق الشهر اللي فات؟', NOW);
    assert.equal(unclear.id, 'unknown');
    assert.equal(remembered(), null);
    // سؤال اتجاوب وفيه شهر: يثبته، والسؤال اللي بعده بيمشي عليه.
    const answered = api.answerAssistantQuery('حسابي عن الشهر اللي فات', NOW);
    assert.notEqual(answered.id, 'owner_scope');
    assert.match(answered.title, /أكتوبر 2026/);
    assert.equal(remembered(), 'أكتوبر 2026');
    // رفض بعد شهر متذكّر مايغيّروش.
    api.answerAssistantQuery('سارة حسن دفعت كام الشهر اللي فات؟', NOW);
    assert.equal(remembered(), 'أكتوبر 2026');
});

test('a month with nothing due is not called paid: zero subscription and a suspended apartment', () => {
    const owner = createHarness(true, { role: 'owner', ownerScoped: true, residentId: 'r1' });
    const load = residents => vm.runInContext(`state.residents = ${JSON.stringify(residents)}; state.income = [];`, owner.context);
    const bill = () => owner.api.answerAssistantQuery('عليّا كام؟', NOW);
    // شهر عادي عليه مستحق: مفيش أي ملاحظة «لا مستحق».
    load(RESIDENTS);
    assert.doesNotMatch(bill().html, /لا مستحق|معلّقة هذا الشهر/);
    // اشتراك صفر: «لا مستحق هذا الشهر»، مش «تم السداد» ولا «حسابك تمام».
    load([{ ...RESIDENTS[0], monthlyAmount: 0 }]);
    let html = bill().html;
    assert.match(html, /لا مستحق هذا الشهر/);
    assert.doesNotMatch(html, /حسابك تمام|تم السداد/);
    // شقة معلّقة خلال الشهر: «الشقة معلّقة هذا الشهر».
    load([{ ...RESIDENTS[0], billingStatus: { status: 'suspended', sinceMonth: '2026-10-01', reviewMonth: '2027-01-01', reason: 'vacant', note: '' } }]);
    html = bill().html;
    assert.match(html, /الشقة معلّقة هذا الشهر/);
    assert.doesNotMatch(html, /حسابك تمام|تم السداد/);
    // نفس الدالة بتدي نفس الكلام لأي شاشة تانية بتستخدمها.
    const note = (resident) => vm.runInContext(`getZeroDueMonthNote(${JSON.stringify(resident)}, 'نوفمبر 2026')`, owner.context);
    assert.equal(note(RESIDENTS[0]), '');
    assert.equal(note({ ...RESIDENTS[0], monthlyAmount: 0 }), 'لا مستحق هذا الشهر');
});
