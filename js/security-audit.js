// السجل الأمني — قراءة فقط من public.security_audit.
// السجل ده بيتكتب من تريجرات جوه قاعدة البيانات (مش من المتصفح)، وبيغطي الدفعات
// والمصروفات والسكان وإعدادات العمارة: مين عمل إيه، امتى، من أنهي جهاز.
// (طلب محمد، 9 و11 ديسمبر 2026: «مين غيّر إيه وامتى للمبالغ والتحصيل والمصروفات».)
const SECURITY_AUDIT_LIMIT = 200;
let securityAuditRows = [];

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
        building_members: 'عضوية في العمارة',
        profiles: 'حساب مستخدم',
        receipts: 'إيصال',
        cash_transfers: 'تحويل بين خزنتين',
        owner_payment_reports: 'بلاغ دفعة من مالك',
        platform_admins: 'إدارة المنصة',
        building_mutations: 'حفظ شامل'
    };
    return labels[table] || 'أخرى';
}

function securityAuditCategoryLabel(category) {
    const labels = {
        money: 'فلوس',
        residents: 'بيانات الملاك',
        access: 'صلاحيات',
        settings: 'إعدادات',
        system: 'نظام'
    };
    return labels[category] || 'أخرى';
}

function securityAuditOperationLabel(operation) {
    const labels = { INSERT: 'إضافة', UPDATE: 'تعديل', DELETE: 'حذف', SNAPSHOT_SAVE: 'حفظ شامل' };
    return labels[operation] || 'أخرى';
}

// المبلغ ممكن يكون في عمود مباشر (amount / monthly_amount) أو جوه payload
// الإيصال (receipts بتخزّن المبلغ في payload.amount).
function securityAuditMoney(payload) {
    if (!payload || typeof payload !== 'object') return '—';
    const nested = payload.payload && typeof payload.payload === 'object' ? payload.payload : {};
    const candidates = [
        payload.amount,
        payload.monthly_amount,
        payload.total,
        payload.paid_amount,
        payload.value,
        nested.amount,
        nested.monthly_amount
    ];
    for (const raw of candidates) {
        if (raw === undefined || raw === null || raw === '') continue;
        const value = Number(raw);
        if (Number.isFinite(value)) return fmtMoney(value);
    }
    return '—';
}

function securityAuditTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' });
}

// الاسم بقى محسوب في القاعدة (security_audit_feed): الاسم ← الجوال ← البريد،
// فمفيش «مستخدم» ولا اعتماد على RLS بتاعة profiles.
function securityAuditActorLabel(row) {
    // الاسم الصريح اللي الطبقة اللي كتبت عارفاه (دالة خدمة) بيكسب، بعدها اسم البروفايل.
    const explicit = row && row.actor_name ? String(row.actor_name).trim() : '';
    if (explicit) return explicit;
    const label = row && row.actor_label ? String(row.actor_label).trim() : '';
    if (label) return label;
    if (!row || !row.actor_id) return 'النظام';
    return row.actor_role === 'service_role' ? 'النظام' : 'حساب محذوف';
}

// مصدر الفاعل: من الجلسة / بالنيابة (دالة خدمة) / النظام. عشان «النظام عمل كذا»
// تبان واضحة ومتتلخبطش مع «فلان عمل كذا».
function securityAuditActorSourceLabel(source) {
    const labels = { jwt: 'من الجلسة', service: 'بالنيابة', system: 'النظام' };
    return labels[source] || '';
}

function securityAuditCellText(value) {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
}

// كل تعديل بيتعرض أزواج: العمود، قيمته قبل، وقيمته بعد — مش مبلغ بس.
function securityAuditChangePairs(row) {
    const before = row && row.before_row && typeof row.before_row === 'object' ? row.before_row : {};
    const after = row && row.after_row && typeof row.after_row === 'object' ? row.after_row : {};
    const keys = Array.from(new Set(Object.keys(before).concat(Object.keys(after))))
        .filter(key => ['updated_at', 'created_at', 'state_version'].indexOf(key) === -1)
        .filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
    if (!keys.length) {
        const moneyBefore = securityAuditMoney(before);
        const moneyAfter = securityAuditMoney(after);
        if (moneyBefore !== '—' || moneyAfter !== '—') {
            return [{ column: 'المبلغ', before: moneyBefore, after: moneyAfter }];
        }
        return [];
    }
    return keys.map(key => ({
        column: key,
        before: securityAuditCellText(before[key]),
        after: securityAuditCellText(after[key])
    }));
}

function securityAuditRowsHtml() {
    return securityAuditRows.map(row => {
        const source = securityAuditActorSourceLabel(row.actor_source);
        const actor = esc(securityAuditActorLabel(row)) +
            (source ? '<span class="report-note"> · ' + esc(source) + '</span>' : '');
        const head = `<td>${esc(securityAuditTime(row.created_at))}</td>
            <td>${actor}</td>
            <td>${esc(securityAuditTableLabel(row.table_name))}<span class="report-note"> · ${esc(securityAuditCategoryLabel(row.category))}</span></td>
            <td>${esc(securityAuditOperationLabel(row.operation))}</td>`;
        const pairs = securityAuditChangePairs(row);
        if (!pairs.length) {
            return `<tr>${head}<td>—</td><td dir="ltr">${esc(securityAuditMoney(row.before_row))}</td><td dir="ltr">${esc(securityAuditMoney(row.after_row))}</td></tr>`;
        }
        return pairs.map(pair => `<tr>${head}<td dir="ltr">${esc(pair.column)}</td><td>${esc(pair.before)}</td><td>${esc(pair.after)}</td></tr>`).join('');
    }).join('');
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
                        <th>العمود</th>
                        <th>قبل</th>
                        <th>بعد</th>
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
    const category = securityAuditFilterValue('securityAuditCategory') || 'important';
    if (statusEl) statusEl.textContent = 'بنقرأ السجل…';
    preview.innerHTML = '<p class="report-preview-empty">جاري التحميل…</p>';
    const days = range === 'all' ? 0 : Number(range);
    const { data, error } = await supabaseClient.rpc('security_audit_feed', {
        p_days: Number.isFinite(days) && days > 0 ? days : 0,
        p_table: table || null,
        p_category: category === 'all' ? null : category,
        p_limit: SECURITY_AUDIT_LIMIT
    });
    if (error) {
        securityAuditRows = [];
        preview.innerHTML = '<p class="report-preview-empty">تعذر قراءة السجل. جرّب تاني.</p>';
        if (statusEl) statusEl.textContent = 'تعذر قراءة السجل.';
        return;
    }
    securityAuditRows = Array.isArray(data) ? data : [];
    renderSecurityAudit();
    if (statusEl) {
        statusEl.textContent = securityAuditRows.length
            ? 'بنعرض ' + securityAuditRows.length + ' حدث في الفترة المحددة.'
            : 'مفيش أحداث في الفترة دي.';
    }
}

function exportSecurityAuditCsv() {
    if (!securityAuditRows.length) {
        toast('اعرض السجل الأول بعدين صدّره.', 'error');
        return;
    }
    const rows = [['الوقت', 'الفاعل', 'المصدر', 'النوع', 'العملية', 'العمود', 'قبل', 'بعد', 'الجهاز', 'معرّف الطلب']];
    securityAuditRows.forEach(row => {
        const pairs = securityAuditChangePairs(row);
        const base = [
            securityAuditTime(row.created_at),
            securityAuditActorLabel(row),
            securityAuditActorSourceLabel(row.actor_source),
            securityAuditTableLabel(row.table_name),
            securityAuditOperationLabel(row.operation)
        ];
        const tail = [String(row.user_agent || ''), String(row.request_id || '')];
        if (!pairs.length) {
            rows.push(base.concat(['', securityAuditMoney(row.before_row), securityAuditMoney(row.after_row)]).concat(tail));
            return;
        }
        pairs.forEach(pair => {
            rows.push(base.concat([pair.column, pair.before, pair.after]).concat(tail));
        });
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv('manzil_security_audit_' + stamp + '.csv', rows);
    toast('تم تصدير السجل.', 'success');
}
