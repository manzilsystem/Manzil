const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('لوحة المنصة مبنية في index.html بالسكربتات الثلاثة', () => {
    const index = read('index.html');
    assert.match(index, /id="platformApp"/);
    ['platform-core', 'platform-data', 'platform-pages'].forEach(name => {
        assert.match(index, new RegExp(`js/platform/${name}\\.js\\?v=[0-9a-f]+`), `${name} لازم يكون في الـshell`);
    });
});

test('ماركب اللوحة مفيهوش سكربت ولا onclick (سياسة الـCSP)', () => {
    const partial = read('src/partials/platform.html');
    assert.ok(!/<script/i.test(partial), 'مفيش <script> جوه الماركب');
    assert.ok(!/\son[a-z]+\s*=/i.test(partial), 'مفيش onclick/onchange… جوه الماركب');
});

test('الصفحات بتستخدم مستمع واحد مش onclick في الكود المولَّد', () => {
    const pages = read('js/platform/platform-pages.js');
    assert.ok(!/\sonclick\s*=/i.test(pages));
    assert.match(pages, /addEventListener\('click'/);
});

test('أرقام العقار بتتحسب بدوال التطبيق نفسها مش بتعريف تاني للتحصيل', () => {
    const data = read('js/platform/platform-data.js');
    assert.match(data, /getMonthCollectionStats\(/);
    assert.match(data, /calculateCumulativeDebt\(/);
    assert.match(data, /rate: collection\.rate/, 'نسبة العقار جاية من الدالة المركزية');
});

test('الميجريشن بتفتح قراءة بس للعقارات اللي صاحب المنصة مش عضو فيها', () => {
    const sql = read('supabase/migrations/20261208090000_platform_admins.sql');
    ['buildings', 'building_members', 'profiles', 'residents', 'resident_billing_status', 'resident_adjustments', 'resident_subscription_rates', 'income', 'expenses'].forEach(table => {
        assert.match(sql, new RegExp(`on public\\.${table}\\s+for select`), `قراءة ${table} لازم تكون مفتوحة`);
        assert.ok(!new RegExp(`on public\\.${table}\\s+for (insert|update|delete)`, 'i').test(sql), `${table}: مفيش كتابة جديدة`);
    });
    assert.match(sql, /insert into public\.platform_admins/);
});

test('كل الاستعلامات في اللوحة محدودة بالعقار أو بتقرأ قايمة العقارات', () => {
    const data = read('js/platform/platform-data.js');
    assert.match(data, /\.eq\('building_id', buildingId\)/);
    assert.match(data, /from\('buildings'\)\.select/);
});

test('هيدر الموبايل: صف واحد + شريط أقسام تحته + بحث بيتفتح من أيقونة بدون ⌘K', () => {
    const partial = read('src/partials/platform.html');
    const css = read('css/platform.css');
    assert.match(partial, /id="pfSearchBtn"[^>]*aria-expanded="false"/);
    assert.ok(!/pf-right/.test(partial), 'البراند والأقسام بقوا أبناء مباشرين للهيدر');
    assert.match(css, /#platformApp \.pf-search-toggle \{ display: none; \}/);
    assert.match(css, /@media \(max-width: 1080px\)[\s\S]*?#platformApp \.pf-search-toggle \{ display: grid; \}/);
    assert.match(css, /#platformApp\.pf-searching \.pf-srch \{ display: flex;/);
    assert.match(css, /@media \(max-width: 760px\)[\s\S]*?#platformApp \.pf-srch kbd \{ display: none; \}/);
    assert.match(css, /@media \(max-width: 760px\)[\s\S]*?#platformApp \.pf-nav \{ order: 3; flex: 1 0 100%/);
});

test('فوتر اللوحة بيقول نفس كلام فوتر التطبيق (الملكية + حقوق النشر + التواصل)', () => {
    const partial = read('src/partials/platform.html');
    const pages = read('js/platform/platform-pages.js');
    assert.match(partial, /حقوق الملكية الفكرية © <span id="pfCopyYear">/);
    assert.match(partial, /شركة سنا للبرمجيات\. جميع الحقوق محفوظة\./);
    assert.match(partial, /href="tel:\+201027767039"/);
    assert.ok(!/pf-ftl/.test(partial), 'مفيش لينكات تنقل في الفوتر');
    assert.match(pages, /copyYear\.textContent = C\.ar\(now\.getFullYear\(\)\)/);
});

test('زرار «بوابة منزل»: ضغطة واحدة تنزّل للبوابة، مفيش قايمة ومفيش مبدّل اتجاهين', () => {
    const partial = read('src/partials/platform.html');
    const pages = read('js/platform/platform-pages.js');
    const data = read('js/platform/platform-data.js');
    assert.match(partial, /id="pfPortalBtn"[^>]*title="بوابة منزل"/);
    assert.match(partial, /<b>بوابة منزل<\/b>/);
    assert.match(partial, /<i>تشغيل العقار يوم بيوم<\/i>/, 'السطر التاني بيقول وظيفة الزرار بالكلام');
    assert.ok(!/pfSpaceMenu/.test(partial), 'مفيش قايمة مساحات في الماركب');
    assert.ok(!/pfSpaceBtn/.test(partial + pages), 'مفيش مبدّل مساحات');
    assert.ok(!/pfBackBtn/.test(partial), 'مفيش زرار رجوع تاني في هيدر اللوحة');
    assert.ok(!/data-pf-space|data-pf-portal/.test(pages), 'مفيش اختيارات قايمة في السكربت');
    assert.match(pages, /if \(target\.id === 'pfPortalBtn'\) \{ close\(\); return; \}/, 'الضغطة بتنزّل للبوابة');
    assert.match(pages, /function view\(\) \{ return model; \}/, 'مساحة واحدة: اللوحة بتعرض المنصة كلها');
    assert.ok(!/منصة المنصة/.test(partial + pages), 'مفيش «منصة المنصة» في أي مكان');
    assert.match(data, /spaces\.push\(\{ id: row\.buildingId, name: row\.buildingName, role: 'manager' \}\)/, 'قايمة عقارات المستخدم فضلت للتحقق من صلاحية «فتح»');
});

test('شريط «منصة منزل» تحت الهيدر: لصاحب المنصة بس، والمالك مش بيشوفه', () => {
    const bar = read('src/partials/space-bar.html');
    const template = read('src/index.template.html');
    const css = read('css/style.css');
    const pages = read('js/platform/platform-pages.js');
    assert.match(template, /@include space-bar\.html/, 'الشريط جزء من الصفحة المولّدة');
    assert.match(bar, /id="appSpaceBar"[^>]*class="app-space-bar hidden"/, 'مخفي لحد ما الصلاحية تتأكد');
    assert.match(bar, /<b>منصة منزل<\/b>/);
    assert.match(bar, /<span>كل العقارات والحسابات<\/span>/, 'وظيفة الزرار مكتوبة تحته');
    assert.match(css, /body\.owner-mode \.app-space-bar \{ display: none !important; \}/, 'المالك مش بيشوف الشريط');
    assert.match(css, /\.app-space-link \{[^}]*min-height: 34px/, 'الشريط رفيع (أقل من ٤٨ بكسل)');
    assert.match(pages, /bar\.classList\.remove\('hidden'\)/, 'بيظهر لما الصلاحية تتأكد');
    assert.match(pages, /document\.getElementById\('appSpaceBtn'\)\?\.addEventListener\('click', \(\) => open\(\)\)/, 'ضغطة واحدة تفتح اللوحة');
    assert.match(pages, /if \(ok\) revealEntry\(\)/, 'وبيظهر لما تتأكد إنه صاحب المنصة');
});

test('زر الصفحة النشط في الترقيم بتعبئة الأكسنت وحبر متباين مش أسود', () => {
    const css = read('css/platform.css');
    // الحبر بقى توكن «النص فوق الأكسنت» عشان النسبة توصل 4.5:1 في الوضعين
    // (كان var(--pf-bg) وده كان بيدي 3.68:1 في الداكن)
    assert.match(css, /#platformApp \.pf-pg button\.on \{[^}]*background: var\(--pf-accent\)[^}]*color: var\(--pf-on-accent\)/, 'النشط بتعبئة أكسنت وحبر متباين');
    assert.ok(!/#platformApp \.pf-pg button\.on \{[^}]*background: var\(--pf-ink\)/.test(css), 'مفيش مربع أسود');
});

test('«فتح» بتفتح العقار اللي في الصف مش العقار النشط', () => {
    const pages = read('js/platform/platform-pages.js');
    const supabase = read('js/supabase.js');
    assert.match(pages, /data-pf-open-building="\$\{esc\(building\.id\)\}"/, 'الصف بيحمل معرّف العقار');
    assert.match(pages, /openInApp\(target\.getAttribute\('data-pf-open-app'\), target\.getAttribute\('data-pf-open-building'\)\)/, 'الزرار بيبعت العقار');
    assert.match(pages, /openInApp\('residents', target\.getAttribute\('data-pf-card'\)\)/, 'كارت العقار بيبعت العقار');
    assert.match(pages, /function canOpenBuilding\(id\)/, 'بس العقارات اللي المستخدم عضو فيها');
    const openBody = pages.slice(pages.indexOf('async function openInApp'), pages.indexOf('function canOpenBuilding'));
    assert.ok(openBody.indexOf('switchActiveBuilding') < openBody.indexOf("switchTab("), 'التبديل بيحصل قبل فتح القسم');
    assert.match(supabase, /async function switchActiveBuilding\(buildingId\)/, 'دالة تبديل العقار موجودة');
    assert.match(supabase, /preferredBuildingIdForReload = buildingId;/, 'بتمشي على نفس مسار الإقلاع');
});

