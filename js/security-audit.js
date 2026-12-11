// السجل الأمني — قراءة فقط من public.security_audit.
// السجل ده بيتكتب من تريجرات جوه قاعدة البيانات (مش من المتصفح)، وبيغطي الدفعات
// والمصروفات والسكان وإعدادات العمارة: مين عمل إيه، امتى، من أنهي جهاز.
// (طلب محمد، 9 و11 ديسمبر 2026: «مين غيّر إيه وامتى للمبالغ والتحصيل والمصروفات».)
const SECURITY_AUDIT_LIMIT = 200;
let securityAuditRows = [];
let securityAuditActorNames = {};

function securityAuditFilterValue(id) {
    const el = document.getElementById(id);
    return el && typeof el.value === 'string' ? el.value.trim() : '';
}

function securityAuditTableLabel(table) {
    const labels = {
        income: 'دفعة',
        expenses: 'مصروف',
        residents: 'بيانات المالك',
        buildings: 'إعدادات العمارة',
        building_members: 'عضوية',
        profiles: 'حساب',
        receipts: 'إيصال',
        cash_transfers: 'تحويل خزنة',
        owner_payment_reports: 'بلاغ دفعة',
        platform_admins: 'إدارة المنصة',
        building_mutations: 'حفظة'
    };
    return labels[table] || table || '—';
}

function securityAuditOperationLabel(operation) {
    const labels = { INSERT: 'إضافة', UPDATE: 'تعديل', DELETE: 'حذف', SNAPSHOT_SAVE: 'حفظة' };
    return labels[operation] || operation || '—';
}

function securityAuditMoney(payload) {
    if (!payload || typeof payload !== 'object') return '—';
    const raw = payload.amount !== undefined && payload.amount !== null
        ? payload.amount
        : payload.monthly_amount;
    if (raw === undefined || raw === null || raw === '') return '—';
    const value = Number(raw);
    return Number.isFinite(value) ? fmtMoney(value) : '—';
}

function securityAuditTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' });
}

async function securityAuditResolveActors() {
    const ids = Array.from(new Set(securityAuditRows.map(row => row.actor_id).filter(Boolean)));
    securityAuditActorNames = {};
    if (!ids.length) return;
    try {
        const { data } = await supabaseClient.from('profiles').select('id,full_name').in('id', ids);
        (data || []).forEach(profile => { securityAuditActorNames[profile.id] = profile.full_name || ''; });
    } catch (error) { /* الاسم مش أساسي؛ بنعرض الدور لو ما جاش */ }
}

function securityAuditActorLabel(row) {
    const name = row.actor_id ? securityAuditActorNames[row.actor_id] : '';
    if (name) return name;
    if (row.actor_role === 'service_role') return 'النظام';
    return row.actor_id ? String(row.actor_id).slice(0, 8) : '—';
}

function securityAuditRowsHtml() {
    return securityAuditRows.map(row => `
        <tr>
            <td>${esc(securityAuditTime(row.created_at))}</td>
            <td>${esc(securityAuditActorLabel(row))}</td>
            <td>${esc(securityAuditTableLabel(row.table_name))}</td>
            <td>${esc(securityAuditOperationLabel(row.operation))}</td>
            <td dir="ltr">${esc(securityAuditMoney(row.before_row))}</td>
            <td dir="ltr">${esc(securityAuditMoney(row.after_row))}</td>
            <td class="text-xs opacity-70" dir="ltr">${esc(String(row.user_agent || '').slice(0, 40))}</td>
        </tr>`).join('');
}

function renderSecurityAudit() {
    const preview = document.getElementById('securityAuditPreview');
    if (!preview) return;
    if (!securityAuditRows.length) {
        preview.innerHTML = '<p class="report-preview-empty">مفيش أحداث في الفترة دي.</p>';
        return;
    }
    preview.innerHTML = `
        <div class="report-table-wrap">
            <table class="report-table">
                <thead>
                    <tr>
                        <th>الوقت</th>
                        <th>اللي عملها</th>
                        <th>النوع</th>
                        <th>العملية</th>
                        <th>قبل</th>
                        <th>بعد</th>
                        <th>الجهاز</th>
                    </tr>
                </thead>
                <tbody>${securityAuditRowsHtml()}</tbody>
            </table>
        </div>`;
}

async function loadSecurityAudit() {
    const statusEl = document.getElementById('securityAuditStatus');
    const preview = document.getElementById('securityAuditPreview');
    if (!preview) return;
    const range = securityAuditFilterValue('securityAuditRange') || '30';
    const table = securityAuditFilterValue('securityAuditTable');
    if (statusEl) statusEl.textContent = 'بنقرأ السجل…';
    preview.innerHTML = '<p class="report-preview-empty">جاري التحميل…</p>';
    let query = supabaseClient.from('security_audit')
        .select('id,created_at,actor_id,actor_role,table_name,operation,row_id,before_row,after_row,user_agent')
        .order('created_at', { ascending: false })
        .limit(SECURITY_AUDIT_LIMIT);
    if (range !== 'all') {
        const days = Number(range);
        if (Number.isFinite(days) && days > 0) {
            const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
            query = query.gte('created_at', since.toISOString());
        }
    }
    if (table) query = query.eq('table_name', table);
    const { data, error } = await query;
    if (error) {
        securityAuditRows = [];
        preview.innerHTML = '<p class="report-preview-empty">تعذر قراءة السجل. جرّب تاني.</p>';
        if (statusEl) statusEl.textContent = 'تعذر قراءة السجل.';
        return;
    }
    securityAuditRows = Array.isArray(data) ? data : [];
    await securityAuditResolveActors();
    renderSecurityAudit();
    if (statusEl) {
        statusEl.textContent = securityAuditRows.length
            ? 'بنعرض آخر ' + securityAuditRows.length + ' حدث في الفترة المحددة.'
            : 'مفيش أحداث في الفترة دي.';
    }
}

function exportSecurityAuditCsv() {
    if (!securityAuditRows.length) {
        toast('اعرض السجل الأول بعدين صدّره.', 'error');
        return;
    }
    const rows = [['الوقت', 'الفاعل', 'النوع', 'العملية', 'قبل', 'بعد', 'الجهاز', 'معرّف الطلب']];
    securityAuditRows.forEach(row => {
        rows.push([
            securityAuditTime(row.created_at),
            securityAuditActorLabel(row),
            securityAuditTableLabel(row.table_name),
            securityAuditOperationLabel(row.operation),
            securityAuditMoney(row.before_row),
            securityAuditMoney(row.after_row),
            String(row.user_agent || ''),
            String(row.request_id || '')
        ]);
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv('manzil_security_audit_' + stamp + '.csv', rows);
    toast('تم تصدير السجل.', 'success');
}
