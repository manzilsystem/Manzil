const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const html = fs.readFileSync('index.html', 'utf8');
const css = fs.readFileSync('css/style.css', 'utf8');
const login = fs.readFileSync('css/login.css', 'utf8');
/** The sign-in dialog markup only, so page-level elements never leak in. */
const authMarkup = html.slice(html.indexOf('id="pinLockModal"'), html.indexOf('id="managerSignupModal"'));

/** Same block reader, over the sign-in stylesheet. */
function loginBlock(marker) {
    const start = login.indexOf(marker);
    assert.ok(start > -1, `missing CSS block: ${marker}`);
    const open = login.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < login.length; i += 1) {
        if (login[i] === '{') depth += 1;
        else if (login[i] === '}') {
            depth -= 1;
            if (!depth) return login.slice(start, i + 1);
        }
    }
    throw new Error(`unbalanced CSS block: ${marker}`);
}
const supabase = fs.readFileSync('js/supabase.js', 'utf8');

/** نص بلوك CSS بيبدأ عند marker، بحدود الأقواس المتداخلة. */
function cssBlock(marker) {
    const start = css.indexOf(marker);
    assert.ok(start > -1, `missing CSS block: ${marker}`);
    const open = css.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < css.length; i += 1) {
        if (css[i] === '{') depth += 1;
        else if (css[i] === '}') {
            depth -= 1;
            if (!depth) return css.slice(start, i + 1);
        }
    }
    throw new Error(`unbalanced CSS block: ${marker}`);
}

/** أسماء توكنز الهوية في البلوك اللي فيه marker. */
function authTokens(marker) {
    const at = css.indexOf(marker);
    assert.ok(at > -1, `missing auth token: ${marker}`);
    const open = css.lastIndexOf('{', at);
    const close = css.indexOf('}', at);
    const body = css.slice(open, close);
    return new Set([...body.matchAll(/(--auth-[a-z0-9-]+):/g)].map(match => match[1]));
}

const authBlock = cssBlock;

test('sign-in screen preserves authentication hooks and explains owner PIN provisioning', () => {
    assert.match(html, /data-on="submit" data-action="submitSupabaseLogin" data-pass="event"/);
    assert.match(html, /id="authIdentifier"/);
    assert.match(html, /id="authPassword"/);
    assert.match(html, /aria-labelledby="ownerPinHelpTitle"/);
    assert.match(html, /حساب المالك لا يُنشأ من شاشة الدخول/);
    assert.match(html, /حفظ الشقة وإنشاء \/ إعادة ضبط PIN المالك/);
    assert.match(html, /PIN دائمًا من 6 أرقام/);
    assert.match(html, /<details id="ownerLoginHelp"/);
    assert.match(html, /يفتح الزر رسالة جاهزة إلى الإدارة فقط/);
});

test('sign-in screen separates manager and owner credentials and instructions', () => {
    assert.match(html, /id="loginModeManager"[^>]*data-on="click" data-action="setLoginMode" data-args='\["manager"\]'/);
    assert.match(html, /id="loginModeOwner"[^>]*data-on="click" data-action="setLoginMode" data-args='\["owner"\]'/);
    assert.match(html, /<i class="fa-solid fa-building-user"[^>]*><\/i> مدير المبنى/);
    assert.match(html, /<i class="fa-solid fa-house-user"[^>]*><\/i> مالك الشقة/);
    assert.match(html, /id="authIdentifierLabel"[^>]*>البريد الإلكتروني للمدير/);
    assert.match(html, /id="authPasswordLabel"[^>]*>كلمة مرور المدير/);
    assert.match(html, /id="ownerLoginHelp" class="auth-owner-help hidden/);
    assert.match(html, /id="managerRecoveryBtn"[^>]*data-on="click" data-action="requestManagerPasswordReset"/);
    assert.match(html, /نسيت كلمة المرور/);
    assert.match(supabase, /function setLoginMode\(mode\)/);
    assert.match(supabase, /PIN المالك يجب أن يتكون من 6 أرقام أو 8 أرقام للرمز المؤقت/);
    assert.match(supabase, /function requestManagerPasswordReset\(\)/);
});

test('company ownership and contact details appear on sign-in and in the app', () => {
    assert.equal((html.match(/id="appCopyright"/g) || []).length, 1);
    assert.equal((html.match(/حقوق الملكية الفكرية © <span data-copyright-year>2026<\/span> شركة سنا للبرمجيات/g) || []).length, 2);
    // 3 = لوحة هوية شاشة الدخول + فوتر التطبيق + فوتر داشبورد صاحب المنصة.
    // تذييل شاشة الدخول على الموبايل بقى سطر واحد هادي: الحقوق والإصدار بس، من غير اسم ولا تليفون.
    assert.equal((html.match(/href="tel:\+201027767039"/g) || []).length, 3);
    assert.match(html, /محمد عادل/);
    assert.match(fs.readFileSync('js/app.js','utf8'), /data-copyright-year/);
    assert.match(html, /id="appSplash"/);
    assert.match(css, /@keyframes app-splash-out/);
    assert.match(css, /prefers-reduced-motion: reduce\) \{\s*#appSplash/);
    assert.match(html, /meta name="author" content="شركة سنا للبرمجيات/);
});

test('the splash is painted once: nothing in it can animate after the first paint', () => {
    // العيب اللي دخل: حركة دخول الشعار والاسم والشريط كانت في style.css المؤجل، فبتتطبق أول
    // مرة بعد أول رسم — الشعار يترسم، يتمسح (opacity 0)، ويرجع تاني. السبلاش مافيهوش حركة
    // غير الخروج، واللي بيشغّلها js/app.js بعد ما الواجهة تحت جاهزة.
    const start = css.indexOf('#appSplash {');
    const end = css.indexOf('@media print { #appSplash');
    assert.ok(start > -1 && end > start, 'the splash CSS block is missing');
    const splashBlock = css.slice(start, end);
    const animated = splashBlock.match(/#appSplash \.app-splash-[^{]+\{[^}]*animation\s*:/g) || [];
    assert.deepEqual(animated, [], 'splash children must not animate: ' + animated.join(' | '));
    assert.ok(!/@keyframes app-splash-(logo|fade|bar)\b/.test(css), 'the entrance keyframes must be gone, not renamed');
    // ومقاس الشعار لازم يكون في الملف الحرج: من غيره بيبدأ 144 (مقاس السمة) وينط لـ153.6
    // على 390 أول ما style.css يوصل.
    const critical = fs.readFileSync('css/style-critical.css', 'utf8');
    assert.match(critical, /#appSplash \.app-splash-logo\{[^}]*width: min\(9rem, 42vw\)/,
        'the critical file must carry the splash logo size');
});

test('the sign-in keeps one shell, one heading and one identity panel at every screen size', () => {
    // One shell, one identity panel, one form. The narrow rules re-flow those same
    // elements and drop only the decorative rows, so no size renders a second copy
    // of the screen.
    assert.equal((login.match(/(?:^|\n)#pinLockModal \.auth-shell \{/g) || []).length, 1,
        'the sign-in must keep one shell rule');
    assert.equal((html.match(/class="auth-brand-panel"/g) || []).length, 1);
    assert.equal((html.match(/class="auth-login-panel"/g) || []).length, 1);
    assert.equal((html.match(/id="pinLockTitle"/g) || []).length, 1);
    assert.doesNotMatch(authMarkup, /<h1[\s>]/, 'the dialog keeps its single heading');
    assert.ok(authMarkup.length > 2000, 'the sign-in dialog markup must be found');
    const narrow = loginBlock('@media (max-width: 899px) {');
    assert.match(narrow, /#pinLockModal \.auth-stage \{[\s\S]*?flex-direction: column;/,
        'the phone layout stacks the two panels into one column');
    assert.match(narrow, /#pinLockModal \.auth-brand-panel \{/,
        'the identity head stays on a phone');
    assert.doesNotMatch(narrow, /\.auth-brand-head[^{}]*\{[^}]*display:\s*none/);
    assert.doesNotMatch(narrow, /\.auth-login-panel[^{}]*\{[^}]*display:\s*none/);
    assert.match(narrow, /#pinLockModal \.auth-shell \{[^}]*width:\s*100%;[^}]*max-width:\s*100%;[^}]*min-width:\s*0;/,
        'the phone shell must stay within the viewport instead of inheriting its children’s min-content width');
    assert.match(narrow, /#pinLockModal \.auth-stage \{[^}]*width:\s*100%;[^}]*max-width:\s*100%;[^}]*min-width:\s*0;/,
        'the stacked stage must not widen the dialog');
    assert.match(narrow, /#pinLockModal \.auth-login-panel \{[^}]*width:\s*100%;[^}]*max-width:\s*480px;[^}]*min-width:\s*0;/,
        'the login card must fit its padded mobile column');
    const compact = loginBlock('@media (max-width: 420px) {');
    assert.match(compact, /\.auth-stage \{[^}]*gap:\s*12px;[^}]*padding-block:\s*18px 20px;/,
        'very narrow phones use tighter vertical gaps without changing the screen structure');
});

test('sign-in copy no longer carries superseded fallback rules', () => {
    assert.doesNotMatch(css, /--auth-ink-secondary\s*:/);
    assert.doesNotMatch(login, /!important/, 'the sign-in stylesheet must not need !important');
    assert.match(login, /#pinLockModal \.auth-page-foot \{[\s\S]*?position: static;[\s\S]*?margin-top: auto;/, 'the legal bar stays in flex flow at the bottom of the sign-in shell');
    // Everything that carries the form or its identity stays visible on desktop;
    // only the phone layout drops the decorative rows.
    const phoneBlock = loginBlock('@media (max-width: 899px) {');
    const desktopLogin = login.replace(phoneBlock, '');
    for (const selector of ['.auth-brand-panel', '.auth-brand-head', '.auth-form-heading',
        '.auth-kicker', '.auth-section-label', '.auth-mode-grid', '.auth-mode-button i', '.auth-security-note',
        '.auth-links-row']) {
        const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        assert.doesNotMatch(desktopLogin, new RegExp(`${escaped}[^{}]*\\{[^}]*display:\\s*none`),
            `${selector} must stay visible on every desktop size`);
    }
    // لوحة الهوية بقت لوجو + بنود + سطر الأمان بس: العنوان والوصف موجودين في الكارت مرة واحدة،
    // فمفيش نسخة تانية تتخفي على الموبايل ولا نص يتكرر على الديسكتوب.
    for (const gone of ['.auth-brand-kicker', '.auth-brand-title', '.auth-brand-sub']) {
        assert.ok(!html.includes(gone), `${gone} must be gone from the markup, not just hidden by CSS`);
        assert.ok(!login.includes(gone), `${gone} must not leave a dead rule in the sign-in stylesheet`);
    }
    // The privacy strip keeps the app's real text, not the mock's marketing line.
    assert.match(html, /تُعرض بيانات المبنى بعد التحقق من الحساب/);
});

test('Manzil branding uses the supplied logo on sign-in and app header with responsive styling', () => {
    assert.ok(html.includes('class="auth-logo-frame" role="img" aria-label="شعار منزل | Manzil"'));
    assert.ok(html.includes('icons/manzil-brand.svg'), 'the sign-in mark is the SVG brand lockup');
    assert.doesNotMatch(authMarkup, /icons\/manzil-brand\.webp/, 'the sign-in does not load the retired WebP lockup');
    assert.ok(html.includes('class="header-brand-mark" aria-hidden="true"><img src="icons/manzil-logo.webp?v='));
    assert.doesNotMatch(html, /<svg class="w-6 h-6" viewBox="0 0 24 24"/);
    assert.match(css, /\.header-brand-mark \{[^}]*background:transparent/);
    assert.match(login, /#pinLockModal \.auth-logo-frame \{[^}]*background: transparent;/);
    assert.match(login, /#pinLockModal \.auth-logo-frame img \{[^}]*object-fit: contain;/);
    assert.match(login, /@media \(min-width: 1920px\)[\s\S]*?#pinLockModal \.auth-logo-frame \{ width: 230px/,
        'the identity mark scales up on very wide screens');
});
 
test('the sign-in keeps one accent system and paints the CTA from its own tokens', () => {
    const submit = login.match(/#pinLockModal \.auth-submit \{([^}]*)\}/);
    assert.ok(submit, 'expected a #pinLockModal .auth-submit rule');
    assert.match(submit[1], /background-image:\s*\n?\s*linear-gradient\(/, 'the CTA is a layered gradient');
    assert.doesNotMatch(login, /!important/, 'the sign-in stylesheet must not need !important');
    for (const token of ['--auth-accent-ink', '--auth-field-ink', '--auth-ink-title']) {
        assert.ok(login.includes(token + ':'), `the token layer must declare ${token}`);
        assert.ok(login.includes('var(' + token + ')'), `${token} must be consumed`);
    }
    // No breakpoint repaints the CTA or the account-type capsules, and the tab
    // icons survive every size.
    for (const marker of ['@media (max-width: 899px) {', '@media (max-width: 420px) {']) {
        const block = loginBlock(marker);
        assert.doesNotMatch(block, /#pinLockModal \.auth-submit \{[^}]*background/, `${marker} must not repaint the CTA`);
        assert.doesNotMatch(block, /#pinLockModal \.auth-mode-button \{[^}]*background/, `${marker} must not repaint the capsules`);
        assert.doesNotMatch(block, /\.auth-mode-button i \{[^}]*display:\s*none/, `${marker} must keep the tab icons`);
    }
    assert.ok(html.includes('aria-label="شعار منزل | Manzil"'));
    assert.ok(!html.includes('<h1>منزل <span lang="en">MANZIL</span></h1>'));
});

test('the branded sign-in block never bleeds into the submit button', () => {
    // A stray comma merged '[data-theme="dark"] .auth-submit,' with the #pinLockModal token
    // block, so the button also took the panel's padding and blur: 90px tall in the dark theme
    // against 56px in the light one. The dangling selector is gone; the browser test measures
    // both heights so the merge cannot come back unnoticed.
    assert.doesNotMatch(css, /\[data-theme="dark"\] \.auth-submit\s*,/);
    assert.doesNotMatch(css, /\.auth-submit,\s*(?:\/\*[\s\S]*?\*\/\s*)?#pinLockModal\s*\{/);
});

test('the legal line link style is separated from appCopyright and both resolve correctly', () => {
    // The retired combined rule styling removed auth-rights links with appCopyright links must stay gone;
    // the app copyright link keeps its own canonical style, and the sign-in legal line
    // inherits the footer ink instead of painting a second link colour.
    assert.doesNotMatch(css, /\.auth-rights\s+a,\s*#appCopyright a/);
    assert.match(css, /#appCopyright a \{ color: var\(--indigo-link\);/);
    assert.match(css, /#appCopyright a \{ display: inline-flex; align-items: center; min-height: 24px; padding-inline: var\(--space-20\); \}/);
    assert.match(login, /#pinLockModal \.auth-foot-legal a \{\s*color: inherit;\s*text-decoration: none;\s*\}/);
    assert.match(login, /#pinLockModal \.auth-foot-legal a:hover \{ text-decoration: underline;/);
    assert.match(login, /#pinLockModal \.auth-foot-legal \{[^}]*white-space: nowrap;/);
});

test('brand icons are transparent images and the manifest has real maskable icons', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.join(__dirname, '..');
    const pngInfo = file => {
        const b = fs.readFileSync(path.join(root, file));
        return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25] };
    };
    for (const file of ['icons/icon-192.png', 'icons/icon-512.png']) {
        const info = pngInfo(file);
        assert.equal(info.colorType, 6, `${file} must be RGBA`);
        assert.equal(info.w, info.h);
    }
    // The in-app logo ships as WebP: square, real alpha, and the PNG is retired.
    const logo = fs.readFileSync(path.join(root, 'icons/manzil-logo.webp'));
    assert.equal(logo.subarray(0, 4).toString('ascii'), 'RIFF', 'icons/manzil-logo.webp is a RIFF file');
    assert.equal(logo.subarray(8, 12).toString('ascii'), 'WEBP', 'icons/manzil-logo.webp is a WebP');
    assert.equal(logo.subarray(12, 16).toString('ascii'), 'VP8X', 'icons/manzil-logo.webp uses the extended header');
    assert.equal(logo.readUInt8(20) & 0x10, 0x10, 'icons/manzil-logo.webp carries a real alpha channel');
    assert.equal(1 + logo.readUIntLE(24, 3), 1 + logo.readUIntLE(27, 3), 'icons/manzil-logo.webp stays square');
    assert.equal(fs.existsSync(path.join(root, 'icons/manzil-logo.png')), false, 'the retired logo PNG is gone');
    // The full brand logo ships as WebP (#855): it must stay square and keep real transparency.
    const brand = fs.readFileSync(path.join(root, 'icons/manzil-brand.webp'));
    assert.equal(brand.subarray(0, 4).toString('ascii'), 'RIFF', 'icons/manzil-brand.webp is a RIFF file');
    assert.equal(brand.subarray(8, 12).toString('ascii'), 'WEBP', 'icons/manzil-brand.webp is a WebP');
    assert.equal(brand.subarray(12, 16).toString('ascii'), 'VP8X', 'icons/manzil-brand.webp uses the extended header');
    assert.equal(brand.readUInt8(20) & 0x10, 0x10, 'icons/manzil-brand.webp carries a real alpha channel');
    assert.equal(1 + brand.readUIntLE(24, 3), 1 + brand.readUIntLE(27, 3), 'icons/manzil-brand.webp stays square');
    assert.equal(fs.existsSync(path.join(root, 'icons/manzil-brand.png')), false, 'the retired PNG is gone');
    assert.equal(pngInfo('icons/icon-maskable-512.png').w, 512);
    assert.equal(pngInfo('icons/apple-touch-icon.png').w, 180);
    assert.ok(fs.existsSync(path.join(root, 'favicon.ico')));
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    assert.equal(manifest.orientation, 'any');
    const maskable = manifest.icons.filter(icon => icon.purpose === 'maskable').map(icon => icon.src);
    assert.deepEqual(maskable.sort(), ['icons/icon-maskable-192.png', 'icons/icon-maskable-512.png']);
    for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(root, icon.src)), icon.src);
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    assert.match(css, /\.header-brand-mark \{[^}]*background:transparent/);
    assert.match(login, /#pinLockModal \.auth-logo-frame \{[^}]*background: transparent/);
});

test('brand logo is a vector redraw: SVG source ships next to the transparent PNGs', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const svg = fs.readFileSync(path.join(__dirname, '..', 'icons', 'manzil-brand.svg'), 'utf8');
    assert.match(svg, /^<svg[^>]+viewBox="0 0 768 768"/);
    assert.ok(!/<image\b/.test(svg), 'the logo must be drawn as vectors, not an embedded raster');
    assert.match(svg, /منزل/);
});

test('the sign-in prints the version once, inside the legal line', () => {
    assert.equal((html.match(/id="authVersionLabel"/g) || []).length, 1, 'the version label is printed once');
    assert.doesNotMatch(html, /auth-version-line/, 'the retired version block is gone');
    const foot = html.match(/<p class="auth-foot-legal">([\s\S]*?)<\/p>/);
    assert.ok(foot, 'the legal line must exist');
    assert.match(foot[1], /data-copyright-year/);
    assert.match(foot[1], /id="authVersionLabel"/);
    assert.match(foot[1], /tel:\+201027767039/);
    assert.match(login, /#pinLockModal \.auth-page-foot \{[\s\S]*?position: static;[\s\S]*?margin-top: auto;/);
});

test('the sign-in modal focuses the email field before the phone link', () => {
    // focusModal used to focus the first focusable element, and the identity panel's phone
    // link comes before the form, so the number took the focus ring and Tab started there.
    // The field is marked data-autofocus and focusModal prefers it over DOM order.
    const fs = require('node:fs');
    const path = require('node:path');
    assert.match(html, /<input[^>]*id="authIdentifier"[^>]*data-autofocus/);
    const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    assert.match(app, /modal\.querySelector\('\[data-autofocus\]'\)/);
    assert.match(app, /preferred\.focus\(\{ preventScroll: true \}\);/);
    // The phone sign-in scrolls inside .auth-stage, so the focus must not leave it
    // scrolled down with the logo and heading cut off.
    assert.match(app, /stage\.scrollTop = 0;/);
});

// نص القفل التاني (computed styles على كل مقاس) في e2e/login-one-identity.spec.js.
test('the sign-in keeps one palette and every colour token exists in both themes', () => {
    const colours = block => new Set([...block.matchAll(/(--auth-[a-z0-9-]+)\s*:\s*([^;]+);/g)]
        .filter(match => /^(#|rgba?\(|transparent$)/i.test(match[2].trim()))
        .map(match => match[1]));
    const dark = colours(loginBlock('#pinLockModal {'));
    const light = colours(loginBlock('html[data-theme="light"] #pinLockModal {'));
    assert.ok(dark.size >= 15, `the dark palette must declare the identity colours (got ${dark.size})`);
    assert.deepEqual([...light].sort(), [...dark].sort(),
        'every sign-in colour token must exist in the light palette too');
    assert.match(login, /html\[data-theme="light"\] #pinLockModal \{[\s\S]*?--c-primary-ink: #1d4ed8;/);
    // Geometry is theme-independent, so it lives once in the base layer.
    assert.match(login, /--auth-card-w: 490px;/);
});
