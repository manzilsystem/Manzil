/* بيانات داشبورد صاحب المنصة: بيقرأ كل العقارات من Supabase (بصلاحية القراءة اللي
   بيgrantها platform_admins) وبيحسب أرقام كل عقار بنفس دوال الحساب اللي التطبيق بيستخدمها،
   عشان النسبة اللي تظهر هنا هي نفس النسبة اللي في التقارير بالظبط — مفيش تعريف تاني للتحصيل. */
(function (root) {
    'use strict';

    const CACHE_MS = 45000;
    const BUILDING_COLUMNS = 'id,name,city,manager_name,default_subscription,starting_balance,payment_settings,subscription_due_day,subscription_grace_days,payment_allocation_policy,opening_balance_confirmed_at,created_at';
    const RESIDENT_COLUMNS = 'id,user_id,name,apartment_number,floor,phone,monthly_amount,created_at,billing_start_month';
    const INCOME_COLUMNS = 'id,resident_id,amount,month,notes,payment_method,cash_account_code,purpose_code,settlement_adjustment_id,paid_at';

    let model = null;
    let loading = null;

    /** أرقام عربية للعرض بس — نفس قاعدة PlatformCore.ar، والحسابات تفضل لاتينية. */
    function ar(value) {
        if (value === null || value === undefined) return '';
        return String(value).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
    }

    function client() { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; }
    function nowDate() { return typeof appNow === 'function' ? appNow() : new Date(); }
    function currentUserId() {
        return typeof activeSession !== 'undefined' && activeSession && activeSession.user ? activeSession.user.id : null;
    }

    /** صاحب المنصة؟ الجدول نفسه محمي بسياسة قراءة، فغياب الصلاحية = صف مش موجود. */
    async function isPlatformAdmin() {
        const sb = client();
        const userId = currentUserId();
        if (!sb || !userId) return false;
        try {
            const { data, error } = await sb.from('platform_admins').select('user_id').eq('user_id', userId).maybeSingle();
            if (error) return false;
            return Boolean(data);
        } catch (error) {
            return false;
        }
    }

    async function fetchAll(sb, table, columns, buildingId) {
        let query = sb.from(table).select(columns);
        if (buildingId) query = query.eq('building_id', buildingId);
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    }

    async function fetchBuildingRows(sb, buildingId) {
        const [residents, income, adjustments, statuses, rates] = await Promise.all([
            fetchAll(sb, 'residents', RESIDENT_COLUMNS, buildingId),
            fetchAll(sb, 'income', INCOME_COLUMNS, buildingId),
            fetchAll(sb, 'resident_adjustments', 'id,building_id,resident_id,effective_month,kind,amount,reason,created_at', buildingId),
            fetchAll(sb, 'resident_billing_status', 'resident_id,status,since_month,review_month', buildingId),
            fetchAll(sb, 'resident_subscription_rates', 'resident_id,effective_month,monthly_amount', buildingId)
        ]);
        const mapped = typeof attachResidentSubscriptionHistory === 'function'
            ? attachResidentSubscriptionHistory(residents.map(mapResident), rates, [])
            : residents.map(mapResident);
        // One row per suspension period; a period with review_month null is still open (no return date).
        const periodsByResident = new Map();
        statuses.forEach(row => {
            const period = typeof normalizeBillingStatus === 'function'
                ? normalizeBillingStatus({ status: row.status, sinceMonth: row.since_month, reviewMonth: row.review_month })
                : null;
            if (!period) return;
            if (!periodsByResident.has(row.resident_id)) periodsByResident.set(row.resident_id, []);
            periodsByResident.get(row.resident_id).push(period);
        });
        mapped.forEach(resident => {
            const periods = periodsByResident.get(resident.id) || [];
            resident.billingPeriods = periods;
            resident.billingStatus = periods.length && typeof getResidentBillingPeriod === 'function'
                ? getResidentBillingPeriod({ billingPeriods: periods })
                : (periods[periods.length - 1] || null);
        });
        return {
            residents: mapped,
            income: income.map(mapIncome),
            adjustments: adjustments.map(mapResidentAdjustment)
        };
    }

    /* الحساب بيستخدم نفس دوال التطبيق (getMonthCollectionStats / calculateCumulativeDebt)
       اللي بتقرأ من state. بنبدّل صفوف العقار مؤقتًا وبعدين نرجّع اللي كان — كله متزامن،
       فمفيش أي فرصة إن حالة تانية تتأثر. */
    const SWAPPED_KEYS = ['residents', 'income', 'expenses', 'adjustments', 'defaultSubscription', 'subscriptionDueDay', 'subscriptionGraceDays', 'paymentAllocationPolicy', 'buildingName', 'startingBalance'];

    function withBuildingState(building, rows, fn) {
        if (typeof state === 'undefined' || !state) return fn();
        const saved = {};
        SWAPPED_KEYS.forEach(key => { saved[key] = state[key]; });
        state.residents = rows.residents;
        state.income = rows.income;
        state.expenses = [];
        state.adjustments = rows.adjustments;
        state.buildingName = building.name;
        state.defaultSubscription = Number(building.default_subscription) || 0;
        state.startingBalance = Number(building.starting_balance) || 0;
        state.subscriptionDueDay = Math.min(28, Math.max(1, Number(building.subscription_due_day) || 1));
        state.subscriptionGraceDays = Math.min(31, Math.max(0, Number(building.subscription_grace_days) || 0));
        state.paymentAllocationPolicy = building.payment_allocation_policy === 'selected_month_first' ? 'selected_month_first' : 'oldest_first';
        try {
            return fn();
        } finally {
            SWAPPED_KEYS.forEach(key => { state[key] = saved[key]; });
        }
    }

    function monthKeyOf(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    }

    /* تسمية الشهر بصيغة البيانات نفسها («ديسمبر 2026» بأرقام لاتينية) — دي المفتاح اللي
       بيتقارن بيه صفوف income، فممنوع تدخلها تنسيق عرض عربي وإلا التحصيل يطلع صفر. */
    function monthLabelOf(date) {
        return `${typeof monthsNames !== 'undefined' ? monthsNames[date.getMonth()] : date.getMonth() + 1} ${date.getFullYear()}`;
    }

    function lastMonths(now, count) {
        const months = [];
        for (let offset = count - 1; offset >= 0; offset -= 1) {
            const cursor = new Date(now.getFullYear(), now.getMonth() - offset, 1);
            months.push(monthLabelOf(cursor));
        }
        return months;
    }

    function statsForBuilding(building, rows, now) {
        return withBuildingState(building, rows, () => {
            const monthKey = monthKeyOf(now);
            const month = monthLabelOf(now);
            const collection = getMonthCollectionStats(month);
            let suspended = 0;
            let arrearsCount = 0;
            let arrearsTotal = 0;
            let worstDays = 0;
            rows.residents.forEach(resident => {
                if (isResidentSuspendedInMonth(resident, monthKey)) suspended += 1;
                const debt = calculateCumulativeDebt(resident.id, now);
                if (debt.totalDebt > 0.004) {
                    arrearsCount += 1;
                    arrearsTotal += debt.totalDebt;
                    worstDays = Math.max(worstDays, Number(debt.daysOverdue) || 0);
                }
            });
            const trend = lastMonths(now, 6).map(label => {
                const monthStats = getMonthCollectionStats(label);
                return { month: label, rate: monthStats.rate, due: monthStats.dueCents / 100, paid: monthStats.countedCents / 100 };
            });
            const apartments = rows.residents.length;
            return {
                apartments,
                suspended,
                active: apartments - suspended,
                rate: collection.rate,
                due: collection.dueCents / 100,
                paid: collection.countedCents / 100,
                outstanding: collection.outstandingCents / 100,
                arrearsCount,
                arrearsTotal: Math.round(arrearsTotal * 100) / 100,
                worstDays,
                trend
            };
        });
    }

    function followupsForBuilding(building, stats) {
        const items = [];
        const push = (item) => items.push(Object.assign({ buildingId: building.id, buildingName: building.name }, item));
        if (stats.apartments === 0) {
            push({ kind: 'setup', title: 'عقار قيد التجهيز', detail: 'مفيش شقق مسجلة على العقار', value: '—', priority: 'md', weight: 10, action: 'residents', actionLabel: 'فتح الشقق' });
        }
        if (stats.managers === 0) {
            push({ kind: 'manager', title: 'عقار بلا مدير', detail: 'مفيش مدير متسجل على العقار', value: '—', priority: 'hi', weight: 40, action: 'residents', actionLabel: 'فتح العقار' });
        }
        if (stats.arrearsCount > 0) {
            push({
                kind: 'arrears',
                title: 'شقق متأخرة',
                detail: `${ar(stats.arrearsCount)} شقة · أقدم تأخير ${ar(stats.worstDays)} يوم`,
                value: `${ar(stats.arrearsTotal)} ج`,
                priority: stats.worstDays >= 30 ? 'hi' : 'md',
                weight: stats.arrearsTotal,
                action: 'income',
                actionLabel: 'تحصيل'
            });
        }
        if (stats.suspended > 0) {
            push({
                kind: 'suspended',
                title: 'شقق معلّقة',
                detail: `${ar(stats.suspended)} من ${ar(stats.apartments)} شقة موقوفة عن التحصيل`,
                value: '—',
                priority: 'lo',
                weight: stats.suspended,
                action: 'residents',
                actionLabel: 'فتح الشقق'
            });
        }
        if (stats.ownersPending > 0) {
            push({
                kind: 'accounts',
                title: 'ملاك بانتظار التفعيل',
                detail: `${ar(stats.ownersPending)} من ${ar(stats.ownersWithAccount)} مالك لسه ما فعّلش حسابه`,
                value: '—',
                priority: 'md',
                weight: 20,
                action: 'accounts',
                actionLabel: 'الحسابات'
            });
        }
        if (stats.ownersWithout > 0) {
            push({
                kind: 'accounts',
                title: 'ملاك من غير حساب',
                detail: `${ar(stats.ownersWithout)} شقة من غير حساب مالك`,
                value: '—',
                priority: 'lo',
                weight: 5,
                action: 'accounts',
                actionLabel: 'الحسابات'
            });
        }
        return items;
    }

    function buildAccounts(buildingsById, members, profiles, residents, lastSignInByUser = new Map()) {
        const profileById = new Map(profiles.map(profile => [profile.id, profile]));
        const residentsByUser = new Map();
        residents.forEach(resident => {
            if (!resident.user_id) return;
            if (!residentsByUser.has(resident.user_id)) residentsByUser.set(resident.user_id, []);
            residentsByUser.get(resident.user_id).push(resident);
        });
        const managers = [];
        const owners = [];
        members.forEach(member => {
            const profile = profileById.get(member.user_id) || {};
            const building = buildingsById.get(member.building_id);
            if (member.role === 'manager') {
                managers.push({
                    userId: member.user_id,
                    name: String(profile.full_name || '').trim() || 'مدير بدون اسم',
                    phone: profile.phone || '',
                    // جاهزة للعرض بس مش معروضة: الإيميل والحالة من profiles، وآخر دخول من RPC.
                    email: profile.email || '',
                    accountStatus: profile.status || '',
                    lastSignInAt: lastSignInByUser.get(member.user_id) || null,
                    buildingId: member.building_id,
                    buildingName: building ? building.name : '—'
                });
                return;
            }
            const owned = residentsByUser.get(member.user_id) || [];
            owners.push({
                userId: member.user_id,
                name: String(profile.full_name || '').trim() || 'مالك بدون اسم',
                phone: profile.phone || '',
                email: profile.email || '',
                accountStatus: profile.status || '',
                lastSignInAt: lastSignInByUser.get(member.user_id) || null,
                buildingId: member.building_id,
                buildingName: building ? building.name : '—',
                apartments: owned.length,
                pending: profile.must_change_pin === true
            });
        });
        const withoutAccount = residents
            .filter(resident => !resident.user_id)
            .map(resident => ({
                name: resident.name || `شقة ${ar(resident.apartment_number)}`,
                apartment: resident.apartment_number,
                buildingId: resident.building_id,
                buildingName: buildingsById.get(resident.building_id)?.name || '—'
            }));
        return { managers, owners, withoutAccount };
    }

    /* تجهيز العقار: خمسة بنود بتتقري من البيانات نفسها، ومفيش أي كتابة من المنصة —
       اللي ناقص بيقول المدير يكمّله من فين بالظبط في التطبيق.
       القواعد (متفقة مع شاشات التطبيق نفسها):
         • الشقق: فيه شقة واحدة على الأقل.
         • بداية المحاسبة: كل الشقق ليها شهر بداية (شاشة الشقة بتطلبه مرة واحدة لكل شقة).
         • الرصيد الافتتاحي: علامة «تم المرور» (opening_balance_confirmed_at) أو رصيد أكبر من صفر —
           عشان صفر متعمّد ما يفضلش بند ناقص للأبد.
         • طرق الدفع: طريقة غير الكاش مفعّلة وبياناتها مكتملة بنفس شروط حفظ الإعدادات
           (محفظة ← رقم، إنستاباي ← عنوان، تحويل بنكي ← حساب أو IBAN).
         • حسابات الملاك: شقة واحدة على الأقل ليها حساب مالك مربوط. */
    function setupForBuilding(building, rows) {
        const residents = (rows && rows.residents) || [];
        const apartments = residents.length;
        const withStart = residents.filter(resident => String(resident.billingStartMonth || '').trim() !== '').length;
        const withOwner = residents.filter(resident => Boolean(resident.userId)).length;
        const payments = (building && building.payment_settings) || {};
        const filled = (value) => String(value === null || value === undefined ? '' : value).trim() !== '';
        const wallet = payments.wallet || {};
        const instapay = payments.instapay || {};
        const bank = payments.bank_transfer || {};
        const paymentsReady = (wallet.enabled === true && filled(wallet.number))
            || (instapay.enabled === true && filled(instapay.address))
            || (bank.enabled === true && (filled(bank.accountNumber) || filled(bank.iban)));
        return [
            {
                key: 'apartments', label: 'الشقق', ok: apartments > 0,
                hint: 'المدير: شاشة الشقق ← «شقة جديدة»، أو الإعدادات ← عدد الأدوار وشقق لكل دور.'
            },
            {
                key: 'billingStart', label: 'بداية المحاسبة', ok: apartments > 0 && withStart === apartments,
                hint: 'المدير: الشقق ← تعديل بيانات الشقة ← بداية المحاسبة (لكل شقة مرة واحدة).'
            },
            {
                key: 'openingBalance',
                label: 'الرصيد الافتتاحي',
                // «تم» لو المدير مرّ على الإعدادات وحفظ (حتى لو الرصيد صفر)، أو فيه رصيد فعلي.
                ok: Boolean(building && building.opening_balance_confirmed_at) || Number(building && building.starting_balance) > 0,
                hint: 'المدير: الإعدادات ← الرصيد الافتتاحي للخزنة ← حفظ (صفر مقصود بيتسجّل كمان).'
            },
            {
                key: 'payments', label: 'طرق الدفع', ok: paymentsReady,
                hint: 'المدير: الإعدادات ← طرق الدفع، يدخل رقم المحفظة أو عنوان إنستاباي أو حساب البنك.'
            },
            {
                key: 'owners', label: 'حسابات الملاك', ok: withOwner > 0,
                hint: 'المدير: ملف الشقة ← إنشاء / إعادة ضبط رمز المالك.'
            }
        ];
    }

    async function load(options = {}) {
        const sb = client();
        if (!sb) throw new Error('no_supabase_client');
        const now = nowDate();
        const buildingsResult = await sb.from('buildings').select(BUILDING_COLUMNS).order('created_at');
        if (buildingsResult.error) throw buildingsResult.error;
        const buildings = buildingsResult.data || [];
        let profilesQuery = await sb.from('profiles').select('id,full_name,phone,must_change_pin,email,status');
        if (profilesQuery.error) profilesQuery = await sb.from('profiles').select('id,full_name,phone,must_change_pin');
        if (profilesQuery.error) profilesQuery = await sb.from('profiles').select('id,full_name,phone');
        const [membersResult, residentsResult, lastSignInResult] = await Promise.all([
            sb.from('building_members').select('building_id,user_id,role'),
            sb.from('residents').select('id,building_id,user_id,name,apartment_number'),
            // آخر دخول مش في profiles: بيتقري من auth.users عبر دالة محمية لصاحب المنصة.
            // فشلها ما يوقفش اللوحة — بترجع خريطة فاضية.
            sb.rpc('platform_account_last_sign_in')
        ]);
        if (membersResult.error) throw membersResult.error;
        if (residentsResult.error) throw residentsResult.error;
        const profileRows = (profilesQuery.error ? [] : (profilesQuery.data || [])).map(profile => ({
            id: profile.id,
            name: String(profile.full_name || '').trim(),
            phone: profile.phone || '',
            status: profile.status || ''
        }));
        const accounts = buildAccounts(
            new Map(buildings.map(building => [building.id, building])),
            membersResult.data || [],
            profilesQuery.error ? [] : (profilesQuery.data || []),
            residentsResult.data || [],
            new Map((lastSignInResult.error ? [] : (lastSignInResult.data || []))
                .map(row => [row.user_id, row.last_sign_in_at]))
        );
        // مساحات المستخدم: المنصة (لو هو صاحبها) + كل عقار هو عضو فيه كمدير أو مالك.
        const userId = currentUserId();
        const spaces = [];
        if (userId) {
            accounts.managers.filter(row => row.userId === userId).forEach(row => {
                spaces.push({ id: row.buildingId, name: row.buildingName, role: 'manager' });
            });
            accounts.owners.filter(row => row.userId === userId && !spaces.some(space => space.id === row.buildingId)).forEach(row => {
                spaces.push({ id: row.buildingId, name: row.buildingName, role: 'owner' });
            });
        }
        const managersByBuilding = new Map();
        accounts.managers.forEach(manager => {
            managersByBuilding.set(manager.buildingId, (managersByBuilding.get(manager.buildingId) || 0) + 1);
        });
        const enriched = [];
        for (const building of buildings) {
            const rows = await fetchBuildingRows(sb, building.id);
            const stats = statsForBuilding(building, rows, now);
            const ownersOfBuilding = accounts.owners.filter(owner => owner.buildingId === building.id);
            stats.managers = managersByBuilding.get(building.id) || 0;
            stats.ownersWithAccount = ownersOfBuilding.length;
            stats.ownersPending = ownersOfBuilding.filter(owner => owner.pending).length;
            stats.ownersWithout = accounts.withoutAccount.filter(item => item.buildingId === building.id).length;
            // الاسم الحقيقي في علاقة الأعضاء (building_members بدور manager)؛ العمود على العقار احتياطي بس.
            const linkedManager = accounts.managers.find(manager => manager.buildingId === building.id && manager.name !== 'مدير بدون اسم');
            const storedManager = String(building.manager_name || '').trim();
            const entry = Object.assign({
                id: building.id,
                name: building.name,
                city: String(building.city || '').trim(),
                managerName: (linkedManager ? linkedManager.name : storedManager) || 'بدون مدير'
            }, stats);
            entry.followups = followupsForBuilding(building, entry);
            entry.status = root.PlatformCore.deriveStatus(entry);
            entry.setup = setupForBuilding(building, rows);
            entry.setupSummary = root.PlatformCore.setupSummary(entry.setup);
            enriched.push(entry);
        }
        const totals = enriched.reduce((acc, building) => {
            acc.apartments += building.apartments;
            acc.active += building.active;
            acc.suspended += building.suspended;
            acc.due += building.due;
            acc.paid += building.paid;
            acc.arrearsCount += building.arrearsCount;
            acc.arrearsTotal += building.arrearsTotal;
            return acc;
        }, { apartments: 0, active: 0, suspended: 0, due: 0, paid: 0, arrearsCount: 0, arrearsTotal: 0 });
        totals.rate = totals.due > 0 ? Math.round((totals.paid / totals.due) * 100) : null;
        totals.buildings = enriched.length;
        const followups = enriched.flatMap(building => building.followups);
        // اتجاه المنصة: نفس شهور كل عقار، مجموع المستحق والمسدد بيتجمعوا وبعدين النسبة.
        const trend = [];
        for (let index = 0; index < 6; index += 1) {
            const slices = enriched.map(building => building.trend[index]).filter(Boolean);
            const due = slices.reduce((sum, slice) => sum + slice.due, 0);
            const paid = slices.reduce((sum, slice) => sum + slice.paid, 0);
            trend.push({ month: slices[0]?.month || '', rate: due > 0 ? Math.round((paid / due) * 100) : null, due, paid });
        }
        model = {
            loadedAt: Date.now(),
            month: ar(monthLabelOf(now)),
            buildings: enriched,
            accounts,
            // كل الحسابات (اسم/جوال/حالة) — شاشة «عقار جديد» بتدوّر بيها على المدير الأساسي.
            profiles: profileRows,
            spaces,
            followups,
            trend,
            totals
        };
        return model;
    }

    async function get(options = {}) {
        if (!options.force && model && (Date.now() - model.loadedAt) < CACHE_MS) return model;
        if (loading) return loading;
        loading = load(options).finally(() => { loading = null; });
        return loading;
    }

    function current() { return model; }

    /* إنشاء عقار: النداء بيمر على public.create_building_with_manager اللي بتتحقق من
       الصلاحية وبتعمل المبنى + عضوية المدير الأساسي + الشقق في ترانزاكشن واحد.
       الكاش بيتمسح بعد النجاح عشان اللوحة ما تفضلش بتعرض قايمة قديمة. */
    async function createBuilding(input) {
        const sb = client();
        if (!sb) throw new Error('no_supabase_client');
        const data = input || {};
        const { data: result, error } = await sb.rpc('create_building_with_manager', {
            p_name: String(data.name || '').trim(),
            p_city: String(data.city || '').trim(),
            p_manager_user_id: data.managerUserId,
            p_floor_count: Number(data.floors) || 0,
            p_apartments_per_floor: Number(data.perFloor) || 0
        });
        if (error) throw error;
        model = null;
        return result || {};
    }

    root.PlatformData = { isPlatformAdmin, get, current, load, createBuilding, followupsForBuilding, setupForBuilding, ar, monthLabelOf };
})(typeof window !== 'undefined' ? window : globalThis);
