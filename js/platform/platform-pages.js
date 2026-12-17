/* واجهة داشبورد صاحب المنصة: الهيدر والتنقل والصفحات التلاتة (العقارات، المتابعة، الحسابات).
   كل النصوص من الداتا الحقيقية، ومفيش أي onclick في الماركب — كله data-pf-* ومستمع واحد. */
(function (root) {
    'use strict';

    const C = root.PlatformCore;
    const Data = root.PlatformData;
    const PAGE_SIZE = 10;
    const THEME_KEY = 'manzil:platform:theme';

    const ui = { page: 'properties', mode: 'att', tab: 'all', pageNo: 1, accountsTab: 'managers', query: '', notice: null };
    let isAdmin = false;
    let model = null;
    let busy = false;

    // esc من js/state.js: التعريف الوحيد في التطبيق، والملف ده بيتحمّل بعدها.
    // كان هنا نسخة محلية بنفس السلوك واتشالت عشان يبقى فيه مصدر واحد.

    function app() { return document.getElementById('platformApp'); }
    function content() { return document.getElementById('pfContent'); }
    function initial(name) {
        const clean = String(name || '').replace(/^(د|أ|م|عميد|مهندس)\s*\/\s*/, '').trim();
        return clean ? clean.charAt(0) : 'م';
    }
    /* ---------------- مساحة واحدة: منصة منزل ---------------- */

    /* مفيش تبديل مساحات: اللوحة بتعرض المنصة كلها دايماً. الزرار اللي فوق على الشمال
       («بوابة منزل») ضغطة واحدة تنزّل للبوابة، مش مبدّل بين مساحتين ومفيش قايمة. */
    function view() { return model; }

    // الجرس بيفتح درج إشعارات جوه المنصة. مش بينقّل لصفحة تانية.
    function notificationItems() {
        const scoped = view();
        if (!scoped) return [];
        return scoped.followups.filter(item => item.priority === 'hi' || item.priority === 'med').slice(0, 8);
    }

    function renderNotifications() {
        const box = document.getElementById('pfNotifList');
        if (!box) return;
        const items = notificationItems();
        box.innerHTML = items.length
            ? items.map(item => `<button type="button" class="pf-ntf" data-pf-go="${esc(item.action || 'overview')}">
                    <b>${esc(item.title)}</b>
                    <i>${esc(item.detail || '')}</i>
                    ${item.value ? `<span>${esc(item.value)}</span>` : ''}
                </button>`).join('')
            : '<p class="pf-ntf-empty">مفيش إشعارات جديدة. أي حاجة محتاجة انتباهك هتظهر هنا.</p>';
    }

    function toggleNotifications(open) {
        const drawer = document.getElementById('pfNotifDrawer');
        if (!drawer) return;
        const willOpen = typeof open === 'boolean' ? open : drawer.hidden;
        if (willOpen) renderNotifications();
        drawer.hidden = !willOpen;
        document.getElementById('pfBellBtn')?.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    }


    /* ---------------- الفتح والقفل ---------------- */

    function open(page) {
        const target = page || (location.hash.replace(/^#/, '').startsWith('pf') ? parseHash() : ui.page);
        if (!isAdmin) {
            Data.isPlatformAdmin().then(ok => { isAdmin = ok; if (ok) { revealEntry(); open(target); } else { location.hash = ''; } });
            return;
        }
        ui.page = target.page || 'properties';
        if (target.tab) ui.accountsTab = target.tab;
        app().hidden = false;
        app().setAttribute('aria-hidden', 'false');
        document.body.classList.add('pf-open');
        syncSpaceSwitch();
        applyStoredTheme();
        if (!location.hash.startsWith('#pf')) location.hash = hashForPage();
        refresh(true);
    }

    function close() {
        app().hidden = true;
        app().setAttribute('aria-hidden', 'true');
        setSearching(false);
        document.body.classList.remove('pf-open');
        syncSpaceSwitch();
        if (location.hash.startsWith('#pf')) history.replaceState(null, '', location.pathname + location.search);
    }

    function hashForPage() {
        if (ui.page === 'accounts') return `#pf/accounts/${ui.accountsTab}`;
        return `#pf/${ui.page}`;
    }

    function parseHash() {
        const parts = location.hash.replace(/^#/, '').split('/').filter(Boolean);
        if (parts[0] !== 'pf') return { page: 'properties' };
        if (parts[1] === 'accounts') return { page: 'accounts', tab: parts[2] === 'owners' ? 'owners' : 'managers' };
        if (parts[1] === 'followup') return { page: 'followup' };
        return { page: 'properties' };
    }

    /* ---------------- الثيم ---------------- */

    function applyStoredTheme() {
        let stored = null;
        try { stored = localStorage.getItem(THEME_KEY); } catch (error) { stored = null; }
        const appTheme = document.documentElement.getAttribute('data-theme');
        const theme = stored || (appTheme === 'light' ? 'light' : 'dark');
        syncThemeButton(theme);
    }

    function toggleTheme() {
        const next = (document.documentElement.getAttribute('data-theme') === 'dark') ? 'light' : 'dark';
        try { localStorage.setItem(THEME_KEY, next); } catch (error) { /* التخزين ممنوع: الثيم للجلسة بس */ }
        if (typeof applyLocalTheme === 'function') applyLocalTheme(next);
        if (typeof writeUiPrefs === 'function') writeUiPrefs({ theme: next });
        syncThemeButton(next);
    }

    /* البحث على الموبايل: أيقونة في الكبسولة بتفتح صف البحث وتقفله */
    function setSearching(on) {
        app().classList.toggle('pf-searching', Boolean(on));
        const btn = document.getElementById('pfSearchBtn');
        if (btn) btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on) document.getElementById('pfSearch')?.focus();
    }

    function syncThemeButton(theme) {        const btn = document.getElementById('pfThemeBtn');
        if (!btn) return;
        btn.setAttribute('aria-label', theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي');
        btn.setAttribute('title', btn.getAttribute('aria-label'));
    }

    /* ---------------- التحميل ---------------- */

    async function refresh(force) {
        if (busy) return;
        busy = true;
        const box = content();
        if (!model) box.innerHTML = '<div class="pf-loading">بنجهّز أرقام المنصة…</div>';
        try {
            model = await Data.get({ force: Boolean(force) });
            renderChrome();
            render();
        } catch (error) {
            box.innerHTML = `<div class="pf-loading">تعذّر تحميل بيانات المنصة. <button type="button" class="pf-act" data-pf-reload="1">إعادة المحاولة</button></div>`;
        } finally {
            busy = false;
        }
    }

    function renderChrome() {
        const now = new Date();
        const greeting = document.getElementById('pfGreeting');
        const dateLine = document.getElementById('pfDateLine');
        if (greeting) greeting.textContent = C.greeting(now);
        if (dateLine) dateLine.textContent = C.dateLine(now);
        const scoped = view();
        const badge = document.getElementById('pfBellBadge');
        const openItems = scoped ? scoped.followups.filter(item => item.priority === 'hi').length : 0;
        if (badge) {
            badge.hidden = openItems === 0;
            badge.textContent = C.ar(openItems);
        }
        const updated = document.getElementById('pfUpdatedAt');
        if (updated && model) updated.textContent = `آخر تحديث ${C.clockLine(new Date(model.loadedAt))}`;
        const version = document.getElementById('pfVersion');
        if (version && typeof window.MANZIL_RELEASE === 'string' && window.MANZIL_RELEASE) {
            const readable = typeof window.MANZIL_VERSION === 'string' ? window.MANZIL_VERSION.trim() : '';
            version.textContent = `الإصدار ${readable ? 'v' + readable : window.MANZIL_RELEASE.slice(0, 7)}`;
        }
        const copyYear = document.getElementById('pfCopyYear');
        if (copyYear) copyYear.textContent = C.ar(now.getFullYear());
        document.querySelectorAll('#platformApp .pf-nav a').forEach(link => {
            const key = link.getAttribute('data-pf-nav');
            link.classList.toggle('on', key === ui.page || (key === 'accounts' && ui.page === 'accounts'));
        });
    }

    /* ---------------- عناصر مشتركة ---------------- */

    function statusChip(status) {
        return `<span class="pf-st ${status.key}"><i aria-hidden="true"></i>${esc(status.label)}</span>`;
    }

    function propertyCard(building) {
        return `<a class="pf-pc is-${building.status.key}" href="${hashForPage()}" data-pf-card="${esc(building.id)}">
            <div class="pf-ph"><b class="pf-pname">${esc(building.name)}</b><span class="pf-st ${building.status.key} pf-chip"><i aria-hidden="true"></i>${esc(building.status.label)}</span></div>
            <div class="pf-pl">${esc(building.city || 'من غير منطقة')}</div>
            <div class="pf-pm"><i>المدير</i><b>${esc(building.managerName || 'بدون مدير')}</b></div>
            <div class="pf-pstats">
                <div><i>شقق</i><b>${C.ar(building.apartments)}</b></div>
                <div><i>نشطة</i><b>${C.ar(building.active)}</b></div>
                <div><i>التحصيل</i><b>${C.pct(building.rate)}</b></div>
            </div>
            <div class="pf-pbar"><i style="width:${Math.max(0, Math.min(100, Number(building.rate) || 0))}%"></i></div>
        </a>`;
    }

    function collectionCard() {
        const m = view();
        const totals = m.totals;
        const rates = Array.isArray(m.trend) ? m.trend.map(item => item.rate) : [];
        const trend = C.trendPath(rates);
        const path = trend.line
            ? `<svg class="pf-chart" viewBox="0 0 280 46" preserveAspectRatio="none" aria-hidden="true"><path class="pf-chart-area" d="${trend.area}"/><path class="pf-chart-line" d="${trend.line}"/></svg>`
            : '';
        return `<div class="pf-card2">
            <h4>تحصيل ${esc(m.month)}</h4>
            <div class="pf-big"><b>${C.pct(totals.rate)}</b><span>تحصيل · ${C.arGrouped(totals.paid)} من ${C.arGrouped(totals.due)} ج</span></div>
            ${path}
        </div>`;
    }

    function attentionCard(items, limit) {
        const top = C.sortFollowups(items).slice(0, limit);
        // من غير عمود «القيمة»: بنود المتابعة مالهاش قيمة رقمية واحدة، والعمود كان
        // بيطلع كله شرطات وبيبان ناقص. الأرقام موجودة في نص التفصيل جوه الجدول.
        const rows = top.length
            ? top.map(item => `<div class="pf-it"><span>${esc(item.title)} · ${esc(item.buildingName)}</span></div>`).join('')
            : '<div class="pf-it"><span>مفيش بنود محتاجة انتباه دلوقتي</span></div>';
        return `<div class="pf-card2"><h4>يحتاج انتباهك</h4>${rows}</div>`;
    }

    /* عنوان كروت العقارات: عقار واحد = «العقار»، منصة بعقار واحد = «أهم العقارات» بدون عدد،
       وأكتر من عقار = «أهم ٣ عقارات من N» زي ما هو. */
    function topTitle(count) {
        if (count <= 1) return 'أهم العقارات';
        return `أهم ٣ عقارات <span>من ${C.ar(count)}</span>`;
    }

    function paginationHtml(page) {
        if (page.total === 0) return '';
        const buttons = [];
        for (let index = 1; index <= page.pages; index += 1) {
            buttons.push(`<button type="button" class="${index === page.page ? 'on' : ''}" data-pf-page="${index}" aria-label="صفحة ${index}">${C.ar(index)}</button>`);
        }
        const next = page.page < page.pages ? `<button type="button" data-pf-page="${page.page + 1}" aria-label="الصفحة التالية">›</button>` : '';
        return `<div class="pf-pag"><span>عرض ${C.ar(page.from)}–${C.ar(page.to)} من ${C.ar(page.total)}</span><div class="pf-pg">${buttons.join('')}${next}</div></div>`;
    }

    function tabButton(key, label, count, active, attr) {
        return `<button type="button" class="pf-tab ${active ? 'on' : ''}" ${attr}="${esc(key)}">${esc(label)}<span>${C.ar(count)}</span></button>`;
    }

    /* ---------------- صفحة العقارات ---------------- */

    /* قايمة التجهيز: عقار واحد لكل كارت، و«٣ من ٥ خلصوا» فوق، وكل بند ناقص جنبه
       سطر بيقول المدير يكمّله من فين في التطبيق. قراءة بس — مفيش أي زر كتابة هنا. */
    function setupCard(building) {
        const summary = building.setupSummary || { done: 0, total: 0, ready: false, text: '' };
        const items = Array.isArray(building.setup) ? building.setup : [];
        return `<div class="pf-setup${summary.ready ? ' is-ready' : ''}">
            <div class="pf-setup__head">
                <div><b>${esc(building.name)}</b><i>${esc(building.city || 'من غير منطقة')}</i></div>
                <span class="pf-setup__count">${esc(summary.text)}</span>
            </div>
            <ul class="pf-setup__items">
                ${items.map(item => `<li class="pf-setup__item ${item.ok ? 'is-done' : 'is-missing'}">
                    <i class="pf-setup__mark" aria-hidden="true">${item.ok ? '✓' : '!'}</i>
                    <div><b>${esc(item.label)}</b>${item.ok ? '' : `<span>${esc(item.hint)}</span>`}</div>
                </li>`).join('')}
            </ul>
        </div>`;
    }

    function setupList(items) {
        if (!items.length) return '<p class="pf-empty">كل العقارات جاهزة — مفيش حاجة ناقصة.</p>';
        return `<div class="pf-setup-list">${items.map(setupCard).join('')}</div>`;
    }

    function propertiesPage() {
        const m = view();
        const list = C.filterBuildings(m.buildings, ui.query);
        const top = C.topBuildings(list, ui.mode, 3);
        const attentionList = list.filter(building => building.followups.length > 0);
        const setupPending = list.filter(building => building.setupSummary && !building.setupSummary.ready);
        const filtered = ui.tab === 'setup' ? setupPending : (ui.tab === 'attention' ? attentionList : list);
        const page = C.paginate(filtered, ui.pageNo, PAGE_SIZE);
        const chips = filtered.reduce((acc, building) => {
            acc.apartments += building.apartments;
            acc.active += building.active;
            acc.suspended += building.suspended;
            acc.due += building.due;
            acc.paid += building.paid;
            return acc;
        }, { apartments: 0, active: 0, suspended: 0, due: 0, paid: 0 });
        const rate = chips.due > 0 ? Math.round((chips.paid / chips.due) * 100) : null;
        const rows = page.items.map(building => `<tr>
            <td><b>${esc(building.name)}</b><i class="pf-sub">${esc(building.setupSummary ? building.setupSummary.text : '')}</i></td>
            <td class="pf-mut">${esc(building.city || '—')}</td>
            <td>${C.ar(building.apartments)}</td>
            <td>${C.ar(building.active)}</td>
            <td>${C.ar(building.suspended)}</td>
            <td><b>${C.pct(building.rate)}</b></td>
            <td>${statusChip(building.status)}</td>
            <td>${canOpenBuilding(building.id) ? `<button type="button" class="pf-act" data-pf-open-app="residents" data-pf-open-building="${esc(building.id)}">فتح</button>` : '<span class="pf-mut">—</span>'}</td>
        </tr>`).join('');
        const notice = ui.notice && ui.notice.text
            ? `<div class="pf-notice" role="status">${esc(ui.notice.text)}</div>`
            : '';
        return `
        ${notice}
        <div class="pf-chrow">
            <h2>${topTitle(list.length)}</h2>
            <div class="pf-seg" role="group" aria-label="ترتيب العقارات">
                <button type="button" class="pf-sg ${ui.mode === 'att' ? 'on' : ''}" data-pf-mode="att">يحتاج انتباه</button>
                <button type="button" class="pf-sg ${ui.mode === 'col' ? 'on' : ''}" data-pf-mode="col">أقل تحصيل</button>
                <button type="button" class="pf-sg ${ui.mode === 'sus' ? 'on' : ''}" data-pf-mode="sus">أكتر شقق معلّقة</button>
            </div>
        </div>
        <div class="pf-cards">${top.map(propertyCard).join('')}</div>
        <div class="pf-cols">
            <div class="pf-panel">
                <div class="pf-phead"><h3>العقارات <span>${C.ar(list.length)}</span></h3>
                    <button type="button" class="pf-new" data-pf-new-building><i class="fa-solid fa-plus" aria-hidden="true"></i> عقار جديد</button>
                </div>
                <div class="pf-toolsrow">
                    <div class="pf-tabbar">
                        ${tabButton('all', 'كل العقارات', list.length, ui.tab === 'all', 'data-pf-tab')}
                        ${tabButton('attention', 'تحتاج متابعة', attentionList.length, ui.tab === 'attention', 'data-pf-tab')}
                        ${tabButton('setup', 'التجهيز', setupPending.length, ui.tab === 'setup', 'data-pf-tab')}
                    </div>
                    <div class="pf-chips">
                        <div class="pf-kp"><i>شقق</i><b>${C.ar(chips.apartments)}</b></div>
                        <div class="pf-kp"><i>نشطة</i><b>${C.ar(chips.active)}</b></div>
                        <div class="pf-kp"><i>معلّقة</i><b>${C.ar(chips.suspended)}</b></div>
                        <div class="pf-kp"><i>التحصيل</i><b>${C.pct(rate)}</b></div>
                    </div>
                </div>
                ${ui.tab === 'setup' ? setupList(page.items) : `<div class="pf-tablewrap"><table class="pf-t">
                    <thead><tr><th>العقار</th><th>المنطقة</th><th>شقق</th><th>نشطة</th><th>معلّقة</th><th>التحصيل</th><th>الحالة</th><th></th></tr></thead>
                    <tbody>${rows || '<tr><td colspan="8" class="pf-empty">مفيش عقارات مطابقة</td></tr>'}</tbody>
                </table></div>`}
                ${paginationHtml(page)}
            </div>
            <div class="pf-side">${collectionCard()}${attentionCard(m.followups, 4)}</div>
        </div>`;
    }

    /* ---------------- صفحة المتابعة ---------------- */

    const FOLLOWUP_TABS = [
        { key: 'all', label: 'كل البنود', match: () => true },
        { key: 'arrears', label: 'متأخرات', match: item => item.kind === 'arrears' },
        { key: 'accounts', label: 'حسابات', match: item => item.kind === 'accounts' },
        { key: 'properties', label: 'عقارات', match: item => item.kind === 'manager' || item.kind === 'setup' || item.kind === 'suspended' }
    ];

    function followupPage() {
        const m = view();
        const searched = m.followups.filter(item => C.matchesQuery(ui.query, [item.title, item.buildingName, item.detail]));
        const active = FOLLOWUP_TABS.find(tab => tab.key === ui.tab) || FOLLOWUP_TABS[0];
        const list = C.sortFollowups(searched.filter(active.match));
        const page = C.paginate(list, ui.pageNo, PAGE_SIZE);
        const counts = { hi: 0, md: 0, lo: 0 };
        searched.forEach(item => { counts[item.priority] = (counts[item.priority] || 0) + 1; });
        const labels = { hi: 'عالية', md: 'متوسطة', lo: 'منخفضة' };
        const rows = page.items.map(item => `<tr>
            <td><b>${esc(item.title)}</b></td>
            <td class="pf-mut">${esc(item.buildingName)}</td>
            <td>${esc(item.detail)}</td>
            <td><b>${esc(item.value)}</b></td>
            <td><span class="pf-pri ${item.priority}"><i aria-hidden="true"></i>${labels[item.priority]}</span></td>
            <td><button type="button" class="pf-act" data-pf-jump="${esc(item.action)}">${esc(item.actionLabel)}</button></td>
        </tr>`).join('');
        return `
        <div class="pf-cols">
            <div class="pf-panel">
                <div class="pf-phead"><h3>المتابعة <span>${C.ar(searched.length)} بنود</span></h3></div>
                <div class="pf-toolsrow">
                    <div class="pf-tabbar">
                        ${FOLLOWUP_TABS.map(tab => tabButton(tab.key, tab.label, searched.filter(tab.match).length, ui.tab === tab.key, 'data-pf-tab')).join('')}
                    </div>
                    <div class="pf-chips">
                        <div class="pf-kp"><i>عالية</i><b>${C.ar(counts.hi)}</b></div>
                        <div class="pf-kp"><i>متوسطة</i><b>${C.ar(counts.md)}</b></div>
                        <div class="pf-kp"><i>منخفضة</i><b>${C.ar(counts.lo)}</b></div>
                    </div>
                </div>
                <div class="pf-tablewrap"><table class="pf-t">
                    <thead><tr><th>البند</th><th>العقار</th><th>التفاصيل</th><th>القيمة</th><th>الأولوية</th><th></th></tr></thead>
                    <tbody>${rows || '<tr><td colspan="6" class="pf-empty">مفيش بنود في القسم ده</td></tr>'}</tbody>
                </table></div>
                ${paginationHtml(page)}
            </div>
            <div class="pf-side">${collectionCard()}${attentionCard(m.followups, 5)}</div>
        </div>`;
    }

    /* ---------------- صفحة الحسابات ---------------- */

    function accountsPage() {
        const m = view();
        const managers = m.accounts.managers.filter(row => C.matchesQuery(ui.query, [row.name, row.phone, row.buildingName]));
        const owners = m.accounts.owners.filter(row => C.matchesQuery(ui.query, [row.name, row.phone, row.buildingName]));
        const without = m.accounts.withoutAccount.filter(row => C.matchesQuery(ui.query, [row.name, row.buildingName, row.apartment]));
        const total = managers.length + owners.length + without.length;
        const isOwners = ui.accountsTab === 'owners';
        const rows = isOwners
            ? owners.map(owner => accountRow(owner, owner.pending ? { key: 'wait', label: 'بانتظار التفعيل' } : { key: 'on', label: 'نشط' }, owner.apartments))
                .concat(without.map(item => accountRow({ name: item.name, phone: '', buildingName: item.buildingName }, { key: 'idle', label: 'من غير حساب' }, 1)))
            : managers.map(manager => accountRow(manager, { key: 'on', label: 'نشط' }, null));
        const page = C.paginate(rows, ui.pageNo, PAGE_SIZE);
        const chips = isOwners
            ? `<div class="pf-kp"><i>إجمالي</i><b>${C.ar(owners.length + without.length)}</b></div>
               <div class="pf-kp"><i>نشط</i><b>${C.ar(owners.filter(owner => !owner.pending).length)}</b></div>
               <div class="pf-kp"><i>بانتظار التفعيل</i><b>${C.ar(owners.filter(owner => owner.pending).length)}</b></div>
               <div class="pf-kp"><i>من غير حساب</i><b>${C.ar(without.length)}</b></div>`
            : `<div class="pf-kp"><i>إجمالي</i><b>${C.ar(managers.length)}</b></div>
               <div class="pf-kp"><i>عقارات</i><b>${C.ar(new Set(managers.map(manager => manager.buildingId)).size)}</b></div>`;
        return `
        <div class="pf-cols">
            <div class="pf-panel">
                <div class="pf-phead"><h3>الحسابات <span>${C.ar(total)}</span></h3></div>
                <div class="pf-toolsrow">
                    <div class="pf-tabbar">
                        ${tabButton('managers', 'مديرين العقارات', managers.length, !isOwners, 'data-pf-accounts')}
                        ${tabButton('owners', 'ملاك الشقق', owners.length + without.length, isOwners, 'data-pf-accounts')}
                    </div>
                    <div class="pf-chips">${chips}</div>
                </div>
                <div class="pf-tablewrap"><table class="pf-t pf-t-acc">
                    <thead><tr><th>الحساب</th><th>العقار</th><th>الجوال</th><th>الحالة</th></tr></thead>
                    <tbody>${page.items.join('') || '<tr><td colspan="4" class="pf-empty">مفيش حسابات مطابقة</td></tr>'}</tbody>
                </table></div>
                ${paginationHtml(page)}
            </div>
            <div class="pf-side">${collectionCard()}${attentionCard(m.followups, 4)}</div>
        </div>`;
    }

    function accountRow(row, status, apartments) {
        const buildingText = apartments === null || apartments === undefined
            ? esc(row.buildingName)
            : `${esc(row.buildingName)} · ${apartments === 1 ? 'شقة واحدة' : `${C.ar(apartments)} شقق`}`;
        return `<tr>
            <td><div class="pf-who"><span class="pf-av" aria-hidden="true">${esc(initial(row.name))}</span><div><b>${esc(row.name)}</b><i>${esc(row.phone || 'من غير رقم')}</i></div></div></td>
            <td>${buildingText}</td>
            <td class="pf-mut">${esc(row.phone || '—')}</td>
            <td>${statusChip(status)}</td>
        </tr>`;
    }

    /* ---------------- عقار جديد ---------------- */

    function newBuildingEl(id) { return document.getElementById(id); }

    function setNewBuildingNote(message, tone) {
        const box = newBuildingEl('pfNewBuildingNote');
        if (!box) return;
        box.textContent = message || '';
        box.hidden = !message;
        box.dataset.tone = tone || 'error';
    }

    /* المدير الأساسي بيتعرف من رقم الجوال على حسابات المنصة — الحساب لازم يكون موجود
       ونشط، والإنشاء نفسه بياخد معرّف الحساب مش رقم مكتوب. */
    function managerMatchForPhone() {
        const input = newBuildingEl('pfNewBuildingPhone');
        const profiles = view() && Array.isArray(view().profiles) ? view().profiles : [];
        return C.findAccountByPhone(profiles, input ? input.value : '');
    }

    function renderNewBuildingManager() {
        const line = newBuildingEl('pfNewBuildingManager');
        const count = newBuildingEl('pfNewBuildingCount');
        if (line) {
            const match = managerMatchForPhone();
            const name = match.profile ? (match.profile.name || 'حساب بدون اسم') : '';
            const text = {
                found: `المدير الأساسي: ${name}`,
                inactive: `الحساب «${name}» مش نشط — لازم يتفعّل الأول.`,
                none: 'مفيش حساب بالرقم ده. الحساب لازم يتسجل ويتفعّل الأول.',
                invalid: 'اكتب رقم جوال المدير.'
            };
            line.textContent = text[match.status] || text.invalid;
            line.dataset.state = match.status;
        }
        if (count) {
            const total = C.apartmentsFromLayout(
                newBuildingEl('pfNewBuildingFloors') ? newBuildingEl('pfNewBuildingFloors').value : 0,
                newBuildingEl('pfNewBuildingPerFloor') ? newBuildingEl('pfNewBuildingPerFloor').value : 0
            );
            count.textContent = total > 0
                ? `هيتولد ${C.ar(total)} شقة مرة واحدة من التوزيع.`
                : 'من غير شقق دلوقتي — تتضاف بعدين من شاشة التجهيز.';
        }
    }

    function openNewBuilding() {
        const modal = newBuildingEl('pfNewBuilding');
        if (!modal) return;
        const form = newBuildingEl('pfNewBuildingForm');
        if (form) form.reset();
        setNewBuildingNote('');
        renderNewBuildingManager();
        // نفس عُرف مودالات التطبيق: .hidden لما يكون مقفول، و.beta .is-open لما يتفتح.
        // أي كود (أو فحص) بيدوّر على «مودال مفتوح» بيستثني اللي عليه .hidden.
        modal.classList.remove('hidden');
        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');
        newBuildingEl('pfNewBuildingName')?.focus();
    }

    function closeNewBuilding() {
        const modal = newBuildingEl('pfNewBuilding');
        if (!modal) return;
        modal.classList.remove('is-open');
        modal.classList.add('hidden');
        modal.setAttribute('aria-hidden', 'true');
    }

    function isNewBuildingOpen() {
        const modal = newBuildingEl('pfNewBuilding');
        return Boolean(modal && modal.classList.contains('is-open'));
    }

    async function submitNewBuilding(event) {
        if (event) event.preventDefault();
        if (busy) return;
        const input = {
            name: newBuildingEl('pfNewBuildingName') ? newBuildingEl('pfNewBuildingName').value : '',
            city: newBuildingEl('pfNewBuildingCity') ? newBuildingEl('pfNewBuildingCity').value : '',
            floors: Number(newBuildingEl('pfNewBuildingFloors') ? newBuildingEl('pfNewBuildingFloors').value : 0),
            perFloor: Number(newBuildingEl('pfNewBuildingPerFloor') ? newBuildingEl('pfNewBuildingPerFloor').value : 0)
        };
        const problem = C.validateNewBuilding(input);
        if (problem) {
            setNewBuildingNote(problem.message, 'error');
            const field = problem.field === 'name' ? 'pfNewBuildingName' : (problem.field === 'city' ? 'pfNewBuildingCity' : 'pfNewBuildingFloors');
            newBuildingEl(field)?.focus();
            return;
        }
        const match = managerMatchForPhone();
        if (match.status !== 'found') {
            const message = match.status === 'none'
                ? 'مفيش حساب بالرقم ده. الحساب لازم يتسجل ويتفعّل الأول.'
                : (match.status === 'inactive' ? 'الحساب ده مش نشط — لازم يتفعّل الأول.' : 'اكتب رقم جوال المدير.');
            setNewBuildingNote(message, 'error');
            newBuildingEl('pfNewBuildingPhone')?.focus();
            return;
        }
        busy = true;
        const button = newBuildingEl('pfNewBuildingSubmit');
        if (button) button.disabled = true;
        setNewBuildingNote('جاري إنشاء العقار…', 'busy');
        try {
            const result = await Data.createBuilding({
                name: input.name,
                city: input.city,
                managerUserId: match.profile.id,
                floors: input.floors,
                perFloor: input.perFloor
            });
            const created = Number(result.apartments_created) || 0;
            const name = String(result.name || input.name).trim();
            const managerName = match.profile.name || 'المدير';
            closeNewBuilding();
            ui.notice = {
                tone: 'ok',
                text: created > 0
                    ? `اتعمل عقار «${name}» بـ${C.ar(created)} شقة على اسم ${managerName}.`
                    : `اتعمل عقار «${name}» من غير شقق.`
            };
            await refresh(true);
        } catch (error) {
            setNewBuildingNote(C.newBuildingErrorMessage(error && error.message), 'error');
        } finally {
            busy = false;
            if (button) button.disabled = false;
        }
    }

    /* ---------------- الرسم والأحداث ---------------- */

    function render() {
        if (!model) return;
        const box = content();
        if (ui.page === 'followup') box.innerHTML = followupPage();
        else if (ui.page === 'accounts') box.innerHTML = accountsPage();
        else box.innerHTML = propertiesPage();
    }

    function activeBuilding() {
        return typeof activeBuildingId === 'string' ? activeBuildingId : '';
    }

    /* فتح عقار في بوابة منزل: لو العقار مش النشط في التطبيق، بنبدّله الأول
       (switchActiveBuilding) وبعدها نفتح القسم — عشان «فتح» تفتح العقار اللي في الصف. */
    async function openInApp(section, buildingId) {
        close();
        const target = buildingId && canOpenBuilding(buildingId) ? buildingId : null;
        if (target && target !== activeBuilding() && typeof switchActiveBuilding === 'function') {
            await switchActiveBuilding(target);
        }
        if (typeof switchTab === 'function') switchTab(section);
    }

    /* العقارات اللي المستخدم عضو فيها (مدير أو مالك) هي بس اللي ليها بوابة يفتحها. */
    function canOpenBuilding(id) {
        const mine = model && Array.isArray(model.spaces) ? model.spaces : [];
        return mine.some(space => space.id === id);
    }

    function setPage(page) {
        ui.page = page;
        ui.pageNo = 1;
        location.hash = hashForPage();
        renderChrome();
        render();
    }

    function bind() {
        const shell = app();
        if (!shell) return;
        shell.addEventListener('click', event => {
            const target = event.target.closest('[data-pf-mode],[data-pf-tab],[data-pf-accounts],[data-pf-page],[data-pf-jump],[data-pf-open-app],[data-pf-go],[data-pf-reload],[data-pf-card],[data-pf-notif],[data-pf-new-building],[data-pf-new-building-close],#pfNotifClose');
            if (!target || !shell.contains(target)) return;
            if (target.hasAttribute('data-pf-new-building')) { openNewBuilding(); return; }
            if (target.hasAttribute('data-pf-new-building-close')) { closeNewBuilding(); return; }
            if (target.hasAttribute('data-pf-mode')) { ui.mode = target.getAttribute('data-pf-mode'); render(); return; }
            if (target.hasAttribute('data-pf-tab')) { ui.tab = target.getAttribute('data-pf-tab'); ui.pageNo = 1; render(); return; }
            if (target.hasAttribute('data-pf-accounts')) { ui.accountsTab = target.getAttribute('data-pf-accounts'); ui.pageNo = 1; location.hash = hashForPage(); renderChrome(); render(); return; }
            if (target.hasAttribute('data-pf-page')) { ui.pageNo = Number(target.getAttribute('data-pf-page')) || 1; render(); return; }
            if (target.hasAttribute('data-pf-reload')) { refresh(true); return; }
            if (target.hasAttribute('data-pf-notif')) { toggleNotifications(); return; }
            if (target.id === 'pfNotifClose') { toggleNotifications(false); return; }
            if (target.hasAttribute('data-pf-go')) { toggleNotifications(false); setPage(target.getAttribute('data-pf-go')); return; }
            if (target.hasAttribute('data-pf-card')) { event.preventDefault(); openInApp('residents', target.getAttribute('data-pf-card')); return; }
            if (target.hasAttribute('data-pf-open-app')) { openInApp(target.getAttribute('data-pf-open-app'), target.getAttribute('data-pf-open-building')); return; }
            if (target.hasAttribute('data-pf-jump')) {
                const jump = target.getAttribute('data-pf-jump');
                if (jump === 'accounts') { ui.page = 'accounts'; ui.accountsTab = 'owners'; ui.pageNo = 1; location.hash = hashForPage(); renderChrome(); render(); }
                else openInApp(jump);
            }
        });
        document.getElementById('pfThemeBtn')?.addEventListener('click', toggleTheme);
        document.getElementById('pfSearchBtn')?.addEventListener('click', () => setSearching(!app().classList.contains('pf-searching')));
        document.getElementById('pfSearch')?.addEventListener('input', event => {
            ui.query = event.target.value || '';
            ui.pageNo = 1;
            render();
        });
        document.getElementById('pfNewBuildingForm')?.addEventListener('submit', submitNewBuilding);
        // الضغط على الخلفية (الطبقة اللي بره اللوحة) بيقفل المودال زي أي مودال تاني.
        document.getElementById('pfNewBuilding')?.addEventListener('click', event => {
            if (event.target === event.currentTarget) closeNewBuilding();
        });
        ['pfNewBuildingPhone', 'pfNewBuildingFloors', 'pfNewBuildingPerFloor'].forEach(id => {
            document.getElementById(id)?.addEventListener('input', renderNewBuildingManager);
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !shell.hidden) {
                if (isNewBuildingOpen()) { closeNewBuilding(); return; }
                const drawer = document.getElementById('pfNotifDrawer');
                if (drawer && !drawer.hidden) { toggleNotifications(false); return; }
                if (app().classList.contains('pf-searching')) { setSearching(false); return; }
                close();
                return;
            }
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !shell.hidden) {
                event.preventDefault();
                document.getElementById('pfSearch')?.focus();
            }
        });
        window.addEventListener('hashchange', () => {
            if (!location.hash.startsWith('#pf')) { if (!shell.hidden) close(); return; }
            const target = parseHash();
            if (target.page !== ui.page || (target.tab && target.tab !== ui.accountsTab)) {
                ui.page = target.page;
                if (target.tab) ui.accountsTab = target.tab;
                ui.pageNo = 1;
                renderChrome();
                render();
            }
        });
    }

    function revealEntry() {
        const sw = document.getElementById('appSpaceSwitch');
        if (sw) sw.classList.remove('hidden');
        syncSpaceSwitch();
    }

    /* السويتش بيورّي إنت واقف في أنهي لوحة، والضغطة على الناحية التانية بتنقلك ليها.
       نسختين من نفس المكوّن: واحدة في هيدر التطبيق وواحدة في شريط المنصة — الاتنين بيتزامنوا هنا. */
    function syncSpaceSwitch() {
        const onPlatform = !app().hidden;
        document.querySelectorAll('.app-space-switch [data-space]').forEach(option => {
            const active = option.dataset.space === (onPlatform ? 'platform' : 'app');
            option.classList.toggle('is-active', active);
            option.setAttribute('aria-pressed', String(active));
        });
    }

    /* سويتش «منصة منزل» في الهيدر: المدخل الوحيد للوحة، وبيظهر لصاحب المنصة بس.
       الماركب بتاعه في src/partials/space-bar.html، وهنا بنوصل الضغطات والتنقّل بس —
       مفيش أي صلاحيات جديدة هنا. */
    function bindEntry() {
        document.querySelectorAll('.app-space-switch [data-space]').forEach(option => {
            option.addEventListener('click', () => {
                if (option.dataset.space === 'platform') { if (app().hidden) open(); }
                else if (!app().hidden) close();
                syncSpaceSwitch();
            });
        });
    }

    /* الجلسة بترجع من سوبابيز بعد أول رسم، والسؤال عن الصلاحية قبلها بيرجع false دايمًا.
       فبنسأل تاني لحد ما الجلسة تبقى موجودة (ساعتها الرد نهائي) أو الوقت يخلص. */
    const ADMIN_RETRY_MS = 400;
    const ADMIN_RETRY_TRIES = 40;

    function hasSession() {
        return typeof activeSession !== 'undefined' && Boolean(activeSession && activeSession.user);
    }

    function applyAdmin(ok) {
        isAdmin = ok;
        if (ok) revealEntry();
        if (location.hash.startsWith('#pf')) { if (ok) open(parseHash()); else if (!model) close(); }
    }

    function boot() {
        bind();
        bindEntry();
        applyStoredTheme();
        let tries = 0;
        (function ask() {
            Data.isPlatformAdmin().then(ok => {
                if (ok || hasSession() || tries >= ADMIN_RETRY_TRIES) { applyAdmin(ok); return; }
                tries += 1;
                setTimeout(ask, ADMIN_RETRY_MS);
            });
        })();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    // خطّاف للاختبارات وهارنس المعاينة: بيحط موديل جاهز ويرسم على طول من غير سوبابيز.
    function setModelForPreview(next) { model = next; isAdmin = true; renderChrome(); render(); }
    root.PlatformUI = { open, close, refresh, isPlatformAdmin: () => isAdmin, setModelForPreview };
})(typeof window !== 'undefined' ? window : globalThis);
