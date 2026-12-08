/* واجهة داشبورد صاحب المنصة: الهيدر والتنقل والصفحات التلاتة (العقارات، المتابعة، الحسابات).
   كل النصوص من الداتا الحقيقية، ومفيش أي onclick في الماركب — كله data-pf-* ومستمع واحد. */
(function (root) {
    'use strict';

    const C = root.PlatformCore;
    const Data = root.PlatformData;
    const PAGE_SIZE = 10;
    const THEME_KEY = 'manzil:platform:theme';
    const SPACE_KEY = 'manzil:platform:space';

    const ui = { page: 'properties', mode: 'att', tab: 'all', pageNo: 1, accountsTab: 'managers', query: '', space: 'platform' };
    let isAdmin = false;
    let model = null;
    let busy = false;

    function esc(value) {
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function app() { return document.getElementById('platformApp'); }
    function content() { return document.getElementById('pfContent'); }
    function initial(name) {
        const clean = String(name || '').replace(/^(د|أ|م|عميد|مهندس)\s*\/\s*/, '').trim();
        return clean ? clean.charAt(0) : 'م';
    }

    /* ---------------- المساحات (منصة منزل ↔ عقار أنت مديره) ---------------- */

    /* مساحة العرض: المنصة كلها، أو عقار واحد. كل الصفحات بتقرأ من view() مش من الموديل
       الكامل، فالتبديل بيغيّر الأرقام والجداول كلها مرة واحدة بدون تحميل تاني. */
    function view() {
        if (!model) return null;
        if (ui.space === 'platform') return model;
        const building = model.buildings.find(item => item.id === ui.space);
        if (!building) return model;
        return {
            loadedAt: model.loadedAt,
            month: model.month,
            buildings: [building],
            trend: building.trend || [],
            followups: building.followups || [],
            totals: {
                buildings: 1,
                apartments: building.apartments,
                active: building.active,
                suspended: building.suspended,
                due: building.due,
                paid: building.paid,
                rate: building.rate,
                arrearsCount: building.arrearsCount,
                arrearsTotal: building.arrearsTotal
            },
            accounts: {
                managers: model.accounts.managers.filter(row => row.buildingId === building.id),
                owners: model.accounts.owners.filter(row => row.buildingId === building.id),
                withoutAccount: model.accounts.withoutAccount.filter(row => row.buildingId === building.id)
            }
        };
    }

    /* المساحات المتاحة: المنصة + كل عقار المستخدم عضو فيه (مدير أو مالك) — من الداتا نفسها. */
    function spaces() {
        const list = [{ id: 'platform', name: 'منصة منزل', sub: 'كل العقارات والحسابات' }];
        const mine = model && Array.isArray(model.spaces) ? model.spaces : [];
        mine.forEach(space => {
            const building = model.buildings.find(item => item.id === space.id);
            const city = building ? String(building.city || '').trim() : '';
            list.push({
                id: space.id,
                name: space.name,
                sub: [city, space.role === 'manager' ? 'مدير العقار' : 'مالك'].filter(Boolean).join(' · ')
            });
        });
        return list;
    }

    /* مساحة عقار واحد؟ بعض العناوين بتتكلم بصيغة الجمع، وبتتغيّر هنا. */
    function singleSpace() { return ui.space !== 'platform'; }

    function currentSpace() {
        const list = spaces();
        return list.find(space => space.id === ui.space) || list[0];
    }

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

    function closeSpaceMenu() {
        const menu = document.getElementById('pfSpaceMenu');
        if (menu) menu.hidden = true;
        const btn = document.getElementById('pfSpaceBtn');
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }

    function renderSpaceMenu() {
        const menu = document.getElementById('pfSpaceMenu');
        if (!menu) return;
        const list = spaces();
        const item = space => `<button type="button" class="pf-sm-item ${space.id === ui.space ? 'on' : ''}" data-pf-space="${esc(space.id)}">
                <span class="pf-sq" aria-hidden="true">${esc(initial(space.name))}</span>
                <span><b>${esc(space.name)}</b><i>${esc(space.sub)}</i></span>
                ${space.id === ui.space ? '<span class="pf-sm-ck" aria-hidden="true">✓</span>' : ''}
            </button>`;
        const mine = list.slice(1);
        const who = typeof currentProfileName !== 'undefined' && currentProfileName ? currentProfileName : 'صاحب المنصة';
        menu.innerHTML = '<h6 class="pf-sm-h">المساحة الحالية</h6>' + item(list[0])
            + (mine.length ? '<h6 class="pf-sm-h">عقارات أنت مديرها</h6>' + mine.map(item).join('') : '')
            + `<div class="pf-space-f"><span>${esc(who)}</span><span>${C.ar(list.length)} ${list.length === 1 ? 'مساحة' : 'مساحات'}</span></div>`;
    }

    function toggleSpaceMenu() {
        const menu = document.getElementById('pfSpaceMenu');
        if (!menu) return;
        const willOpen = menu.hidden;
        if (willOpen) renderSpaceMenu();
        menu.hidden = !willOpen;
        document.getElementById('pfSpaceBtn')?.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    }

    function setSpace(id) {
        ui.space = spaces().some(space => space.id === id) ? id : 'platform';
        ui.pageNo = 1;
        try { localStorage.setItem(SPACE_KEY, ui.space); } catch (error) { /* التخزين ممنوع: المساحة للجلسة بس */ }
        closeSpaceMenu();
        renderChrome();
        render();
    }

    function restoreSpace() {
        try {
            const saved = localStorage.getItem(SPACE_KEY);
            if (saved) ui.space = saved;
        } catch (error) { /* التخزين ممنوع */ }
        if (ui.space !== 'platform' && model && !spaces().some(space => space.id === ui.space)) ui.space = 'platform';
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
        applyStoredTheme();
        if (!location.hash.startsWith('#pf')) location.hash = hashForPage();
        refresh(true);
    }

    function close() {
        app().hidden = true;
        app().setAttribute('aria-hidden', 'true');
        setSearching(false);
        closeSpaceMenu();
        document.body.classList.remove('pf-open');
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
        app().classList.toggle('pf-dark', theme === 'dark');
        syncThemeButton(theme);
    }

    function toggleTheme() {
        const next = app().classList.contains('pf-dark') ? 'light' : 'dark';
        app().classList.toggle('pf-dark', next === 'dark');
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
            restoreSpace();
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
        const space = currentSpace();
        const sq = document.getElementById('pfSpaceSq');
        if (sq) sq.textContent = initial(space.name);
        const spaceName = document.getElementById('pfSpaceName');
        if (spaceName) spaceName.textContent = space.name;
        const spaceSub = document.getElementById('pfSpaceSub');
        if (spaceSub) spaceSub.textContent = space.id === 'platform' ? 'صاحب المنصة' : 'مدير العقار';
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
            ? `<svg class="pf-chart" viewBox="0 0 280 46" preserveAspectRatio="none" aria-hidden="true"><path d="${trend.area}" fill="rgba(76,107,79,.14)"/><path d="${trend.line}" fill="none" stroke="#4C6B4F" stroke-width="2"/></svg>`
            : '';
        return `<div class="pf-card2">
            <h4>تحصيل ${esc(m.month)}</h4>
            <div class="pf-big"><b>${C.pct(totals.rate)}</b><span>تحصيل · ${C.arGrouped(totals.paid)} من ${C.arGrouped(totals.due)} ج</span></div>
            ${path}
        </div>`;
    }

    function attentionCard(items, limit) {
        const top = C.sortFollowups(items).slice(0, limit);
        const rows = top.length
            ? top.map(item => `<div class="pf-it"><span>${esc(item.title)} · ${esc(item.buildingName)}</span><b>${esc(item.value)}</b></div>`).join('')
            : '<div class="pf-it"><span>مفيش بنود محتاجة انتباه دلوقتي</span><b>—</b></div>';
        return `<div class="pf-card2"><h4>يحتاج انتباهك</h4>${rows}</div>`;
    }

    /* عنوان كروت العقارات: عقار واحد = «العقار»، منصة بعقار واحد = «أهم العقارات» بدون عدد،
       وأكتر من عقار = «أهم ٣ عقارات من N» زي ما هو. */
    function topTitle(count) {
        if (singleSpace()) return 'العقار';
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

    function propertiesPage() {
        const m = view();
        const list = C.filterBuildings(m.buildings, ui.query);
        const top = C.topBuildings(list, ui.mode, 3);
        const attentionList = list.filter(building => building.followups.length > 0);
        const filtered = ui.tab === 'attention' ? attentionList : list;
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
            <td><b>${esc(building.name)}</b></td>
            <td class="pf-mut">${esc(building.city || '—')}</td>
            <td>${C.ar(building.apartments)}</td>
            <td>${C.ar(building.active)}</td>
            <td>${C.ar(building.suspended)}</td>
            <td><b>${C.pct(building.rate)}</b></td>
            <td>${statusChip(building.status)}</td>
            <td>${canOpenBuilding(building.id) ? `<button type="button" class="pf-act" data-pf-open-app="residents" data-pf-open-building="${esc(building.id)}">فتح</button>` : '<span class="pf-mut">—</span>'}</td>
        </tr>`).join('');
        return `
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
                <div class="pf-phead"><h3>${singleSpace() ? 'العقار' : `العقارات <span>${C.ar(list.length)}</span>`}</h3></div>
                <div class="pf-toolsrow">
                    <div class="pf-tabbar">
                        ${tabButton('all', singleSpace() ? 'الكل' : 'كل العقارات', list.length, ui.tab === 'all', 'data-pf-tab')}
                        ${tabButton('attention', 'تحتاج متابعة', attentionList.length, ui.tab === 'attention', 'data-pf-tab')}
                    </div>
                    <div class="pf-chips">
                        <div class="pf-kp"><i>شقق</i><b>${C.ar(chips.apartments)}</b></div>
                        <div class="pf-kp"><i>نشطة</i><b>${C.ar(chips.active)}</b></div>
                        <div class="pf-kp"><i>معلّقة</i><b>${C.ar(chips.suspended)}</b></div>
                        <div class="pf-kp"><i>التحصيل</i><b>${C.pct(rate)}</b></div>
                    </div>
                </div>
                <div class="pf-tablewrap"><table class="pf-t">
                    <thead><tr><th>العقار</th><th>المنطقة</th><th>شقق</th><th>نشطة</th><th>معلّقة</th><th>التحصيل</th><th>الحالة</th><th></th></tr></thead>
                    <tbody>${rows || '<tr><td colspan="8" class="pf-empty">مفيش عقارات مطابقة</td></tr>'}</tbody>
                </table></div>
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
               <div class="pf-kp"><i>${singleSpace() ? 'العقار' : 'عقارات'}</i><b>${C.ar(new Set(managers.map(manager => manager.buildingId)).size)}</b></div>`;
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
            if (!event.target.closest('.pf-space')) closeSpaceMenu();
            const target = event.target.closest('[data-pf-mode],[data-pf-tab],[data-pf-accounts],[data-pf-page],[data-pf-jump],[data-pf-open-app],[data-pf-go],[data-pf-reload],[data-pf-card],[data-pf-notif],#pfNotifClose,#pfSpaceBtn,[data-pf-space]');
            if (!target || !shell.contains(target)) return;
            if (target.id === 'pfSpaceBtn') { toggleSpaceMenu(); return; }
            if (target.hasAttribute('data-pf-space')) { setSpace(target.getAttribute('data-pf-space')); return; }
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
        document.getElementById('pfBackBtn')?.addEventListener('click', close);
        document.getElementById('pfSearchBtn')?.addEventListener('click', () => setSearching(!app().classList.contains('pf-searching')));
        document.getElementById('pfSearch')?.addEventListener('input', event => {
            ui.query = event.target.value || '';
            ui.pageNo = 1;
            render();
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !shell.hidden) {
                const drawer = document.getElementById('pfNotifDrawer');
                if (drawer && !drawer.hidden) { toggleNotifications(false); return; }
                const menu = document.getElementById('pfSpaceMenu');
                if (menu && !menu.hidden) { closeSpaceMenu(); return; }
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
        const button = document.getElementById('platformEntryBtn');
        if (button) button.classList.remove('hidden');
    }

    function injectEntryButton() {
        if (document.getElementById('platformEntryBtn')) return;
        const header = document.querySelector('header .container');
        if (!header) return;
        const button = document.createElement('button');
        button.id = 'platformEntryBtn';
        button.type = 'button';
        button.className = 'app-card border p-2.5 rounded-xl text-xs transition hidden';
        button.title = 'لوحة المنصة';
        button.setAttribute('aria-label', 'لوحة المنصة');
        button.innerHTML = '<i class="fa-solid fa-building-columns text-sm" aria-hidden="true"></i>';
        button.addEventListener('click', () => open());
        const settings = header.querySelector('#appSettingsBtn');
        if (settings && settings.parentElement) settings.parentElement.insertBefore(button, settings);
        else header.appendChild(button);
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
        injectEntryButton();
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
