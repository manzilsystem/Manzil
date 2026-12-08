const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const html = fs.readFileSync('index.html', 'utf8');
const css = fs.readFileSync('css/style.css', 'utf8');
const supabase = fs.readFileSync('js/supabase.js', 'utf8');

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

test('the redesigned sign-in shell collapses and prioritizes the form on mobile', () => {
    assert.ok(css.includes('#pinLockModal > .auth-shell {') && css.includes('max-width:72rem'));
    assert.match(css, /@media \(max-width:700px\)[\s\S]*?#pinLockModal > \.auth-shell \{ grid-template-columns:minmax\(0,1fr\)/);
    assert.match(css, /@media \(max-width:700px\)[\s\S]*?\.auth-brand-panel \{ order:1/);
    assert.match(css, /@media \(max-width:700px\)[\s\S]*?\.auth-login-panel \{ order:2/);
});

test('sign-in copy no longer carries superseded fallback rules', () => {
    assert.doesNotMatch(css, /\.auth-brand-panel > div:first-child > p\s*\{/);
    assert.doesNotMatch(css, /--auth-ink-secondary\s*:/);
    assert.doesNotMatch(css, /\.auth-trust-note i\s*\{\s*color:\s*#a5b4fc\s*;\s*\}/);
    assert.doesNotMatch(css, /\.auth-rights\s*\{\s*color:\s*#94a3b8\s*;\s*\}/);
    assert.match(css, /#pinLockModal \.auth-trust-note i\s*\{\s*color:\s*var\(--auth-ink-trust-icon\)\s*;\s*\}/);

    const trustNoteRules = [...css.matchAll(/(?:^|\n)\.auth-trust-note\s*\{([^}]*)\}/g)];
    assert.equal(trustNoteRules.length, 1, 'expected only the current trust note base rule');
    assert.match(trustNoteRules[0][1], /line-height:\s*var\(--leading-170\)/);
    assert.match(css, /#pinLockModal \.auth-brand-description \{ color:var\(--auth-ink-soft\);/);
    assert.match(css, /#pinLockModal \.auth-trust-note \{ color:var\(--auth-ink-soft\);/);
    assert.match(css, /\.auth-rights \{ color:var\(--text-muted\); font-size:var\(--font-62\); line-height:var\(--leading-180\); \}/);
    assert.match(css, /#pinLockModal \.auth-rights \{ color:var\(--auth-ink-dim\); \}/);
    assert.match(css, /@media \(max-width:700px\)[\s\S]*?\.auth-brand-benefits,\.auth-trust-note \{ display:none/);
});

test('Manzil branding uses the supplied logo on sign-in and app header with responsive styling', () => {
    assert.ok(html.includes('class="auth-logo-frame manzil-full-logo" role="img" aria-label="شعار منزل | Manzil"'));
    assert.ok(html.includes('icons/manzil-brand.webp'));
    assert.ok(html.includes('class="header-brand-mark" aria-hidden="true"><img src="icons/manzil-logo.webp?v='));
    assert.doesNotMatch(html, /<svg class="w-6 h-6" viewBox="0 0 24 24"/);
    assert.ok(css.includes('background:transparent !important'));
    assert.ok(css.includes('grid-template-columns:minmax(16rem,.72fr) minmax(0,1.28fr)'));
    assert.ok(css.includes('@media (min-width:701px)'));
    assert.ok(css.includes('object-fit:contain'));
    assert.ok(css.includes('width:min(100%,15rem)'));
});
 
test('Manzil login uses the gold and turquoise visual identity with a mobile-first layout', () => {
    assert.ok(css.includes('linear-gradient(145deg,var(--auth-surface-brand-1) 0%,var(--auth-surface-brand-2) 54%,var(--auth-surface-brand-3) 100%)'));
    // The CTA gradient is a three-stop gold scale declared once in the auth token
    // layer; the rule must paint it from those tokens and keep no raw stop.
    assert.ok(css.includes('linear-gradient(110deg,var(--auth-gold-cta-start) 0%,var(--auth-gold-cta-mid) 48%,var(--auth-gold-cta-end) 100%)'));
    const ctaRule = css.match(/#pinLockModal \.auth-submit \{([^}]*)\}/);
    assert.ok(ctaRule, 'expected a #pinLockModal .auth-submit rule');
    assert.doesNotMatch(
        ctaRule[1],
        /#a97827|#f1ce7d|#b78332|#f2cc7a|#17212a/,
        'the sign-in CTA must not keep a raw gold stop or its label ink'
    );
    assert.match(css, /--auth-gold-cta-start:\s*#a97827;/,
        'the auth token layer must declare the CTA gold scale');
    assert.ok(css.includes('#pinLockModal .auth-login-panel { order:2'));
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

test('auth-rights link style is separated from appCopyright link and both resolve correctly', () => {
    // The old combined rule ".auth-rights a, #appCopyright a { color: #c7d2fe; … }" applied
    // an indigo literal to .auth-rights a which was immediately overridden by the later rule
    // ".auth-rights a { color: var(--accent-color); … }". Splitting them removes the dead
    // declaration on .auth-rights a while keeping the #appCopyright a style intact.

    // 1. The combined selector must be gone.
    assert.doesNotMatch(
        css,
        /\.auth-rights a,\s*#appCopyright a/,
        'the combined ".auth-rights a, #appCopyright a" rule must have been split'
    );

    // 2. #appCopyright a carries its color via the canonical indigo-link token (not a raw literal).
    assert.match(
        css,
        /#appCopyright a \{ color: var\(--indigo-link\);/,
        '#appCopyright a must declare color: var(--indigo-link) in its own rule'
    );

    // 3. #appCopyright a layout rule is preserved.
    assert.match(
        css,
        /#appCopyright a \{ display: inline-flex; align-items: center; min-height: 24px; padding-inline: var\(--space-20\); \}/,
        '#appCopyright a layout rule must be preserved'
    );

    // 4. .auth-rights a is link text, so it resolves from the primary ink token; the
    //    accent is a surface colour and reads 2.5:1 as text on the dark screen.
    assert.match(
        css,
        /\.auth-rights a \{ color:\s*var\(--c-primary-ink\)/,
        '.auth-rights a must consume var(--c-primary-ink)'
    );
    assert.doesNotMatch(
        css,
        /\.auth-rights a \{ color:\s*var\(--accent-color\)/,
        '.auth-rights a must not paint link text with the accent surface colour'
    );

    // 5. Inside #pinLockModal, .auth-rights a uses the gold brand token (not the accent).
    const rights = css.match(/#pinLockModal \.auth-rights a \{([^}]*)\}/);
    assert.ok(rights, 'expected a #pinLockModal .auth-rights a rule');
    assert.match(
        rights[1],
        /color:\s*var\(--auth-gold-ink-link\)/,
        '#pinLockModal .auth-rights a must paint the gold link ink from its token'
    );
    assert.doesNotMatch(
        rights[1],
        /#e9c16d/,
        '#pinLockModal .auth-rights a must not keep the raw #e9c16d literal'
    );
    assert.match(css, /--auth-gold-ink-link:\s*#e9c16d;/,
        'the auth token layer must declare the gold link ink as #e9c16d');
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
    assert.match(css, /\.auth-logo-frame \{[^}]*background:transparent/);
});

test('brand logo is a vector redraw: SVG source ships next to the transparent PNGs', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const svg = fs.readFileSync(path.join(__dirname, '..', 'icons', 'manzil-brand.svg'), 'utf8');
    assert.match(svg, /^<svg[^>]+viewBox="0 0 768 768"/);
    assert.ok(!/<image\b/.test(svg), 'the logo must be drawn as vectors, not an embedded raster');
    assert.match(svg, /منزل/);
});

test('the mobile sign-in footer stays one quiet line: legal + version only', () => {
    const foot = html.match(/<div class="auth-mobile-foot">([\s\S]*?)<\/div>/);
    assert.ok(foot, 'mobile footer must exist');
    const body = foot[1];
    assert.match(body, /class="auth-foot-legal"/);
    assert.match(body, /id="authVersionLabel"/);
    assert.match(body, /© <span data-copyright-year>2026<\/span> شركة سنا للبرمجيات\. جميع الحقوق محفوظة\./);
    assert.doesNotMatch(body, /tel:/);
    assert.doesNotMatch(body, /auth-mobile-foot-row/);
    assert.doesNotMatch(body, /حقوق الملكية الفكرية/);
    assert.match(css, /#pinLockModal \.auth-mobile-foot \{[^}]*display: flex;[^}]*justify-content: space-between;/);
    assert.match(css, /#pinLockModal \.auth-mobile-foot p \{[^}]*font-size: 0\.65rem;[^}]*white-space: nowrap;/);
    assert.doesNotMatch(css, /#pinLockModal \.auth-mobile-foot \{[^}]*border-top: 1px solid/);
});
