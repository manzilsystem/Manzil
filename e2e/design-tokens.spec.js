const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// الحراس النصية القديمة (tests/design-tokens.test.cjs) كانت بتقرأ css/style.css كنص وبتتأكد
// إن المقياس متعرّف مرة واحدة وإن كل تصريح بيستهلك التوكن. هنا بنقيس نفس الحاجات من الـCSSOM
// اللي المتصفح نفسه بناه: توكن مكتوب غلط أو التصريح بتاعه وقع من الـparser مش هيظهر خالص،
// وتوكن بيغلب عليه ملف تاني في الصفحة بيبان في القيمة المحسوبة.

const WEIGHTS = [400, 500, 600, 700, 800, 900];
const TRACKING = { 1: '.01em', 2: '.02em', 8: '.08em', 12: '.12em', 20: '.2em' };
const MOTION = { 150: '.15s', 160: '.16s', 180: '.18s', 200: '.2s', 240: '.24s', 260: '.26s', 300: '.3s' };
const EASINGS = { standard: 'ease' };
const Z_LAYERS = { raised: '1', topbar: '3', toolbar: '6', dropdown: '40', lifted: '42', floating: '45', splash: '9999' };
const LEADINGS = { 120: '1.2', 135: '1.35', 140: '1.4', 150: '1.5', 155: '1.55', 160: '1.6', 170: '1.7', 175: '1.75', 180: '1.8', 185: '1.85', 190: '1.9', 195: '1.95' };
const OPACITIES = { 0: '0', 40: '.4', 55: '.55', 60: '.6', 65: '.65', 75: '.75', 100: '1' };
const BLURS = { 60: '6px', 120: '12px', 140: '14px', 160: '16px' };
const FONT_SIZES = {
    52: '.75rem', 53: '.75rem', 55: '.75rem', 56: '.75rem', 57: '.75rem', 58: '.75rem', 59: '.75rem',
    60: '.75rem', 61: '.75rem', 62: '.75rem', 64: '.75rem', 65: '.75rem', 66: '.75rem', 67: '.75rem',
    68: '.75rem', 70: '.75rem', 72: '.75rem', 74: '.75rem', 75: '.75rem', 76: '.76rem', 78: '.78rem',
    80: '.8rem', 82: '.82rem', 84: '.84rem', 85: '.85rem', 86: '.86rem', 90: '.9rem', 92: '.92rem',
    95: '.95rem', 98: '.98rem', 100: '1rem', 102: '1.02rem', 105: '1.05rem', 110: '1.1rem',
    112: '1.12rem', 115: '1.15rem', 118: '1.18rem', 120: '1.2rem', 125: '1.25rem', 140: '1.4rem',
    150: '1.5rem'
};
const FLUID_FONT_SIZES = {
    'tab-label': 'var(--font-min)',
    'tab-label-narrow': 'var(--font-min)',
    'input-mobile': '16px',
    'print-title': '20px',
    'settings-title': 'clamp(1.15rem, 2.2vw, 1.5rem)'
};
const THEME_TOKENS = ['bg-main', 'bg-card', 'bg-input', 'text-main', 'text-muted', 'border-color', 'accent-color', 'surface-raised'];

const tokenSet = () => {
    const set = new Map();
    WEIGHTS.forEach(w => set.set(`--weight-${w}`, String(w)));
    Object.entries(TRACKING).forEach(([step, value]) => set.set(`--tracking-${step}`, value));
    Object.entries(MOTION).forEach(([step, value]) => set.set(`--motion-${step}`, value));
    Object.entries(EASINGS).forEach(([name, value]) => set.set(`--ease-${name}`, value));
    Object.entries(Z_LAYERS).forEach(([name, value]) => set.set(`--z-${name}`, value));
    Object.entries(LEADINGS).forEach(([step, value]) => set.set(`--leading-${step}`, value));
    Object.entries(OPACITIES).forEach(([step, value]) => set.set(`--opacity-${step}`, value));
    Object.entries(BLURS).forEach(([step, value]) => set.set(`--blur-${step}`, value));
    Object.entries(FONT_SIZES).forEach(([step, value]) => set.set(`--font-${step}`, value));
    return set;
};

// الـCSSOM اللي المتصفح بناه من css/style.css: تصريحات التوكنز، والقيم المصرّح بها للخصائص المحروسة.
async function readStyleSheet(page) {
    return page.evaluate(() => {
        const sheet = [...document.styleSheets].find(item => (item.href || '').includes('/css/style.css'));
        if (!sheet) return null;
        const tokens = [];
        const refs = [];
        const guarded = { 'font-weight': [], 'letter-spacing': [], transition: [], 'z-index': [], 'line-height': [], opacity: [], 'backdrop-filter': [], 'font-size': [] };
        const walk = rules => {
            for (const rule of rules) {
                if (rule.cssRules && !rule.style) { walk(rule.cssRules); continue; }
                if (!rule.style) continue;
                for (const match of rule.cssText.matchAll(/var\((--[\w-]+)/g)) refs.push(match[1]);
                for (const name of rule.style) {
                    const value = rule.style.getPropertyValue(name).trim();
                    if (name.startsWith('--')) tokens.push({ name, value, selector: rule.selectorText || '' });
                }
                for (const prop of Object.keys(guarded)) {
                    const value = rule.style.getPropertyValue(prop);
                    if (value) guarded[prop].push(value.trim());
                }
            }
        };
        walk(sheet.cssRules);
        return { tokens, guarded, refs };
    });
}

const resolves = (page, names) => page.evaluate(list => {
    const style = getComputedStyle(document.documentElement);
    const out = {};
    list.forEach(name => { out[name] = style.getPropertyValue(name).trim(); });
    return out;
}, names);

test('the browser parses every scale token once, with its documented value', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const sheet = await readStyleSheet(page);
    expect(sheet, 'css/style.css must load').not.toBeNull();

    const expected = tokenSet();
    const problems = [];
    for (const [name, value] of expected) {
        const declared = sheet.tokens.filter(token => token.name === name);
        if (declared.length !== 1) problems.push(`${name}: parsed ${declared.length} times (must be exactly 1)`);
        else if (declared[0].value !== value) problems.push(`${name}: "${declared[0].value}" instead of "${value}"`);
    }
    for (const [name, value] of Object.entries(FLUID_FONT_SIZES)) {
        const declared = sheet.tokens.filter(token => token.name === `--font-${name}`);
        if (declared.length !== 1) problems.push(`--font-${name}: parsed ${declared.length} times (must be exactly 1)`);
        else if (declared[0].value !== value) problems.push(`--font-${name}: "${declared[0].value}" instead of "${value}"`);
    }
    expect(problems, problems.join('\n')).toEqual([]);

    // القيمة المحسوبة على :root بتكشف أي ملف تاني في الصفحة بيغلب على التوكن.
    const computed = await resolves(page, [...expected.keys()]);
    const overridden = Object.entries(computed)
        .filter(([name, value]) => value !== expected.get(name))
        .map(([name, value]) => `${name} resolves to "${value}" instead of "${expected.get(name)}"`);
    expect(overridden, overridden.join('\n')).toEqual([]);

    const fluid = await resolves(page, Object.keys(FLUID_FONT_SIZES).map(name => `--font-${name}`));
    const unresolved = Object.entries(fluid).filter(([, value]) => !/^(?:\d|\.\d|clamp\(|var\()/.test(value)).map(([name]) => name);
    expect(unresolved, 'fluid font tokens must resolve to a length').toEqual([]);
});

test('every token on the scale is consumed by a rule in the sheet', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const sheet = await readStyleSheet(page);
    const used = new Set(sheet.refs);
    const expected = [...tokenSet().keys(), ...Object.keys(FLUID_FONT_SIZES).map(name => `--font-${name}`)];
    const unused = expected.filter(name => !used.has(name));
    expect(unused, `tokens no rule uses: ${unused.join(', ')}`).toEqual([]);
});

test('the guarded properties only take values from the scale', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const sheet = await readStyleSheet(page);
    const { guarded } = sheet;

    const weightValues = [...new Set(guarded['font-weight'])];
    expect(weightValues.filter(value => !/^(?:var\(--weight-[4-9]00\)|inherit)(?:\s*!important)?$/.test(value))).toEqual([]);
    WEIGHTS.forEach(weight => expect(weightValues, `weight ${weight} must be consumed`).toContain(`var(--weight-${weight})`));

    const trackingValues = [...new Set(guarded['letter-spacing'])];
    expect(trackingValues.filter(value => !/^var\(--tracking-(?:1|2|4|8|12|20)\)(?:\s*!important)?$/.test(value))).toEqual([]);
    Object.keys(TRACKING).forEach(step => expect(trackingValues, `tracking ${step} must be consumed`).toContain(`var(--tracking-${step})`));

    const zValues = [...new Set(guarded['z-index'])];
    expect(zValues.filter(value => !/^var\(--z-(?:raised|topbar|toolbar|dropdown|lifted|floating|splash)\)(?:\s*!important)?$/.test(value))).toEqual([]);
    Object.keys(Z_LAYERS).forEach(name => expect(zValues, `layer ${name} must be consumed`).toContain(`var(--z-${name})`));

    const opacityValues = [...new Set(guarded.opacity)];
    expect(opacityValues.filter(value => !/^var\(--opacity-(?:0|40|55|60|65|75|100)\)(?:\s*!important)?$/.test(value))).toEqual([]);
    Object.keys(OPACITIES).forEach(step => expect(opacityValues, `opacity ${step} must be consumed`).toContain(`var(--opacity-${step})`));

    const blurValues = [...new Set(guarded['backdrop-filter'])];
    expect(blurValues.filter(value => !/^(?:blur\(var\(--blur-(?:60|120|140|160)\)\)|none)(?:\s*!important)?$/.test(value))).toEqual([]);
    Object.keys(BLURS).forEach(step => expect(blurValues, `blur ${step} must be consumed`).toContain(`blur(var(--blur-${step}))`));

    const leadingValues = [...new Set(guarded['line-height'])];
    const leadingPart = new RegExp(`^(?:var\\(--leading-(?:${Object.keys(LEADINGS).join('|')})\\)|var\\(--ds-leading-ar\\)|var\\(--space-115\\)|inherit)(?:\\s*!important)?$`);
    expect(leadingValues.filter(value => !leadingPart.test(value))).toEqual([]);
    Object.keys(LEADINGS).forEach(step => expect(leadingValues, `leading ${step} must be consumed`).toContain(`var(--leading-${step})`));

    const motionPart = new RegExp(`^[a-z-]+(?:\\s+[a-z-]+)*\\s+var\\(--motion-(?:${Object.keys(MOTION).join('|')})\\)(?:\\s+var\\(--ease-(?:${Object.keys(EASINGS).join('|')})\\))?$`);
    const transitions = [...new Set(guarded.transition)];
    const badTransitions = [];
    for (const value of transitions) {
        if (value === 'none') continue;
        for (const segment of value.split(',').map(item => item.trim())) {
            if (!motionPart.test(segment)) badTransitions.push(segment);
        }
    }
    expect(badTransitions).toEqual([]);
    Object.keys(MOTION).forEach(step => expect(transitions.some(value => value.includes(`var(--motion-${step})`)), `motion ${step} must be consumed`).toBe(true));
    Object.keys(EASINGS).forEach(name => expect(transitions.some(value => value.includes(`var(--ease-${name})`)), `easing ${name} must be consumed`).toBe(true));

    // الخط: كل خطوة مقياس لازم تستهلك، وممنوع القيمة الحرفية بتاعتها تتكتب مباشرة.
    const fontSizes = [...new Set(guarded['font-size'])];
    Object.entries(FONT_SIZES).forEach(([step, value]) => {
        expect(fontSizes, `font step ${step} must be consumed`).toContain(`var(--font-${step})`);
        expect(fontSizes, `literal ${value} must be routed through --font-${step}`).not.toContain(value);
    });
    Object.entries(FLUID_FONT_SIZES).forEach(([name, value]) => {
        expect(fontSizes, `fluid font ${name} must be consumed`).toContain(`var(--font-${name})`);
        expect(fontSizes, `literal ${value} must be routed through --font-${name}`).not.toContain(value);
    });
});

test('the form control reset leaves font weight to the utilities layer', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const reset = await page.evaluate(() => {
        const sheet = [...document.styleSheets].find(item => (item.href || '').includes('/css/style.css'));
        const rule = [...sheet.cssRules].find(item => item.selectorText && /^button,\s*input,\s*select,\s*textarea$/.test(item.selectorText.trim()));
        if (!rule) return null;
        return { font: rule.style.getPropertyValue('font'), weight: rule.style.getPropertyValue('font-weight') };
    });
    expect(reset, 'the form-control font reset must exist').not.toBeNull();
    expect(reset.font, 'the reset must not set the font shorthand').toBe('');
    expect(reset.weight, 'the reset must not set font-weight').toBe('');

    // السلوك اللي الحارس بيحميه: زر مكتوب عليه font-bold لازم يفضل 700 مش يرجع 400.
    const bold = await page.evaluate(() => {
        const button = document.querySelector('button.font-bold');
        if (!button) return null;
        return getComputedStyle(button).fontWeight;
    });
    expect(bold, 'a button with the font-bold utility must render bold').toBe('700');
});

test('both themes resolve every surface token and repaint a real card', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        if (typeof renderAll === 'function') renderAll();
    });
    const read = () => page.evaluate(tokens => {
        const style = getComputedStyle(document.documentElement);
        const probe = document.createElement('div');
        document.body.appendChild(probe);
        const resolved = {};
        tokens.forEach(name => {
            probe.style.backgroundColor = '';
            probe.style.backgroundColor = `var(--${name})`;
            resolved[name] = { token: style.getPropertyValue(`--${name}`).trim(), color: getComputedStyle(probe).backgroundColor };
        });
        probe.remove();
        return { resolved };
    }, THEME_TOKENS);

    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const dark = await read();
    // أول سطح ظاهر على الشاشة بيرسم من --bg-card هو اللي بيتابع الثيم.
    const marked = await page.evaluate(() => {
        const probe = document.createElement('div');
        document.body.appendChild(probe);
        probe.style.backgroundColor = 'var(--bg-card)';
        const card = getComputedStyle(probe).backgroundColor;
        probe.remove();
        for (const element of document.querySelectorAll('body *')) {
            const style = getComputedStyle(element);
            if (style.display === 'none' || style.visibility === 'hidden' || style.backgroundColor !== card) continue;
            const rect = element.getBoundingClientRect();
            if (rect.width < 40 || rect.height < 20) continue;
            element.setAttribute('data-token-probe', 'card');
            return { card, where: element.tagName.toLowerCase() + (element.id ? '#' + element.id : '') };
        }
        return { card, where: null };
    });
    expect(marked.where, 'a visible surface must paint from --bg-card').not.toBeNull();
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    const light = await read();
    const cardAfter = await page.evaluate(() => getComputedStyle(document.querySelector('[data-token-probe="card"]')).backgroundColor);

    for (const theme of [['dark', dark], ['light', light]]) {
        const [name, state] = theme;
        const empty = THEME_TOKENS.filter(token => !state.resolved[token].token || !state.resolved[token].color);
        expect(empty, `theme "${name}" must resolve every surface token`).toEqual([]);
    }
    expect(dark.resolved['bg-main'].color, 'the two themes must not paint the same background').not.toBe(light.resolved['bg-main'].color);
    expect(dark.resolved['text-main'].color).not.toBe(light.resolved['text-main'].color);
    expect(marked.card, 'the dark theme paints that surface from --bg-card').toBe(dark.resolved['bg-card'].color);
    expect(cardAfter, 'the same surface repaints from --bg-card after switching to the light theme').toBe(light.resolved['bg-card'].color);
    expect(cardAfter).not.toBe(marked.card);
});

test('the settings shell paints its documented z layers', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
    });
    await page.evaluate(() => window.openSettingsModal());
    await expect(page.locator('#settingsModal')).toBeVisible();
    const layers = await page.evaluate(() => {
        const read = selector => {
            const element = document.querySelector(selector);
            return element ? getComputedStyle(element).zIndex : null;
        };
        return {
            topbar: read('#settingsModal .settings-topbar'),
            toolbar: read('#settingsModal .settings-section-toolbar'),
            dropdown: read('#managerNotificationsMenu'),
            splash: read('#appSplash')
        };
    });
    expect(layers.topbar, 'the settings top bar paints on the topbar layer').toBe(Z_LAYERS.topbar);
    // شريط قسم الإعدادات وشاشة البداية مش دايمًا في الـDOM (الشريط جوّه قسم مفتوح،
    // والشاشة بتتشال بعد الإقلاع)؛ اللي موجود بيتقاس على طبقته.
    if (layers.toolbar !== null) expect(layers.toolbar, 'the section toolbar paints on the toolbar layer').toBe(Z_LAYERS.toolbar);
    if (layers.dropdown !== null) expect(layers.dropdown, 'the notifications menu paints on the dropdown layer').toBe(Z_LAYERS.dropdown);
    if (layers.splash !== null) expect(layers.splash, 'the splash paints on the splash layer').toBe(Z_LAYERS.splash);
    expect(Object.values(layers).filter(value => value !== null).length, 'at least one real layer must be measured').toBeGreaterThan(0);
});

test('the settings accent inks flip between the deep and the bright token', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
    });
    await page.evaluate(() => window.openSettingsModal());
    await expect(page.locator('#settingsModal')).toBeVisible();

    const read = () => page.evaluate(() => {
        const modal = document.getElementById('settingsModal');
        const title = modal.querySelector('.settings-info-card-title');
        const probe = document.createElement('div');
        modal.appendChild(probe);
        const token = name => { probe.style.color = ''; probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
        const out = {
            title: title ? getComputedStyle(title).color : null,
            deep: token('--settings-accent-deep'),
            bright: token('--settings-accent-bright')
        };
        probe.remove();
        return out;
    });

    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    const light = await read();
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const dark = await read();

    // القيم الأصلية محفوظة في التوكنز نفسها؛ الحارس بيحمي إن العناوين بتقرأ منهم مش من لون مباشر.
    expect(light.deep, 'the deep settings accent keeps its documented value').toBe('rgb(13, 111, 108)');
    expect(dark.bright, 'the bright settings accent keeps its documented value').toBe('rgb(85, 201, 189)');
    expect(light.title, 'the light theme paints the settings title with the deep accent').toBe(light.deep);
    expect(dark.title, 'the dark theme paints the settings title with the bright accent').toBe(dark.bright);
    expect(light.title).not.toBe(dark.title);
});
