// تسجيل مدير جديد: الحساب بيتعمل مجمّد (مش بيشوف أي بيانات) لحد ما مدير موجود يفعّله.
// التفعيل بيضم المدير الجديد لمبنى المدير اللي وافق على الطلب.
// لا طلبات شبكة قبل تسجيل الدخول (تجنبًا لأخطاء 401 في الكونسول)؛ كل الفحوصات تتم بعد الدخول وتفشل بصمت.
let managerSignupBusy = false;

const PENDING_ACTIVATION_MESSAGE = 'حسابك بانتظار التفعيل. مدير المبنى هو اللي هيفعّله، وهتقدر تدخل أول ما يوافق.';
function isPendingActivationMessage(message) { return message === PENDING_ACTIVATION_MESSAGE; }

function managerSignupMessage(text, tone = 'error') {
    const box = document.getElementById('managerSignupMessage');
    if (!box) return;
    box.textContent = text;
    box.classList.toggle('hidden', !text);
    box.classList.toggle('text-rose-400', tone === 'error');
    box.classList.toggle('text-emerald-400', tone !== 'error');
}

function openManagerSignup() {
    const modal = document.getElementById('managerSignupModal');
    if (!modal) return;
    managerSignupMessage('');
    document.getElementById('managerSignupForm')?.classList.remove('hidden');
    setModalVisibility(modal, true);
    setTimeout(() => document.getElementById('signupFullName')?.focus(), 100);
}

function closeManagerSignup() {
    const modal = document.getElementById('managerSignupModal');
    if (!modal) return;
    setModalVisibility(modal, false);
}

function validateManagerSignupInput(input) {
    if (input.fullName.length < 2) return ['signupFullName', 'اكتب اسمك.'];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return ['signupEmail', 'اكتب بريد إلكتروني صحيح.'];
    if (!input.phone) {
        const why = typeof phoneProblemText === 'function' ? phoneProblemText(input.rawPhone) : '';
        return ['signupPhone', 'رقم الجوال غير صحيح' + (why ? ': ' + why : '') + '. اكتب رقمًا مصريًا (01012345678) أو دوليًا يبدأ بـ +'];
    }
    if (input.password.length < 12) return ['signupPassword', 'كلمة المرور 12 حرف على الأقل.'];
    if (input.password !== input.passwordConfirm) return ['signupPasswordConfirm', 'كلمتا المرور مش متطابقتين.'];
    return null;
}

function readManagerSignupInput() {
    const val = id => String(/** @type {any} */ (document.getElementById(id))?.value || '').trim();
    const rawPhone = val('signupPhone');
    return {
        fullName: val('signupFullName'),
        email: val('signupEmail').toLowerCase(),
        rawPhone,
        phone: typeof analyzePhone === 'function' ? (analyzePhone(rawPhone).e164 || '') : '',
        password: String(/** @type {any} */ (document.getElementById('signupPassword'))?.value || ''),
        passwordConfirm: String(/** @type {any} */ (document.getElementById('signupPasswordConfirm'))?.value || '')
    };
}

async function submitManagerSignup(event) {
    event.preventDefault();
    if (managerSignupBusy) return;
    const input = readManagerSignupInput();
    const problem = validateManagerSignupInput(input);
    if (problem) {
        managerSignupMessage(problem[1]);
        document.getElementById(problem[0])?.focus();
        return;
    }
    managerSignupBusy = true;
    const button = /** @type {any} */ (document.getElementById('managerSignupSubmit'));
    if (button) button.disabled = true;
    managerSignupMessage('');
    try {
        // قاعدة البيانات بتعمل الحساب الجديد مجمّد تلقائيًا (trigger على auth.users).
        const { data, error } = await supabaseClient.auth.signUp({
            email: input.email, password: input.password,
            options: { data: { full_name: input.fullName, phone: input.phone } }
        });
        if (error) {
            managerSignupMessage(/registered|already/i.test(String(error.message || ''))
                ? 'الإيميل ده مسجل قبل كده. جرّب تسجّل دخول.'
                : 'تعذر إنشاء الحساب. راجع البيانات وحاول تاني.');
            return;
        }
        // إيميل مسجل من قبل: Supabase يرجع مستخدمًا بلا هويات ولا جلسة.
        if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
            managerSignupMessage('الإيميل ده مسجل قبل كده. جرّب تسجّل دخول.');
            return;
        }
        if (data?.session) await supabaseClient.auth.signOut({ scope: 'local' });
        document.getElementById('managerSignupForm')?.classList.add('hidden');
        managerSignupMessage(data?.session
            ? 'اتسجّل حسابك. حسابك بانتظار التفعيل من مدير موجود، وهتقدر تدخل أول ما يتفعّل.'
            : 'تأكد من إيميلك ثم انتظر تفعيل الحساب.', 'ok');
    } catch (error) {
        managerSignupMessage('تعذر الاتصال. تحقق من الإنترنت وحاول تاني.');
    } finally {
        managerSignupBusy = false;
        if (button) button.disabled = false;
    }
}

// يُستدعى عندما يدخل مستخدم بلا أي مبنى. يرجع رسالة واضحة أو '' ليبقى الخطأ الأصلي.
// الحساب المجمّد يقدر يقرأ ملفه الشخصي فقط، وده كفاية لعرض حالة الطلب.
async function resolveMemberlessSignupMessage(session) {
    try {
        const userId = session?.user?.id;
        if (!userId) return '';
        const { data, error } = await supabaseClient.from('profiles')
            .select('status').eq('id', userId).maybeSingle();
        if (error || !data) return '';
        if (data.status === 'frozen') return PENDING_ACTIVATION_MESSAGE;
        if (data.status === 'rejected') return 'طلب التسجيل اترفض. تواصل مع الإدارة لو محتاج توضيح.';
    } catch (error) { /* يبقى الخطأ الأصلي */ }
    return '';
}

// ---- شاشة طلبات التفعيل (لأي مدير نشط) ----
// إنشاء مبنى جديد من الموافقة لصاحب المنصة بس (نفس شرط الدالة في قاعدة البيانات).
let signupCanCreateBuilding = false;

async function refreshSignupAdminEntry() {
    const button = document.getElementById('signupAdminBtn');
    if (!button) return;
    let isManager = false;
    try { isManager = typeof currentUserRole !== 'undefined' && currentUserRole === 'manager'; } catch (error) { isManager = false; }
    button.classList.toggle('hidden', !isManager);
    signupCanCreateBuilding = false;
    if (isManager && typeof PlatformData !== 'undefined' && PlatformData.isPlatformAdmin) {
        try { signupCanCreateBuilding = await PlatformData.isPlatformAdmin(); } catch (error) { signupCanCreateBuilding = false; }
    }
}

function renderSignupRequests(rows) {
    const list = document.getElementById('signupRequestsList');
    if (!list) return;
    if (!rows.length) { list.innerHTML = '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا توجد طلبات حاليًا</p></div>'; return; }
    list.innerHTML = rows.map(row => `
        <div class="app-input border rounded-2xl p-3 space-y-2" data-request-id="${esc(row.id)}">
            <div class="min-w-0">
                <p class="text-sm font-bold truncate">${esc(row.full_name || '—')}</p>
                <p class="text-xs text-slate-400 truncate"><span dir="ltr">${esc(row.phone || '—')}</span></p>
            </div>
            <div class="grid ${signupCanCreateBuilding ? 'grid-cols-3' : 'grid-cols-2'} gap-2">
                <button type="button" data-on="click" data-action="decideSignupRequest" data-args='${esc(JSON.stringify([String(row.id), 'activate']))}' class="min-h-11 rounded-xl bg-emerald-600 text-white text-xs font-bold">ضم على مبناي</button>
                ${signupCanCreateBuilding ? `<button type="button" data-on="click" data-action="decideSignupRequest" data-args='${esc(JSON.stringify([String(row.id), 'new_building', String(row.full_name || '')]))}' class="min-h-11 rounded-xl border border-indigo-400/50 text-indigo-300 text-xs font-bold">مبنى جديد له</button>` : ''}
                <button type="button" data-on="click" data-action="decideSignupRequest" data-args='${esc(JSON.stringify([String(row.id), 'reject']))}' class="min-h-11 rounded-xl border border-rose-500/40 text-rose-400 text-xs font-bold">رفض</button>
            </div>
        </div>`).join('');
}

async function openSignupRequests() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    openModal('signupRequestsModal');
    // أي فشل في تحميل أحد القسمين ما يسيبش الشاشة عالقة على «جاري التحميل...».
    await Promise.allSettled([loadBuildingManagers(), loadSignupRequests()]);
}

// ---- مديرو العمارة: مدير أساسي (محمي) ومدير مساعد (ممكن يتشال) ----
const MANAGER_REMOVE_ERRORS = {
    cannot_remove_primary: 'المدير الأساسي مينفعش يتشال.',
    cannot_remove_last_manager: 'مينفعش تشيل آخر مدير في العمارة.',
    target_not_a_manager: 'الشخص ده مش مدير. الملاك بيتديروا من الحساب والصلاحيات.',
    not_a_member: 'المدير ده مش موجود في العمارة. حدّث القائمة.',
    not_a_manager: 'مش مسموح لك تشيل مدير من العمارة دي.'
};
let buildingManagersBusy = false;

// One rule for a manager's contact: their own profile first. The primary manager
// falls back to the building contact owners already see. Name never shows a dash
// and an empty phone is left out.
function managerDisplay(row) {
    const building = typeof state !== 'undefined' ? state : {};
    const own = field => String(field || '').trim();
    // The building record can still hold the system default name; never show it as a person.
    const realName = field => (typeof storableManagerName === 'function' ? storableManagerName(field) : own(field));
    const name = realName(row.full_name) || (row.is_primary ? realName(building.managerName) : '') || 'مدير العمارة';
    const phone = own(row.phone) || (row.is_primary ? own(building.managerPhone) : '');
    return { name, phone };
}

function renderBuildingManagers(rows) {
    const list = document.getElementById('buildingManagersList');
    if (!list) return;
    if (!rows.length) { list.innerHTML = '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا يوجد مديرون لعرضهم</p></div>'; return; }
    list.innerHTML = rows.map(row => {
        const label = row.is_primary ? 'مدير أساسي' : 'مدير مساعد';
        const { name, phone } = managerDisplay(row);
        const who = row.is_self ? `${esc(name)} (أنت)` : esc(name);
        const remove = row.is_primary ? '' : `<button type="button" data-on="click" data-action="removeBuildingManager" data-args='${esc(JSON.stringify([String(row.user_id)]))}' aria-label="إزالة ${esc(name)} من العمارة" class="shrink-0 min-h-11 px-3 rounded-xl border border-rose-500/40 text-rose-400 text-xs font-bold">${row.is_self ? 'اخرج من العمارة' : 'إزالة'}</button>`;
        const phoneHtml = phone ? `<span dir="ltr">${esc(phone)}</span> · ` : '';
        return `<div class="app-input border rounded-2xl p-3 flex items-center justify-between gap-2" data-manager-id="${esc(row.user_id)}">
            <div class="min-w-0">
                <p class="text-sm font-bold break-words">${who}</p>
                <p class="text-xs text-slate-400">${phoneHtml}${label}</p>
            </div>${remove}
        </div>`;
    }).join('');
}

async function loadBuildingManagers() {
    const list = document.getElementById('buildingManagersList');
    if (!list) return;
    list.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">جاري التحميل...</p>';
    const failure = '<p class="text-xs text-rose-400 text-center py-2">تعذر تحميل المديرين.</p>';
    if (!activeBuildingId) { list.innerHTML = failure; return; }
    try {
        const { data, error } = await supabaseClient.rpc('list_building_managers', { p_building_id: activeBuildingId });
        if (error) { list.innerHTML = failure; return; }
        buildingManagersCache = Array.isArray(data) ? data : [];
        renderBuildingManagers(buildingManagersCache);
    } catch (error) {
        list.innerHTML = failure;
    }
}
let buildingManagersCache = [];

async function removeBuildingManager(userId) {
    if (typeof requireOnlineForWrite === 'function' && !requireOnlineForWrite()) return;
    if (buildingManagersBusy) return;
    const row = buildingManagersCache.find(item => String(item.user_id) === String(userId));
    if (!row || row.is_primary) return;
    const name = managerDisplay(row).name;
    const message = row.is_self
        ? 'هتخرج من العمارة دي وهتفقد الوصول ليها. حسابك وبياناتك مش هيتمسحوا. متابعة؟'
        : `${name} هيفقد الوصول للعمارة دي. حسابه وبياناته مش هيتمسحوا. متابعة؟`;
    if (!confirm(message)) return;
    buildingManagersBusy = true;
    try {
        const { data, error } = await supabaseClient.rpc('remove_building_member', { p_building_id: activeBuildingId, p_target_user: userId });
        if (error || data?.ok !== true) {
            toast(MANAGER_REMOVE_ERRORS[data?.error] || 'تعذر تنفيذ الإزالة. حدّث القائمة وحاول تاني.', 'error');
        } else if (row.is_self) {
            toast('خرجت من العمارة');
            location.reload();
            return;
        } else {
            toast(`تم إزالة ${name} من العمارة`);
        }
    } finally {
        buildingManagersBusy = false;
        await loadBuildingManagers();
    }
}

async function loadSignupRequests() {
    const list = document.getElementById('signupRequestsList');
    if (list) list.innerHTML = '<p class="text-xs text-slate-500 text-center py-4">جاري التحميل...</p>';
    const failure = '<p class="text-xs text-rose-400 text-center py-4">تعذر تحميل الطلبات.</p>';
    try {
        const { data, error } = await supabaseClient.rpc('pending_manager_activations');
        if (error) { if (list) list.innerHTML = failure; return; }
        renderSignupRequests(Array.isArray(data) ? data : []);
    } catch (error) {
        if (list) list.innerHTML = failure;
    }
}

const SIGNUP_DECISION_ERRORS = {
    no_pending_request: 'الطلب ده اتحسم قبل كده. حدّث القائمة.',
    platform_admin_only: 'إنشاء مبنى جديد من الموافقة لصاحب المنصة بس.',
    not_a_manager: 'مش مسموح لك توافق على طلبات التسجيل.',
    invalid_mode: 'اختيار غير معروف. حدّث الصفحة وحاول تاني.',
    invalid_building_name: 'اسم المبنى غير صالح.'
};

async function decideSignupRequest(requestId, action, fullName = '') {
    if (managerSignupBusy) return;
    if (typeof requireOnlineForWrite === 'function' && !requireOnlineForWrite()) return;
    const activate = action === 'activate';
    const newBuilding = action === 'new_building';
    let chosenName = '';
    if (!activate && !newBuilding) {
        if (!confirm('هيتم رفض الطلب. متابعة؟')) return;
    } else if (newBuilding) {
        const suggested = `مبنى ${String(fullName || '').trim()}`.trim();
        const name = prompt('اسم المبنى الجديد اللي هيتعمل للمدير ده:', suggested);
        if (name === null) return;
        const trimmed = String(name || '').trim();
        if (trimmed.length < 2) { toast('اكتب اسم مبنى (حرفين على الأقل).', 'error'); return; }
        if (!confirm(`هيتعمل مبنى جديد «${trimmed}» للمدير ده، ومش هينضم لمبناك. متابعة؟`)) return;
        chosenName = trimmed;
    } else if (!confirm('هيتفعّل الحساب وهينضم مدير معاك على نفس مبناك. متابعة؟')) {
        return;
    }
    managerSignupBusy = true;
    try {
        const payload = { target_user: requestId, approve: activate || newBuilding };
        if (newBuilding) {
            payload.mode = 'new_building';
            payload.building_name = chosenName;
        }
        const { data, error } = await supabaseClient.rpc('respond_manager_activation', payload);
        if (error || data?.ok !== true) {
            toast(SIGNUP_DECISION_ERRORS[data?.error] || 'تعذر تنفيذ القرار. حدّث القائمة وحاول تاني.', 'error');
        } else if (data.mode === 'new_building') {
            toast('اتعمل مبنى جديد للمدير ده واتفعّل حسابه');
        } else if (activate) {
            toast('تم التفعيل وضم المدير لمبناك');
        } else {
            toast('تم رفض الطلب');
        }
    } finally {
        managerSignupBusy = false;
        await loadSignupRequests();
    }
}
