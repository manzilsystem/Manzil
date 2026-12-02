// Seed data for the print specs: one building, 22 apartments, three months of income, expenses and
// adjustments, so a report can be generated and printed with no network and no saved state.
// Required by e2e/print-current-report.spec.js and e2e/print-contrast.spec.js.
module.exports = `

    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    document.getElementById('appSplash')?.remove();
    state.buildingName = 'برج الهدي';
    state.managerName = 'محمد عادل';
    state.defaultSubscription = 200;
    state.subscriptionDueDay = 1;
    state.subscriptionGraceDays = 15;
    state.startingBalance = 1200;
    state.floorCount = 3;
    state.apartmentsPerFloor = 8;
    const names = ['سمير الشافعي', 'عبد الرحمن محسن', 'منى حسن', 'خالد يوسف', 'هبة مصطفى', 'عمر فتحي',
        'أحمد سمير', 'سعيد علي', 'نادية فؤاد', 'مصطفى كامل', 'إيمان صبري', 'طارق عبد الله',
        'وليد رشدي', 'سلمى عادل', 'ياسر منصور', 'شريف حمدي', 'رانيا سامي', 'علاء الدين',
        'أيمن فتحي', 'بسمة ماهر', 'جمال شعبان', 'حسام الدين'];
    state.residents = names.map((n, i) => ({
        id: 'r' + i,
        name: n,
        apartmentNumber: String(i + 1),
        monthlyAmount: i < 3 ? 0 : (i % 2 ? 200 : 100),
        phone: i % 4 === 0 ? '+2010' + String(20000000 + i) : '0102' + String(3456789 + i),
        floor: Math.floor(i / 8) + 1,
        createdAt: '2024-01-01T00:00:00.000Z',
        billingStartMonth: '2026-09-01'
    }));
    const months = ['سبتمبر 2026', 'أكتوبر 2026', 'نوفمبر 2026'];
    state.income = [];
    let k = 0;
    state.residents.forEach((r, i) => months.forEach((m, j) => {
        if (i < 3) return;
        if ((i + j) % 4 === 0) return; // some arrears
        state.income.push({
            id: 'i' + (k++), residentId: r.id, month: m, amount: r.monthlyAmount,
            paymentMethod: j % 2 ? 'cash' : 'instapay', purposeCode: 'subscription',
            cashAccountCode: 'main', date: '2026-11-05T10:00:00', notes: ''
        });
    }));
    state.expenses = [
        { id: 'e1', month: 'سبتمبر 2026', title: 'كهرباء السلالم', amount: 640, category: 'مرافق', cashAccountCode: 'main' },
        { id: 'e2', month: 'أكتوبر 2026', title: 'صيانة الأسانسير', amount: 1500, category: 'صيانة', cashAccountCode: 'main' },
        { id: 'e3', month: 'نوفمبر 2026', title: 'دهان المدخل', amount: 3200, category: 'تطوير', cashAccountCode: 'development' },
        { id: 'e4', month: 'نوفمبر 2026', title: 'نظافة', amount: 900, category: 'نظافة', cashAccountCode: 'main' },
        { id: 'e5', month: 'نوفمبر 2026', title: 'منظومة مواتير المياه', amount: 18000, category: 'تطوير', cashAccountCode: 'development' }
    ];
    state.adjustments = [
        { id: 'a1', residentId: 'r4', kind: 'waiver', effectiveMonth: '2026-10-01', amount: 100, reason: 'حالة وفاة' },
        { id: 'a2', residentId: 'r5', kind: 'prior_balance', effectiveMonth: '2026-11-01', amount: 140, reason: 'رصيد سابق' }
    ];
    state.notices = [{ id: 'n1', title: 'قطع المياه', body: 'غداً من 10 إلى 12', createdAt: '2026-11-08T09:00:00' }];
    state.managerNotifications = [
        { id: 'm1', title: 'تحصيل جديد', body: 'سمير الشافعي دفع 200 ج.م', createdAt: '2026-11-09T09:00:00', read: false },
        { id: 'm2', title: 'طلب تفعيل مدير', body: 'مدير جديد ينتظر التفعيل', createdAt: '2026-11-09T10:00:00', read: false }
    ];
    state.cashAccountBalances = { main: 4800, development: 2200, emergency: 500 };
    renderAll();
`;
