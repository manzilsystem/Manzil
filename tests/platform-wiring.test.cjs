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

test('شيب «منصة منزل»: مخرج واحد للبوابة، مفيش مبدّل اتجاهين ولا زرار رجوع', () => {
    const partial = read('src/partials/platform.html');
    const pages = read('js/platform/platform-pages.js');
    const data = read('js/platform/platform-data.js');
    assert.match(partial, /id="pfSpaceBtn"[^>]*aria-expanded="false"[^>]*aria-controls="pfSpaceMenu"/);
    assert.match(partial, /id="pfSpaceMenu" hidden/);
    assert.match(partial, /<b id="pfSpaceName">منصة منزل<\/b>/, 'الشيب مكتوب عليه «منصة منزل»');
    assert.ok(!/pfBackBtn/.test(partial), 'مفيش زرار رجوع تاني في هيدر اللوحة');
    assert.ok(!/pf-me/.test(partial), 'بلوك الحساب القديم اتشال');
    assert.ok(!/data-pf-space/.test(pages), 'مفيش قايمة مساحات (اتجاهين)');
    assert.ok(!/عقارات أنت مديرها/.test(pages), 'مفيش مساحات عقارات في القايمة');
    assert.match(pages, /data-pf-portal="1"/);
    assert.match(pages, /<b>بوابة منزل<\/b>/, 'الاختيار الوحيد في القايمة «بوابة منزل»');
    const menu = pages.match(/function renderSpaceMenu\(\)[\s\S]*?\n    \}/)[0];
    assert.equal((menu.match(/pf-sm-item/g) || []).length, 1, 'اختيار واحد بس في القايمة');
    assert.match(pages, /function view\(\) \{ return model; \}/, 'مساحة واحدة: اللوحة بتعرض المنصة كلها');
    assert.match(pages, /if \(target\.hasAttribute\('data-pf-portal'\)\) \{ close\(\); return; \}/, 'الاختيار بيرجع للبوابة');
    assert.ok(!/منصة المنصة/.test(partial + pages), 'مفيش «منصة المنصة» في أي مكان');
    assert.match(data, /spaces\.push\(\{ id: row\.buildingId, name: row\.buildingName, role: 'manager' \}\)/, 'قايمة عقارات المستخدم فضلت للتحقق من صلاحية «فتح»');
});

test('صاحب المنصة بس اللي بيشوف شيب «منصة منزل» — المالك مش بيشوفه', () => {
    const css = read('css/style.css');
    const pages = read('js/platform/platform-pages.js');
    const rule = css.match(/body\.owner-mode header \.container > div:last-child > button:not\(#accessSwitchBtn\)[^{]*\{[^}]*\}/);
    assert.ok(rule, 'في owner-mode أزرار الهيدر بتختفي بقاعدة واحدة');
    assert.ok(!/#platformEntryBtn/.test(rule[0]), 'الشيب مش في قايمة الاستثناءات يعني المالك مش بيشوفه');
    assert.match(pages, /button\.className = 'app-card border p-2\.5 rounded-xl text-xs transition hidden'/, 'زرار المنصة مخفي لحد ما الصلاحية تتأكد');
    assert.match(pages, /if \(ok\) revealEntry\(\)/, 'وبيظهر لما تتأكد إنه صاحب المنصة');
});

test('زرار اللوحة بيظهر بعد ما الجلسة ترجع مش قبلها', () => {
    const pages = read('js/platform/platform-pages.js');
    assert.match(pages, /function hasSession\(\)/, 'لازم يكون فيه فحص لوجود الجلسة');
    assert.match(pages, /tries >= ADMIN_RETRY_TRIES/, 'السؤال بيتكرر لحد ما الجلسة ترجع');
    assert.match(pages, /if \(ok\) revealEntry\(\)/, 'الزرار بيظهر لما الصلاحية تتأكد');
});

test('استعلام حالة السداد بيقرأ أعمدة موجودة في الميجريشن (السبب والملاحظة في جدول تاني)', () => {
    const data = read('js/platform/platform-data.js');
    const sql = read('supabase/migrations/20261202000000_resident_billing_status.sql');
    const match = data.match(/fetchAll\(sb, 'resident_billing_status', '([^']+)'/);
    assert.ok(match, 'لازم يكون فيه استعلام لحالة السداد');
    match[1].split(',').map(column => column.trim()).forEach(column => {
        assert.match(sql, new RegExp(`\\b${column}\\b`), `العمود ${column} مش موجود في جدول حالة السداد`);
    });
    assert.ok(!/resident_billing_status', '[^']*reason/.test(data), 'reason في resident_billing_status_details مش في الجدول');
});

test('عنوان كروت العقارات بيتكيّف مع عدد العقارات', () => {
    const pages = read('js/platform/platform-pages.js');
    assert.match(pages, /function topTitle\(count\)/, 'العنوان لازم يبقى دالة واحدة');
    assert.match(pages, /if \(count <= 1\) return 'أهم العقارات'/, 'عقار واحد = أهم العقارات بدون عدد');
    assert.match(pages, /return `أهم ٣ عقارات <span>من \$\{C\.ar\(count\)\}<\/span>`/, 'أكتر من عقار = العنوان بالعدد');
    assert.ok(!/أهم ٣ عقارات <span>من \$\{C\.ar\(list\.length\)\}/.test(pages), 'مفيش عنوان ثابت بالعدد');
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

