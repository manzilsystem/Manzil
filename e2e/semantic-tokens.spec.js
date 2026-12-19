const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// الحراس النصية القديمة (tests/semantic-tokens.test.cjs) كانت بتقرأ css/style.css كنص
// وتتأكد إن كل سطح بيرسم من التوكن الكانوني مش من لون مباشر. هنا بنقيس نفس الحاجة في المتصفح:
// التوكن بيتقرأ مرة واحدة بقيمته الموثقة، والسطح الحقيقي بيرسم لونه المحسوب من التوكن،
// والثيمين بيرسموا من نفس التوكن بقيمتين مختلفتين.

const STATE_TOKENS = [
    'state-success', 'state-success-soft', 'state-success-line',
    'state-warning', 'state-warning-soft', 'state-warning-line',
    'state-danger', 'state-danger-soft', 'state-danger-line',
    'state-info', 'state-info-soft', 'state-info-line'
];

// الأسطح اللي الحارس النصي بيثبت إنها بتستهلك التوكن الكانوني بدل لون مباشر.
const CONSUMERS = [
    ['.report-tone-emerald', 'state-success'],
    ['.report-tone-amber', 'state-warning'],
    ['.report-tone-rose', 'state-danger'],
    ['.report-tone-sky', 'state-info'],
    ['.assistant-row.is-good strong', 'state-success'],
    ['.assistant-row.is-bad strong', 'state-danger'],
    ['.assistant-row.is-warn strong', 'state-warning'],
    ['.app-input:user-invalid:not(:focus)', 'state-danger'],
    ['.abdo-home-figure::after', 'state-success'],
    ['.assistant-online-dot', 'state-success'],
    ['.report-index-item.is-ready .report-index-state', 'state-success'],
    ['.report-index-item.is-stale .report-index-state', 'state-warning'],
    ['#settingsModal .settings-owner-stats .is-missing b', 'state-danger'],
    ['#settingsModal .settings-rule-step.is-late .settings-rule-step-icon', 'state-danger'],
    ['#settingsModal .settings-secondary-button.is-danger', 'state-danger']
];

// بيبني عنصر حقيقي مطابق للسلكتور جوه الصفحة (بالسلسلة اللي فوقه) عشان المتصفح يحسب لونه.
async function paint(page, selector, theme) {
    return page.evaluate(({ selector, theme }) => {
        document.documentElement.setAttribute('data-theme', theme);
        const root = document.getElementById('settingsModal') || document.body;
        const parts = selector
            .replace(/\[data-theme="[^"]*"\]\s*/g, '')
            .replace(/::?(?:before|after|hover|focus|active|focus-visible)/g, '')
            .replace(/:user-invalid/g, '')
            .replace(/:is\(([^)]*)\)/g, (_, list) => list.split(',')[0].trim())
            .replace(/:not\([^)]*\)/g, '')
            .trim()
            .split(/\s+/);
        let parent = root;
        let element = null;
        for (const part of parts) {
            element = document.createElement((part.match(/^[a-zA-Z]+/) || ['div'])[0]);
            const id = part.match(/#([\w-]+)/);
            if (id) element.id = id[1];
            for (const cls of part.matchAll(/\.([\w-]+)/g)) element.classList.add(cls[1]);
            for (const attr of part.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) element.setAttribute(attr[1], attr[2] ?? '');
            parent.appendChild(element);
            parent = element;
        }
        if (!element) return null;
        const style = getComputedStyle(element);
        const probe = document.createElement('div');
        document.body.appendChild(probe);
        const token = name => {
            probe.style.color = '';
            probe.style.color = `var(--${name})`;
            return getComputedStyle(probe).color;
        };
        const painted = [style.color, style.backgroundColor, style.borderTopColor, style.borderInlineStartColor, style.outlineColor];
        const result = { painted, shadow: style.boxShadow, tokenColors: {} };
        parent = null;
        probe.remove();
        element.remove();
        return result;
    }, { selector, theme });
}

// نفس القياس بس مع توكن محدد: هل اللون المحسوب للسطح هو لون التوكن؟
async function paintedFrom(page, selector, token, theme) {
    return page.evaluate(({ selector, token, theme }) => {
        document.documentElement.setAttribute('data-theme', theme);
        const root = document.getElementById('settingsModal') || document.body;
        const parts = selector
            .replace(/\[data-theme="[^"]*"\]\s*/g, '')
            .replace(/::?(?:before|after|hover|focus|active|focus-visible)/g, '')
            .replace(/:user-invalid/g, '')
            .replace(/:is\(([^)]*)\)/g, (_, list) => list.split(',')[0].trim())
            .replace(/:not\([^)]*\)/g, '')
            .trim()
            .split(/\s+/);
        let parent = root;
        let element = null;
        for (const part of parts) {
            element = document.createElement((part.match(/^[a-zA-Z]+/) || ['div'])[0]);
            const id = part.match(/#([\w-]+)/);
            if (id) element.id = id[1];
            for (const cls of part.matchAll(/\.([\w-]+)/g)) element.classList.add(cls[1]);
            for (const attr of part.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) element.setAttribute(attr[1], attr[2] ?? '');
            parent.appendChild(element);
            parent = element;
        }
        const style = getComputedStyle(element);
        const probe = document.createElement('div');
        document.body.appendChild(probe);
        probe.style.color = `var(--${token})`;
        const wanted = getComputedStyle(probe).color;
        const wantedBackground = (() => { probe.style.color = ''; probe.style.backgroundColor = `var(--${token})`; return getComputedStyle(probe).backgroundColor; })();
        const result = {
            wanted,
            wantedBackground,
            color: style.color,
            background: style.backgroundColor,
            border: style.borderTopColor,
            shadow: style.boxShadow,
            filter: style.filter,
            matches: [style.color, style.backgroundColor, style.borderTopColor, style.outlineColor, style.borderInlineStartColor].includes(wanted)
                || style.backgroundColor === wantedBackground
                || style.boxShadow.includes(wanted.replace(/^rgb/, 'rgb'))
        };
        probe.remove();
        element.remove();
        return result;
    }, { selector, token, theme });
}

test('both themes define every semantic state token and remap them', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const read = theme => page.evaluate(({ tokens, theme }) => {
        document.documentElement.setAttribute('data-theme', theme);
        const style = getComputedStyle(document.documentElement);
        const out = {};
        tokens.forEach(token => { out[token] = style.getPropertyValue(`--${token}`).trim(); });
        return out;
    }, { tokens: STATE_TOKENS, theme });

    const dark = await read('dark');
    const light = await read('light');
    const missing = STATE_TOKENS.filter(token => !dark[token] || !light[token]);
    expect(missing, `state tokens must resolve in both themes: ${missing.join(', ')}`).toEqual([]);
    const notRemapped = STATE_TOKENS.filter(token => dark[token] === light[token]);
    expect(notRemapped, `the light theme must remap: ${notRemapped.join(', ')}`).toEqual([]);

    // التوكنز لازم تتعرّف في طبقة :root و يعيد الثيم اللايت تعريفها في بلوكه الكانوني.
    const declared = await page.evaluate(tokens => {
        const out = { root: [], light: [] };
        for (const sheet of document.styleSheets) {
            // نفس نطاق الحارس النصي: css/style.css. التوكنز معرّفة كمان في الـcritical CSS
            // المضمّن، فعدّها على مستوى الصفحة بيخفي تراجع في الملف الأساسي.
            if (!(sheet.href || '').includes('/css/style.css')) continue;
            let list; try { list = sheet.cssRules; } catch (e) { continue; }
            const walk = items => { for (const rule of items) { if (rule.cssRules && !rule.style) { walk(rule.cssRules); continue; } if (!rule.selectorText) continue;
                const target = rule.selectorText.trim() === ':root' ? 'root' : (rule.selectorText.trim() === '[data-theme="light"]' ? 'light' : null);
                if (!target) continue;
                tokens.forEach(token => { if (rule.style.getPropertyValue(`--${token}`).trim()) out[target].push(token); }); } };
            walk(list);
        }
        return out;
    }, STATE_TOKENS);
    expect(STATE_TOKENS.filter(token => !declared.root.includes(token)), 'the :root layer must declare every state token').toEqual([]);
    expect(STATE_TOKENS.filter(token => !declared.light.includes(token)), 'the light theme block must remap every state token').toEqual([]);

    // كل توكن حالة لازم يكون مستخدم في قاعدة واحدة على الأقل.
    const used = await page.evaluate(() => {
        const refs = new Set();
        for (const sheet of document.styleSheets) {
            let rules; try { rules = sheet.cssRules; } catch (e) { continue; }
            const walk = list => { for (const rule of list) { if (rule.cssRules && !rule.style) { walk(rule.cssRules); continue; } if (!rule.style) continue; for (const match of rule.cssText.matchAll(/var\((--state-[\w-]+)/g)) refs.add(match[1]); } };
            walk(rules);
        }
        return [...refs];
    });
    const unused = STATE_TOKENS.filter(token => !used.includes(`--${token}`));
    expect(unused, `state tokens no rule uses: ${unused.join(', ')}`).toEqual([]);
});

test('every semantic consumer takes its canonical state token in the parsed CSS', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    // القاعدة بتتأكد إن السطح بياخد التوكن مش لون مباشر. القياس هنا على الـCSSOM اللي المتصفح
    // بناه (تصريح وقع من الـparser مش هيبان)، وعلى كل الأوراق المحمّلة مش css/style.css لوحدها.
    const missing = await page.evaluate(pairs => {
        const rules = [];
        for (const sheet of document.styleSheets) {
            let list; try { list = sheet.cssRules; } catch (e) { continue; }
            const walk = items => { for (const rule of items) { if (rule.cssRules && !rule.style) { walk(rule.cssRules); continue; } if (!rule.selectorText) continue; rules.push({ selector: rule.selectorText, text: rule.cssText }); } };
            walk(list);
        }
        const out = [];
        for (const [selector, token] of pairs) {
            const matched = rules.filter(rule => rule.selector.split(',').map(part => part.trim()).includes(selector));
            if (!matched.length) { out.push(`${selector}: no rule`); continue; }
            if (!matched.some(rule => rule.text.includes(`var(--${token})`))) out.push(`${selector}: no rule takes var(--${token})`);
        }
        return out;
    }, CONSUMERS);
    expect(missing, missing.join('\n')).toEqual([]);
});

test('the four quick actions share the governing surface and paint no hue of their own', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const result = await page.evaluate(() => {
        const selectors = ['.quick-action-income', '.quick-action-expense', '.quick-action-resident', '.quick-action-report'];
        const rules = [];
        for (const sheet of document.styleSheets) {
            let list; try { list = sheet.cssRules; } catch (e) { continue; }
            const walk = items => { for (const rule of items) { if (rule.cssRules && !rule.style) { walk(rule.cssRules); continue; } if (!rule.style || !rule.selectorText) continue; rules.push({ selector: rule.selectorText, cssText: rule.cssText }); } };
            walk(list);
        }
        const own = [];
        selectors.forEach(selector => {
            rules.filter(rule => rule.selector.split(',').map(part => part.trim()).includes(selector)).forEach(rule => {
                const body = rule.cssText.slice(rule.cssText.indexOf('{') + 1);
                if (/(?:^|;)\s*(?:color|background(?:-color)?)\s*:/.test(body)) own.push(rule.selector + ' :: ' + rule.cssText.slice(0, 120));
            });
        });
        return { own };
    });
    expect(result.own, `quick actions must not paint their own colour:\n${result.own.join('\n')}`).toEqual([]);

    for (const [selector, token] of [['.quick-action', 'c-primary-soft'], ['.quick-action i', 'c-primary-ink']]) {
        const painted = await paintedFrom(page, selector, token, 'dark');
        expect(painted.matches, `${selector} must paint var(--${token})`).toBe(true);
    }
});

test('the light theme no longer carries per-selector colour overrides', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const overrides = await page.evaluate(() => {
        const banned = ['.report-tone-emerald', '.report-tone-amber', '.report-tone-rose', '.report-tone-sky',
            '.assistant-row.is-good strong', '.assistant-row.is-bad strong', '.assistant-row.is-warn strong'];
        const found = [];
        for (const sheet of document.styleSheets) {
            let list; try { list = sheet.cssRules; } catch (e) { continue; }
            const walk = items => { for (const rule of items) { if (rule.cssRules && !rule.style) { walk(rule.cssRules); continue; } if (!rule.selectorText) continue;
                if (!rule.selectorText.includes('[data-theme="light"]')) continue;
                banned.forEach(selector => { if (rule.selectorText.includes(selector)) found.push(rule.selectorText); }); } };
            walk(list);
        }
        return found;
    });
    expect(overrides, `the light theme must remap --state-* instead of overriding these selectors:\n${overrides.join('\n')}`).toEqual([]);
});

// لوحات الألوان الكانونية: كل لون بيتعرّف مرة واحدة في طبقة توكنز، وأي سطح بيستهلكه
// لازم ياخده من التوكن مش من اللون المباشر. الجدول ده بديل الحراس النصية اللي كانت بتعدّ
// HEX في الملف؛ القياس هنا على الـCSSOM اللي المتصفح بناه.
const PALETTES = [
    {
        name: 'the settings emerald accent',
        tokens: { 'settings-emerald': '#2ea879' },
        literals: [{ value: '#2ea879', times: 1 }],
        banned: [/rgba\(46,\s*168,\s*121/i],
        consumers: [
            ['#settingsModal .settings-card[data-tone="emerald"]', 'settings-emerald'],
            ['#settingsModal .settings-owner-stats .is-linked b', 'settings-emerald'],
            ['#settingsModal .settings-status', 'settings-emerald']
        ]
    },
    {
        name: 'the theme accents',
        tokens: {
            'theme-accent-dark': 'var(--c-primary)',
            'theme-accent-light': 'var(--c-primary)',
            'theme-accent-ocean': 'var(--c-primary)',
            'theme-accent-amber': 'var(--c-primary)',
            'theme-accent-turquoise': 'var(--c-primary)'
        },
        literals: [],
        banned: [],
        absentSelectors: [
            '[data-theme="emerald"]', '[data-theme="ocean"]', '[data-theme="sand"]', '[data-theme="turquoise"]',
            '#settingsModal .theme-preview-emerald', '#settingsModal .theme-preview-ocean',
            '#settingsModal .theme-preview-sand', '#settingsModal .theme-preview-turquoise',
            '.owner-theme-swatch.theme-preview-emerald', '.owner-theme-swatch.theme-preview-ocean',
            '.owner-theme-swatch.theme-preview-sand', '.owner-theme-swatch.theme-preview-turquoise'
        ],
        consumers: [
            ['[data-theme="dark"]', 'theme-accent-dark'],
            ['[data-theme="light"]', 'theme-accent-light'],
            ['#settingsModal .theme-preview-dark', 'theme-accent-dark'],
            ['#settingsModal .theme-preview-light', 'theme-accent-light']
        ]
    },
    {
        name: 'the assistant accent ink',
        tokens: { 'assistant-ink-on-accent': '#241a10' },
        literals: [{ value: '#241a10', times: 1 }],
        banned: [],
        absentSelectors: ['[data-theme="emerald"]', '[data-theme="ocean"]', '[data-theme="sand"]', '[data-theme="turquoise"]'],
        forbiddenUsage: [/color:\s*var\(--assistant-ink-on-accent\)/],
        consumers: []
    },
    {
        name: 'the dropdown shadow',
        tokens: { 'shadow-dropdown': '0 18px 40px rgba(2, 6, 23, .34)' },
        literals: [],
        banned: [],
        consumers: [['.manager-notifications-menu', 'shadow-dropdown']]
    },
    {
        name: 'the print palette',
        tokens: {
            'print-bg': '#fff', 'print-ink': '#111827', 'print-line': '#cbd5e1', 'print-muted': '#475569',
            'print-success': '#047857', 'print-danger': '#be123c', 'print-info': '#4338ca'
        },
        literals: [],
        banned: [],
        consumers: [],
        printConsumers: [
            ['print-bg', '#fff'], ['print-ink', '#111827'], ['print-line', '#cbd5e1'], ['print-muted', '#475569'],
            ['print-success', '#047857'], ['print-danger', '#be123c'], ['print-info', '#4338ca']
        ]
    },
    {
        name: 'the emerald accent ink',
        tokens: { 'settings-ink-on-accent': '#042d2c' },
        literals: [{ value: '#042d2c', times: 1 }],
        banned: [],
        minUses: { 'settings-ink-on-accent': 5 },
        consumers: []
    },
    {
        name: 'the settings accent family',
        tokens: {
            'settings-accent': '#159e9a',
            'settings-accent-bright': '#55c9bd',
            'settings-gold': '#c9973d',
            'settings-ink': '#071f27',
            'settings-ink-2': '#0b2633',
            'settings-ink-3': '#123b50'
        },
        literals: [{ value: '#159e9a', times: 1 }, { value: '#55c9bd', times: 1 }, { value: '#c9973d', times: 1 }, { value: '#0b2633', times: 1 }, { value: '#123b50', times: 1 }],
        banned: [/rgba\(21,\s*158,\s*154/i, /rgba\(85,\s*201,\s*189/i, /rgba\(201,\s*151,\s*61/i],
        consumers: [
            ['#settingsModal .settings-card[data-tone="teal"]', 'settings-accent'],
            ['#settingsModal .settings-card[data-tone="gold"]', 'settings-gold'],
            ['#settingsModal .settings-brand-preview-dark', 'settings-ink-2'],
            ['#settingsModal .settings-brand-preview-dark', 'settings-ink-3'],
            ['#settingsModal .settings-phone-card', 'settings-ink'],
            ['#settingsModal .settings-phone-card .settings-preview-icon', 'settings-accent-bright']
        ]
    },
    {
        name: 'the settings brand-preview palette',
        tokens: {
            'settings-brand-preview-light-surface': '#f2f7f6',
            'settings-brand-preview-dark-ink': '#e7f3f1',
            'settings-brand-preview-light-ink': '#173b48'
        },
        literals: [
            { value: '#f2f7f6', times: 1 }, { value: '#e7f3f1', times: 1 }, { value: '#173b48', times: 1 }
        ],
        banned: [],
        consumers: [
            ['#settingsModal .settings-brand-preview-light', 'settings-brand-preview-light-surface'],
            ['#settingsModal .settings-brand-preview-card span', 'settings-brand-preview-dark-ink'],
            ['#settingsModal .settings-brand-preview-light span', 'settings-brand-preview-light-ink']
        ]
    },
    {
        name: 'the settings light-ink palette',
        tokens: {
            'settings-ink-topbar': '#f2fbfa',
            'settings-ink-close': '#e8f7f5',
            'settings-ink-hero': '#ecfbf9',
            'settings-ink-hero-kicker': '#bff4ee'
        },
        literals: [
            { value: '#f2fbfa', times: 1 }, { value: '#e8f7f5', times: 1 },
            { value: '#ecfbf9', times: 1 }, { value: '#bff4ee', times: 1 }
        ],
        banned: [],
        consumers: [
            ['#settingsModal .settings-topbar', 'settings-ink-topbar'],
            ['#settingsModal .settings-close-button', 'settings-ink-close'],
            ['#settingsModal .settings-hero', 'settings-ink-hero'],
            ['#settingsModal .settings-hero-kicker', 'settings-ink-hero-kicker']
        ]
    },
    {
        name: 'the settings emerald icon inks',
        tokens: { 'settings-ink-profile-avatar': '#052e2c', 'settings-ink-theme-check': '#032a29' },
        literals: [{ value: '#052e2c', times: 1 }, { value: '#032a29', times: 1 }],
        banned: [],
        consumers: [
            ['#settingsModal .settings-profile-avatar', 'settings-ink-profile-avatar'],
            ['#settingsModal .theme-option.active::after', 'settings-ink-theme-check']
        ]
    },
    {
        name: 'the settings dark-green surface stops',
        tokens: {
            'settings-live-card-end': '#0d3c40',
            'settings-phone-card-end': '#0b2c33',
            'settings-message-bubble-start': '#0f3b3a',
            'settings-message-bubble-end': '#0b2f36'
        },
        literals: [
            { value: '#0d3c40', times: 1 }, { value: '#0b2c33', times: 1 },
            { value: '#0f3b3a', times: 1 }, { value: '#0b2f36', times: 1 }
        ],
        banned: [],
        consumers: [
            ['#settingsModal .settings-live-card', 'settings-live-card-end'],
            ['#settingsModal .settings-phone-card', 'settings-phone-card-end'],
            ['#settingsModal .settings-phone .settings-preview-body', 'settings-message-bubble-start'],
            ['#settingsModal .settings-phone .settings-preview-body', 'settings-message-bubble-end']
        ]
    },
    {
        name: 'the settings veil scale',
        tokens: {
            'settings-veil-4': 'rgba(255, 255, 255, .04)',
            'settings-veil-5': 'rgba(255, 255, 255, .05)',
            'settings-veil-6': 'rgba(255, 255, 255, .06)',
            'settings-veil-8': 'rgba(255, 255, 255, .08)',
            'settings-veil-9': 'rgba(255, 255, 255, .09)',
            'settings-veil-10': 'rgba(255, 255, 255, .1)',
            'settings-veil-12': 'rgba(255, 255, 255, .12)',
            'settings-veil-14': 'rgba(255, 255, 255, .14)',
            'settings-veil-16': 'rgba(255, 255, 255, .16)',
            'settings-veil-18': 'rgba(255, 255, 255, .18)',
            'settings-veil-32': 'rgba(255, 255, 255, .32)'
        },
        literals: [],
        banned: [],
        minUses: {
            'settings-veil-4': 1, 'settings-veil-5': 1, 'settings-veil-6': 1, 'settings-veil-8': 1,
            'settings-veil-9': 1, 'settings-veil-10': 1, 'settings-veil-12': 1, 'settings-veil-14': 1,
            'settings-veil-16': 1, 'settings-veil-18': 1, 'settings-veil-32': 1
        },
        rawLiterals: [/rgba\(255,\s*255,\s*255,/],
        consumers: []
    },
    {
        name: 'the settings muted-ink scale',
        tokens: {
            'settings-muted-ink-58': 'rgba(220, 240, 237, .58)',
            'settings-muted-ink-60': 'rgba(220, 240, 237, .6)',
            'settings-muted-ink-62': 'rgba(220, 240, 237, .62)',
            'settings-muted-ink-72': 'rgba(220, 240, 237, .72)',
            'settings-muted-ink-bright-66': 'rgba(226, 244, 242, .66)',
            'settings-muted-ink-bright-68': 'rgba(233, 247, 246, .68)',
            'settings-muted-ink-bright-70': 'rgba(226, 246, 243, .7)',
            'settings-muted-ink-bright-72': 'rgba(226, 246, 243, .72)'
        },
        literals: [],
        banned: [],
        minUses: {
            'settings-muted-ink-58': 1, 'settings-muted-ink-60': 1, 'settings-muted-ink-62': 1,
            'settings-muted-ink-72': 1, 'settings-muted-ink-bright-66': 1, 'settings-muted-ink-bright-68': 1,
            'settings-muted-ink-bright-70': 1, 'settings-muted-ink-bright-72': 1
        },
        rawLiterals: [/rgba\((220,\s*240,\s*237|226,\s*246,\s*243|226,\s*244,\s*242|233,\s*247,\s*246),/],
        consumers: []
    },
    {
        name: 'the settings bright-gold scale',
        tokens: {
            'settings-gold-bright': '#f0cc7e',
            'settings-gold-veil-10': 'rgba(240, 204, 126, .1)',
            'settings-gold-veil-14': 'rgba(240, 204, 126, .14)',
            'settings-gold-veil-28': 'rgba(240, 204, 126, .28)',
            'settings-gold-veil-35': 'rgba(240, 204, 126, .35)',
            'settings-gold-veil-40': 'rgba(240, 204, 126, .4)'
        },
        literals: [],
        banned: [],
        minUses: {
            'settings-gold-bright': 1, 'settings-gold-veil-10': 1, 'settings-gold-veil-14': 1,
            'settings-gold-veil-28': 1, 'settings-gold-veil-35': 1, 'settings-gold-veil-40': 1
        },
        rawLiterals: [/#f0cc7e|rgba\(240,\s*204,\s*126,/],
        consumers: []
    },
    {
        name: 'the settings danger-veil scale',
        tokens: {
            'settings-danger-veil-8': 'rgba(244, 63, 94, .08)',
            'settings-danger-veil-10': 'rgba(244, 63, 94, .1)',
            'settings-danger-veil-30': 'rgba(244, 63, 94, .3)',
            'settings-danger-veil-50': 'rgba(244, 63, 94, .5)'
        },
        literals: [],
        banned: [],
        minUses: {
            'settings-danger-veil-8': 1, 'settings-danger-veil-10': 1,
            'settings-danger-veil-30': 1, 'settings-danger-veil-50': 1
        },
        rawLiterals: [/rgba\(244,\s*63,\s*94,/],
        consumers: []
    },
    {
        name: 'the settings card-tone accents',
        tokens: {
            'settings-card-sky': '#38a8e0',
            'settings-card-violet': '#8b7cf6',
            'settings-card-amber': '#e0a034',
            'settings-card-rose': '#e06a8b',
            'settings-card-indigo': '#6477e8'
        },
        literals: [
            { value: '#38a8e0', times: 1 }, { value: '#8b7cf6', times: 1 }, { value: '#e0a034', times: 1 },
            { value: '#e06a8b', times: 1 }, { value: '#6477e8', times: 1 }
        ],
        banned: [],
        consumers: [
            ['#settingsModal .settings-card[data-tone="sky"]', 'settings-card-sky'],
            ['#settingsModal .settings-card[data-tone="violet"]', 'settings-card-violet'],
            ['#settingsModal .settings-card[data-tone="amber"]', 'settings-card-amber'],
            ['#settingsModal .settings-card[data-tone="rose"]', 'settings-card-rose'],
            ['#settingsModal .settings-card[data-tone="indigo"]', 'settings-card-indigo']
        ]
    },
    {
        name: 'the settings danger hover ink',
        tokens: { 'settings-danger-hover-ink': '#fda4af' },
        literals: [{ value: '#fda4af', times: 1 }],
        banned: [],
        consumers: [
            ['#settingsModal .settings-secondary-button.is-danger:hover', 'settings-danger-hover-ink']
        ]
    },
    {
        name: 'the settings WhatsApp dot',
        tokens: { 'settings-whatsapp': '#25d366', 'settings-whatsapp-veil-14': 'rgba(37, 211, 102, .14)' },
        literals: [],
        banned: [],
        minUses: { 'settings-whatsapp': 1, 'settings-whatsapp-veil-14': 1 },
        rawLiterals: [/#25d366|rgba\(37,\s*211,\s*102,/],
        consumers: []
    },
    {
        name: 'the settings bright ink',
        tokens: { 'settings-ink-bright': '#eaf7f4' },
        literals: [],
        banned: [],
        minUses: { 'settings-ink-bright': 1 },
        rawLiterals: [/#eaf7f4/],
        consumers: []
    },
    {
        name: 'the manager notification badge',
        tokens: { 'manager-badge-surface': '#e11d48', 'manager-badge-ink': '#fff' },
        literals: [{ value: '#e11d48', times: 1 }],
        banned: [],
        consumers: [
            ['.manager-notifications-badge', 'manager-badge-surface'],
            ['.manager-notifications-badge', 'manager-badge-ink']
        ],
        consumerLiterals: [
            ['.manager-notifications-badge', /#e11d48/],
            ['.manager-notifications-badge', /color:\s*rgb\(255,\s*255,\s*255\)/]
        ]
    },
    {
        name: 'the settings preview-panel inks',
        tokens: {
            'settings-live-head-ink': '#f4fbfa',
            'settings-preview-body-ink': '#e9f7f4',
            'settings-phone-card-line': 'rgba(15, 59, 58, .4)'
        },
        literals: [
            { value: '#f4fbfa', times: 1 }, { value: '#e9f7f4', times: 1 }, { value: 'rgba(15, 59, 58, .4)', times: 1 }
        ],
        banned: [],
        consumers: [
            ['#settingsModal .settings-live-head b', 'settings-live-head-ink'],
            ['#settingsModal .settings-phone-card', 'settings-phone-card-line'],
            ['#settingsModal .settings-phone .settings-preview-body', 'settings-preview-body-ink']
        ],
        consumerLiterals: [
            ['#settingsModal .settings-live-head b', /#f4fbfa/],
            ['#settingsModal .settings-phone-card', /rgba\(15,\s*59,\s*58/],
            ['#settingsModal .settings-phone .settings-preview-body', /#e9f7f4/]
        ]
    },
    {
        name: 'the theme preview palette',
        tokens: {
            'preview-bg-dark': '#12100D',
            'preview-bg-light': '#f3f6fc',
            'preview-muted-dark': '#4a5878',
            'preview-muted-light': '#c7d2e5',
            'preview-card-dark': '#1e293b',
            'preview-card-light': '#cbd5e1'
        },
        literals: [
            // #cbd5e1 is also the print-line token, so the literal count only proves
            // the value lives somewhere in the sheet; the declaration check above is
            // the one that pins --preview-card-light to it.
            { value: '#12100D', times: 1 }, { value: '#f3f6fc', times: 1 }, { value: '#4a5878', times: 1 },
            { value: '#c7d2e5', times: 1 }, { value: '#1e293b', times: 1 }
        ],
        banned: [],
        absentSelectors: [
            '#settingsModal .theme-preview-emerald', '#settingsModal .theme-preview-ocean',
            '#settingsModal .theme-preview-sand', '#settingsModal .theme-preview-turquoise'
        ],
        absentTokens: [
            'preview-bg-emerald', 'preview-bg-ocean', 'preview-bg-sand', 'preview-bg-turquoise',
            'preview-muted-emerald', 'preview-muted-ocean', 'preview-muted-sand', 'preview-muted-turquoise',
            'preview-card-emerald', 'preview-card-ocean', 'preview-card-sand', 'preview-card-turquoise'
        ],
        consumers: [
            ['#settingsModal .theme-preview-dark', 'preview-bg-dark'],
            ['#settingsModal .theme-preview-dark', 'preview-muted-dark'],
            ['#settingsModal .theme-preview-light', 'preview-bg-light'],
            ['#settingsModal .theme-preview-light', 'preview-muted-light']
        ],
        consumerPatterns: [
            ['#settingsModal .theme-preview', /var\(--preview-bg,\s*var\(--preview-bg-dark\)\)/],
            ['#settingsModal .theme-preview i', /var\(--preview-muted,\s*var\(--preview-muted-dark\)\)/]
        ]
    },
    {
        name: 'the settings white ink',
        tokens: { 'settings-ink-white': '#fff' },
        literals: [],
        banned: [],
        minUses: { 'settings-ink-white': 6 },
        consumers: [],
        consumerPatterns: [
            ['#settingsModal .settings-brand-copy strong', /color:\s*var\(--settings-ink-white\)/],
            ['#settingsModal .settings-topbar-title h3', /color:\s*var\(--settings-ink-white\)/],
            ['#settingsModal .settings-hero-copy h4', /color:\s*var\(--settings-ink-white\)/],
            ['#settingsModal .settings-hero-stats b', /color:\s*var\(--settings-ink-white\)/],
            ['#settingsModal .settings-live-name', /color:\s*var\(--settings-ink-white\)/],
            ['#settingsModal .settings-live-stats b', /color:\s*var\(--settings-ink-white\)/]
        ],
        consumerLiterals: [
            ['#settingsModal .settings-brand-copy strong', /color:\s*rgb\(255,\s*255,\s*255\)/],
            ['#settingsModal .settings-topbar-title h3', /color:\s*rgb\(255,\s*255,\s*255\)/],
            ['#settingsModal .settings-hero-copy h4', /color:\s*rgb\(255,\s*255,\s*255\)/],
            ['#settingsModal .settings-hero-stats b', /color:\s*rgb\(255,\s*255,\s*255\)/],
            ['#settingsModal .settings-live-name', /color:\s*rgb\(255,\s*255,\s*255\)/],
            ['#settingsModal .settings-live-stats b', /color:\s*rgb\(255,\s*255,\s*255\)/]
        ]
    },
    {
        name: 'the settings payment-toggle thumb surface',
        tokens: { 'settings-payment-toggle-thumb-surface': '#fff' },
        literals: [],
        banned: [],
        consumers: [],
        consumerPatterns: [
            ['#settingsModal .settings-payment-toggle input[type="checkbox"]::after', /background:\s*var\(--settings-payment-toggle-thumb-surface\)/]
        ],
        consumerLiterals: [
            ['#settingsModal .settings-payment-toggle input[type="checkbox"]::after', /background:\s*rgb\(255,\s*255,\s*255\)/]
        ]
    },
    {
        name: 'the settings shadow tint',
        tokens: { 'settings-shadow-black-28': 'rgba(0, 0, 0, .28)' },
        literals: [{ value: 'rgba(0, 0, 0, .28)', times: 1 }],
        banned: [],
        consumers: [],
        consumerPatterns: [
            ['#settingsModal .settings-brand-mark', /box-shadow:\s*0 6px 18px\s+var\(--settings-shadow-black-28\)/],
            ['#settingsModal .settings-payment-toggle input[type="checkbox"]::after', /box-shadow:\s*0 2px 6px\s+var\(--settings-shadow-black-28\)/]
        ],
        consumerLiterals: [
            ['#settingsModal .settings-brand-mark', /rgba\(0,\s*0,\s*0,\s*\.28\)/],
            ['#settingsModal .settings-payment-toggle input[type="checkbox"]::after', /rgba\(0,\s*0,\s*0,\s*\.28\)/]
        ]
    },
    {
        name: 'the indigo accent palette',
        tokens: {
            'indigo-bright': 'var(--c-primary-ink)',
            'indigo-soft': 'var(--c-primary-soft)',
            'indigo-line': 'var(--c-primary-line)',
            'indigo-tint-22': 'color-mix(in srgb, var(--c-primary) 22%, transparent)',
            'indigo-tint-32': 'color-mix(in srgb, var(--c-primary) 32%, transparent)',
            'indigo-link': 'var(--c-primary-ink)'
        },
        literals: [],
        banned: [],
        consumers: [
            ['.report-tone-indigo', 'indigo-bright'],
            ['.report-tone-indigo', 'indigo-soft'],
            ['.report-tone-indigo', 'indigo-line'],
            ['.guide-step-number', 'indigo-link'],
            ['.guide-step-number', 'indigo-tint-22'],
            ['#appCopyright a', 'indigo-link']
        ],
        consumerLiterals: [
            ['.report-tone-indigo', /#[0-9a-fA-F]{6}/],
            ['.guide-step-number', /#[0-9a-fA-F]{6}/]
        ]
    },
    {
        name: 'the report primary-action palette',
        tokens: {
            'report-primary-solid': '#0B3FB8',
            'report-primary-solid-hover': '#09339A',
            'report-primary-ink': '#fff',
            'report-primary-shadow': 'rgba(11, 63, 184, .22)'
        },
        literals: [{ value: 'rgba(11, 63, 184, .22)', times: 1 }],
        banned: [],
        consumers: [],
        consumerPatterns: [
            ['.report-action-primary', /background:\s*var\(--report-primary-solid\)/],
            ['.report-action-primary', /border-color:\s*var\(--report-primary-solid\)/],
            ['.report-action-primary', /color:\s*var\(--report-primary-ink\)/],
            ['.report-action-primary', /box-shadow:\s*0 8px 20px var\(--report-primary-shadow\)/],
            ['.report-action-primary:hover:not(:disabled)', /background:\s*var\(--report-primary-solid-hover\)/],
            ['.report-action-primary:hover:not(:disabled)', /border-color:\s*var\(--report-primary-solid-hover\)/]
        ],
        consumerLiterals: [
            ['.report-action-primary', /rgb\(5,\s*150,\s*105\)|color:\s*rgb\(255,\s*255,\s*255\)/],
            ['.report-action-primary:hover:not(:disabled)', /#10b981/]
        ]
    },
    {
        name: 'the assistant bubble and send-button inks',
        tokens: { 'assistant-ink-on-accent-default': '#fff', 'assistant-border-shade': '#000' },
        literals: [{ value: '#000', times: 1 }, { value: '#06251c', times: 0 }],
        banned: [],
        absentSelectors: [
            '[data-theme="emerald"]', '[data-theme="ocean"]', '[data-theme="sand"]', '[data-theme="turquoise"]'
        ],
        absentTokens: ['assistant-ink-on-accent-emerald'],
        consumers: [],
        consumerPatterns: [
            ['.assistant-msg.is-user .assistant-bubble', /color:\s*var\(--assistant-ink-on-accent-default\)/],
            ['.assistant-msg.is-user .assistant-bubble', /color-mix\(in srgb, var\(--accent-color\) 70%, var\(--assistant-border-shade\)\)/],
            ['.assistant-send-button', /color:\s*var\(--assistant-ink-on-accent-default\)/],
            ['.assistant-send-button', /color-mix\(in srgb, var\(--accent-color\) 60%, var\(--assistant-border-shade\)\)/]
        ],
        consumerLiterals: [
            ['.assistant-msg.is-user .assistant-bubble', /color:\s*rgb\(255,\s*255,\s*255\)/],
            ['.assistant-send-button', /color:\s*rgb\(255,\s*255,\s*255\)/]
        ]
    },
    {
        name: 'the header brand mark frame',
        tokens: {},
        literals: [
            { value: 'rgba(15, 23, 42, .12)', times: 0 },
            { value: '#f8fbfd', times: 0 },
            { value: 'rgba(2, 20, 35, .12)', times: 0 }
        ],
        banned: [],
        consumers: [],
        consumerPatterns: [
            // المتصفح بيسلسل background:transparent كـnone وborder:0 كـ0px،
            // فالفحص على التسلسل اللي بيتحسب فعلًا مش على نص الملف.
            ['.header-brand-mark', /background:\s*none/],
            ['.header-brand-mark', /border:\s*0px/],
            ['.header-brand-mark', /box-shadow:\s*none/]
        ],
        consumerLiterals: [
            ['.header-brand-mark', /rgb\(248,\s*251,\s*253\)|rgba\(15,\s*23,\s*42|rgba\(2,\s*20,\s*35/]
        ]
    },
    {
        name: 'the remaining accent-surface inks',
        tokens: { 'accent-surface-ink': '#fff' },
        literals: [],
        banned: [],
        absentSelectors: ['[data-theme="sand"]'],
        absentTokens: ['accent-surface-ink-sand'],
        consumers: [],
        consumerPatterns: [
            ['.settings-modal-header', /color:\s*var\(--accent-surface-ink\)/],
            ['.settings-save-button', /color:\s*var\(--accent-surface-ink\)/],
            ['.report-index-item:hover', /var\(--text-main\)/],
            ['.report-index-item:hover', /var\(--bg-input\)/]
        ],
        consumerLiterals: [
            ['.settings-modal-header', /rgb\(255,\s*255,\s*255\)/],
            ['.settings-save-button', /rgb\(255,\s*255,\s*255\)/],
            ['.report-index-item:hover', /rgba\(2,\s*8,\s*23/]
        ]
    },
    {
        name: 'the pin-lock shell',
        sheet: 'login.css',
        tokens: {},
        literals: [{ value: '#111827', times: 0 }],
        banned: [/!important/],
        singleRules: ['#pinLockModal .auth-shell'],
        consumers: [],
        consumerPatterns: [
            ['#pinLockModal .auth-shell', /min-height:\s*100dvh/],
            ['#pinLockModal .auth-shell', /overflow:\s*hidden/],
            ['#pinLockModal .auth-shell', /background-image:\s*url\(["']?\.\.\/icons\/auth-bg-dark\.webp["']?\)/]
        ]
    },
    {
        name: 'the light settings surface palette',
        tokens: {
            'settings-light-shell': '#f7fbfa',
            'settings-light-sidebar': '#f3f9f8',
            'settings-light-surface': '#ffffff',
            'settings-light-line': '#dfe9e8',
            'settings-light-ink': '#0e3a44',
            'settings-light-shadow': 'rgba(15, 55, 65, .05)'
        },
        literals: [],
        banned: [],
        rawRegion: {
            start: '/* ---------- Light theme polish ---------- */',
            end: '/* ---------- Responsive ---------- */',
            ban: [/#[0-9a-f]{3,8}\b/i, /rgba?\(/],
            require: [
                'settings-light-shell', 'settings-light-sidebar', 'settings-light-surface',
                'settings-light-line', 'settings-light-ink', 'settings-light-shadow'
            ]
        },
        consumers: []
    },
    {
        name: 'the remaining semantic literals',
        tokens: {},
        literals: [],
        banned: [],
        consumers: [],
        consumerPatterns: [
            ['.assistant-online-dot', /box-shadow:\s*0 0 0 3px color-mix\(in srgb, var\(--state-success\) 22%, transparent\)/],
            ['.app-input:user-invalid:not(:focus)', /box-shadow:\s*0 0 0 1px color-mix\(in srgb, var\(--state-danger\) 18%, transparent\)/]
        ],
        consumerLiterals: [
            ['.assistant-online-dot', /rgb\(52,\s*211,\s*153\)/],
            ['.app-input:user-invalid:not(:focus)', /rgba\(251,\s*113,\s*133/]
        ]
    },
];

for (const palette of PALETTES) {
    test(`${palette.name} resolves from one canonical token`, async ({ page }) => {
        await loadShell(page, { loadReports: false });
        const measured = await page.evaluate(async ({ names, sheetName }) => {
            const tokens = {};
            const texts = [];
            const rules = [];
            for (const sheet of document.styleSheets) {
                if (!(sheet.href || '').includes(`/css/${sheetName}`)) continue;
                let list; try { list = sheet.cssRules; } catch (e) { continue; }
                const walk = (items, nested) => { for (const rule of items) { if (rule.cssRules && !rule.style) { walk(rule.cssRules, true); continue; } texts.push(rule.cssText); if (!rule.selectorText) continue; rules.push({ selector: rule.selectorText, text: rule.cssText, nested: Boolean(nested) });
                    for (const name of names) { const value = rule.style.getPropertyValue(`--${name}`).trim(); if (value) (tokens[name] = tokens[name] || []).push(value); } } };
                walk(list, false);
            }
            const printRules = [];
            for (const sheet of document.styleSheets) {
                if (!(sheet.href || '').includes(`/css/${sheetName}`)) continue;
                let list; try { list = sheet.cssRules; } catch (e) { continue; }
                for (const rule of list) {
                    if (!rule.media || !rule.cssRules) continue;
                    if (!String(rule.conditionText || rule.media.mediaText || '').includes('print')) continue;
                    for (const inner of rule.cssRules) printRules.push(inner.cssText);
                }
            }
            const bareTexts = texts.map(text => text.replace(/--[\w-]+\s*:[^;]*;?/g, ''));
            // الـCSSOM بيطبّع الألوان (#fff -> rgb(255, 255, 255))، فعدّ اللون المباشر
            // لازم يتقرأ من نص الورقة نفسها اللي الصفحة حمّلتها، زي ما الحارس النصي كان بيعمل.
            let rawText = '';
            try { rawText = await (await fetch(`/css/${sheetName}`)).text(); } catch (e) { rawText = ''; }
            const source = rawText || texts.join('\n');
            return { tokens, text: texts.join('\n'), bareText: bareTexts.join('\n'), rawText: source, rules, printText: printRules.join('\n') };
        }, { names: Object.keys(palette.tokens), sheetName: palette.sheet || 'style.css' });

        const problems = [];
        for (const [name, expected] of Object.entries(palette.tokens)) {
            const declared = measured.tokens[name] || [];
            if (declared.length !== 1) problems.push(`--${name}: parsed ${declared.length} times (must be exactly 1)`);
            else if (declared[0] !== expected) problems.push(`--${name}: "${declared[0]}" instead of "${expected}"`);
        }
        for (const literal of palette.literals) {
            const found = (measured.rawText.match(new RegExp(literal.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')) || []).length;
            if (found !== literal.times) problems.push(`${literal.value} appears ${found} times, must be ${literal.times}`);
        }
        for (const banned of palette.banned) {
            if (banned.test(measured.text)) problems.push(`${banned} must not appear in the sheet`);
        }
        for (const [token, minimum] of Object.entries(palette.minUses || {})) {
            const uses = (measured.text.match(new RegExp(`var\\(--${token}\\)`, 'g')) || []).length;
            if (uses < minimum) problems.push(`--${token} is used ${uses} times, must be at least ${minimum}`);
        }
        for (const [token, literal] of palette.printConsumers || []) {
            if (!measured.printText.includes(`var(--${token})`)) problems.push(`the print block must consume var(--${token})`);
            if (measured.printText.includes(literal)) problems.push(`the print block must not keep the raw ${literal} literal`);
        }
        for (const pattern of palette.rawLiterals || []) {
            const bareSource = measured.rawText.replace(/--[\w-]+\s*:[^;]*;?/g, '');
            if (pattern.test(bareSource)) problems.push(`${pattern} must not appear outside its token definition`);
        }
        if (palette.rawRegion) {
            const { start: from, end: to, ban = [], require: required = [] } = palette.rawRegion;
            const fromAt = measured.rawText.indexOf(from);
            const toAt = measured.rawText.indexOf(to);
            if (fromAt === -1 || toAt <= fromAt) problems.push(`the "${from}" section must exist`);
            else {
                // شيل تعريفات الخصائص المخصصة الأول، زي ما الحارس النصي كان بيعمل،
                // عشان اللون مسموح يفضل جوّه تعريف التوكن بس.
                const region = measured.rawText.slice(fromAt + from.length, toAt).replace(/--[\w-]+\s*:[^;]*;?/g, '');
                for (const pattern of ban) if (pattern.test(region)) problems.push(`${pattern} must not appear in the "${from}" section`);
                for (const name of required) if (!region.includes(`var(--${name})`)) problems.push(`the "${from}" section must consume var(--${name})`);
            }
        }
        for (const selector of palette.singleRules || []) {
            // الحارس النصي كان بيعدّ التصريح على مستوى الملف، فقواعد جوه @media مش بتتحسب.
            const count = measured.rules.filter(rule => !rule.nested && rule.selector.split(',').map(part => part.trim()).includes(selector)).length;
            if (count !== 1) problems.push(`${selector}: declared ${count} times (must be exactly 1)`);
        }
        for (const [selector, pattern] of palette.consumerPatterns || []) {
            const matched = measured.rules.filter(rule => rule.selector.split(',').map(part => part.trim()).includes(selector));
            if (!matched.length) problems.push(`${selector}: no rule`);
            else if (!matched.some(rule => pattern.test(rule.text))) problems.push(`${selector}: no rule matches ${pattern}`);
        }
        for (const [selector, pattern] of palette.consumerLiterals || []) {
            const matched = measured.rules.filter(rule => rule.selector.split(',').map(part => part.trim()).includes(selector));
            if (matched.some(rule => pattern.test(rule.text))) problems.push(`${selector}: must not keep ${pattern}`);
        }
        for (const name of palette.absentTokens || []) {
            if (measured.text.includes(`--${name}`)) problems.push(`--${name}: the retired token must not be declared or used`);
        }
        for (const selector of palette.absentSelectors || []) {
            if (measured.rules.some(rule => rule.selector.split(',').map(part => part.trim()).includes(selector))) {
                problems.push(`${selector}: the retired rule must not exist`);
            }
        }
        for (const pattern of palette.forbiddenUsage || []) {
            if (pattern.test(measured.text)) problems.push(`${pattern} must not appear in any rule`);
        }
        for (const [selector, token] of palette.consumers) {
            const matched = measured.rules.filter(rule => rule.selector.split(',').map(part => part.trim()).includes(selector));
            if (!matched.length) problems.push(`${selector}: no rule`);
            else if (!matched.some(rule => rule.text.includes(`var(--${token})`))) problems.push(`${selector}: no rule takes var(--${token})`);
        }
        expect(problems, problems.join('\n')).toEqual([]);
    });
}

test('the report primary action keeps AA contrast for its white label, resting and on hover', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        if (typeof renderAll === 'function') renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30_000 }).catch(() => {});
    await page.evaluate(() => {
        const nav = document.querySelector('[data-report-nav="apartments"]');
        if (nav) nav.click();
    });
    await page.waitForTimeout(1200);

    const measure = theme => page.evaluate(theme => {
        document.documentElement.setAttribute('data-theme', theme);
        const button = document.querySelector('.report-action-primary');
        if (!button) return null;
        const parse = value => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        const luminance = rgb => {
            const [r, g, b] = rgb.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a, b) => {
            const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
            return (light + 0.05) / (dark + 0.05);
        };
        const resting = getComputedStyle(button);
        const ink = parse(resting.color);
        const background = parse(resting.backgroundColor);
        let hoverBackground = null;
        for (const sheet of document.styleSheets) {
            let list; try { list = sheet.cssRules; } catch (e) { continue; }
            const walk = items => { for (const rule of items) { if (rule.cssRules && !rule.style) { walk(rule.cssRules); continue; } if (!rule.selectorText || !rule.selectorText.includes('.report-action-primary')) continue;
                const value = rule.style.getPropertyValue('background-color') || rule.style.getPropertyValue('background');
                if (rule.selectorText.includes('hover') && value) hoverBackground = value.trim(); } };
            walk(list);
        }
        const probe = document.createElement('button');
        button.parentElement.appendChild(probe);
        probe.style.backgroundColor = hoverBackground || '';
        const hover = parse(getComputedStyle(probe).backgroundColor);
        probe.remove();
        return { theme, resting: ratio(background, ink), hover: hover.length === 3 ? ratio(hover, ink) : null, hoverBackground };
    }, theme);

    for (const theme of ['dark', 'light']) {
        const result = await measure(theme);
        expect(result, `a primary report action must be on screen (${theme})`).not.toBeNull();
        expect(result.resting, `resting contrast in ${theme} is ${result.resting && result.resting.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
        if (result.hover !== null) {
            expect(result.hover, `hover contrast in ${theme} is ${result.hover.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
        }
    }
});

// لوحة صورة الإيصال مش CSS: الدالة بترسم على canvas. الفحص هنا بيشغّل الدالة الحقيقية
// بـcontext وهمي بيسجّل كل لون بتحطه، وبيتأكد إن كل لون خارج من البالِت المعلن.
test('the receipt image canvas paints only its documented palette', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const result = await page.evaluate(() => {
        const palette = RECEIPT_IMAGE_PALETTE;
        const documented = {
            surface: '#ffffff',
            accentInk: '#ffffff',
            ink: '#16221d',
            headerMid: '#0a6b4f',
            headerDeep: '#044e39',
            headerMutedInk: '#bfe3d5',
            pillSurface: '#e8f5ef',
            muted: '#8aa097',
            faint: '#5d6f68',
            source: '#a9b5b0',
            hairline: '#e3eae7',
            cardLine: '#e5efeb'
        };
        const problems = [];
        for (const [name, value] of Object.entries(documented)) {
            if (palette[name] !== value) problems.push(`RECEIPT_IMAGE_PALETTE.${name}: "${palette[name]}" instead of "${value}"`);
        }
        if (Object.keys(palette).length !== Object.keys(documented).length) {
            problems.push(`the palette must carry exactly ${Object.keys(documented).length} colours, it carries ${Object.keys(palette).length}`);
        }
        if (!Object.isFrozen(palette)) problems.push('RECEIPT_IMAGE_PALETTE must stay frozen');

        const colors = [];
        const stops = [];
        const target = {
            measureText: () => ({ width: 10 }),
            createLinearGradient: () => ({ __gradient: true, addColorStop: (_at, color) => stops.push(color) }),
            createPattern: () => ({}),
            canvas: { width: 1080, height: 2000 }
        };
        const stub = new Proxy(target, {
            get: (t, prop) => {
                if (prop === 'fillStyle' || prop === 'strokeStyle') return t[`_${prop}`];
                if (prop in t) return t[prop];
                return () => {};
            },
            set: (t, prop, value) => {
                if (prop === 'fillStyle' || prop === 'strokeStyle') {
                    if (typeof value === 'string') colors.push(value);
                    else if (value && value.__gradient) colors.push('__gradient__');
                }
                t[`_${prop}`] = value;
                return true;
            }
        });

        const receipt = {
            reference: 'R-2026-1',
            totalAmount: 1250,
            payments: [{ amount: 1250, month: '2026-01', purpose: 'rent', cashbox: 'main' }]
        };
        const resident = { name: 'أحمد', apartmentNumber: '3' };
        const plan = buildReceiptImagePlan(receipt, resident);
        paintReceiptImage(plan, stub, true);

        const allowed = new Set(Object.values(documented));
        const stray = [...new Set(colors.filter(color => color !== '__gradient__' && !allowed.has(color)))];
        const strayStops = [...new Set(stops.filter(color => !allowed.has(color)))];
        if (!colors.length) problems.push('the canvas must paint something');
        if (stray.length) problems.push(`colours outside the palette: ${stray.join(', ')}`);
        if (strayStops.length) problems.push(`gradient stops outside the palette: ${strayStops.join(', ')}`);
        return { problems, painted: new Set(colors).size, used: Object.keys(documented).filter(name => colors.includes(documented[name])).length };
    });
    expect(result.problems, result.problems.join('\n')).toEqual([]);
    // كل لون في البالِت لازم يكون مستخدم فعلًا في الرسم.
    expect(result.used, `only ${result.used} of 12 palette colours are painted`).toBe(12);
});

// مستند الإيصال HTML مولّد جوه js/access.js. الفحص هنا بيشغّل الدالة الحقيقية
// وبيقيس المستند اللي طلع منها، مش نص الكود.
test('the generated receipt document carries its palette as tokens', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const result = await page.evaluate(() => {
        const documented = {
            'receipt-doc-canvas': '#f1f5f9',
            'receipt-doc-ink': '#0f172a',
            'receipt-doc-surface': '#fff',
            'receipt-doc-accent-ink': '#fff',
            'receipt-doc-line': '#cbd5e1',
            'receipt-doc-rule': '#334155',
            'receipt-doc-muted': '#475569',
            'receipt-doc-hairline': '#e2e8f0',
            'receipt-doc-faint': '#64748b',
            'receipt-doc-head-surface': '#f8fafc',
            'receipt-doc-total-surface': '#ecfdf5',
            'receipt-doc-total-ink': '#065f46',
            'receipt-doc-accent': '#4f46e5'
        };
        const problems = [];
        const receipt = {
            reference: 'R-2026-1',
            totalAmount: 1250,
            payments: [{ amount: 1250, month: '2026-01', purpose: 'rent', cashbox: 'main' }]
        };
        const resident = { name: 'أحمد', apartmentNumber: '3' };
        const html = buildReceiptDocument(receipt, resident, 'owner');
        if (typeof html !== 'string' || !html.length) { problems.push('the receipt document must be produced'); return { problems }; }

        const doc = new DOMParser().parseFromString(html, 'text/html');
        const style = [...doc.querySelectorAll('style')].map(node => node.textContent).join('\n');
        if (!style) { problems.push('the receipt document must carry its inline style'); return { problems }; }

        const rootMatch = style.match(/:root\s*\{([^}]*)\}/);
        if (!rootMatch) { problems.push('the receipt document must declare a :root token block'); return { problems }; }
        const rootBlock = rootMatch[1];
        const rules = style.replace(rootMatch[0], '');

        for (const [name, value] of Object.entries(documented)) {
            const declaration = `--${name}: ${value};`;
            const declared = rootBlock.split(declaration).length - 1;
            if (declared !== 1) problems.push(`${declaration} must be declared exactly once in the token block (found ${declared})`);
            if (!rules.includes(`var(--${name})`)) problems.push(`the receipt rules must consume var(--${name})`);
        }
        if (/#[0-9a-fA-F]{3,8}\b/.test(rules)) problems.push('the receipt rules must not keep a raw hex colour');
        if (/rgba?\(/.test(rules)) problems.push('the receipt rules must not keep a raw rgb()/rgba() colour');
        const hexCount = (rootBlock.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length;
        if (hexCount !== Object.keys(documented).length) problems.push(`the token block must carry ${Object.keys(documented).length} colours, it carries ${hexCount}`);
        if (!doc.body || !doc.body.textContent.trim().length) problems.push('the receipt document must render its content');
        return { problems };
    });
    expect(result.problems, result.problems.join('\n')).toEqual([]);
});

// شل الـPDF المشترك بتبني HTML بنصوص. الفحص هنا بيشغّل البيلدرز الحقيقية
// وبيتأكد إن كل لون طلع في الناتج هو لون من البالِت المعلن.
test('the report PDF shell builds only palette colours', async ({ page }) => {
    await loadShell(page, { loadReports: true });
    const result = await page.evaluate(() => {
        const documented = {
            ink: '#111827',
            surface: '#fff',
            rule: '#334155',
            line: '#cbd5e1',
            hairline: '#e2e8f0',
            muted: '#475569',
            faint: '#64748b'
        };
        const problems = [];
        const palette = REPORT_PDF_PALETTE;
        for (const [name, value] of Object.entries(documented)) {
            if (palette[name] !== value) problems.push(`REPORT_PDF_PALETTE.${name}: "${palette[name]}" instead of "${value}"`);
        }
        if (Object.keys(palette).length !== Object.keys(documented).length) problems.push('the palette must carry exactly seven colours');
        if (!Object.isFrozen(palette)) problems.push('REPORT_PDF_PALETTE must stay frozen');

        const parts = [
            reportPdfDocumentOpen(),
            reportPdfHeader(['شهر'], ['مبنى']),
            reportPdfFooter('2026-01'),
            reportPdfEmptyRow(['أ', 'ب'], 'لا بيانات'),
            statementPdfCell('1'),
            statementPdfHeadCell('البند')
        ];
        const html = parts.join('');
        if (!html.length) { problems.push('the PDF shell must produce markup'); return { problems }; }
        const allowed = new Set(Object.values(documented));
        const colours = new Set();
        for (const match of html.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) colours.add(match[0].toLowerCase());
        for (const match of html.matchAll(/rgba?\([^)]*\)/g)) colours.add(match[0].replace(/\s+/g, ''));
        const stray = [...colours].filter(colour => !allowed.has(colour) && !allowed.has(colour.replace(/\s+/g, '')));
        if (stray.length) problems.push(`colours outside the palette: ${stray.join(', ')}`);
        const used = Object.values(documented).filter(value => html.includes(value)).length;
        if (used < 4) problems.push(`only ${used} of 7 palette colours are used by the shell`);
        return { problems };
    });
    expect(result.problems, result.problems.join('\n')).toEqual([]);
});

// لون شريط المتصفح (theme-color) مصدره خريطة واحدة في state.js. الفحص هنا بيشغّل
// الـapplier الحقيقية على الثيمين ويقيس اللي اتحط فعلًا على الصفحة.
test('applying a theme paints its colour into the browser theme-color meta', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const result = await page.evaluate(() => {
        const documented = { dark: '#0b1020', light: '#f3f6fc' };
        const problems = [];
        const map = MANZIL_THEME_COLORS;
        for (const [theme, value] of Object.entries(documented)) {
            if (map[theme] !== value) problems.push(`MANZIL_THEME_COLORS.${theme}: "${map[theme]}" instead of "${value}"`);
        }
        if (Object.keys(map).length !== 2) problems.push('the theme map must carry exactly two themes');
        const meta = document.querySelector('meta[name="theme-color"]');
        if (!meta) { problems.push('the page must carry a theme-color meta'); return { problems }; }
        for (const theme of Object.keys(documented)) {
            applyThemeToDocument(theme);
            const painted = (document.querySelector('meta[name="theme-color"]') || { content: '' }).content;
            if (String(painted).toLowerCase() !== documented[theme].toLowerCase()) {
                problems.push(`applying ${theme} painted "${painted}" instead of "${documented[theme]}"`);
            }
            if (document.documentElement.getAttribute('data-theme') !== theme) {
                problems.push(`applying ${theme} must set data-theme on the document`);
            }
        }
        applyThemeToDocument('dark');
        return { problems };
    });
    expect(result.problems, result.problems.join('\n')).toEqual([]);
});

// PDF الإقفال الشهري بيتبني من تقرير. الفحص هنا بيشغّل البيلدر الحقيقي على تقرير
// مصطنع ويتأكد إن كل لون في الناتج من البالِتين المشتركين.
test('the monthly close PDF builds only palette colours', async ({ page }) => {
    await loadShell(page, { loadReports: true });
    const result = await page.evaluate(() => {
        const documented = { reconciled: '#047857', discrepancy: '#b91c1c' };
        const problems = [];
        const palette = MONTHLY_CLOSE_PDF_PALETTE;
        for (const [name, value] of Object.entries(documented)) {
            if (palette[name] !== value) problems.push(`MONTHLY_CLOSE_PDF_PALETTE.${name}: "${palette[name]}" instead of "${value}"`);
        }
        if (Object.keys(palette).length !== 2) problems.push('the monthly close palette must carry exactly two tones');
        if (!Object.isFrozen(palette)) problems.push('MONTHLY_CLOSE_PDF_PALETTE must stay frozen');

        const account = { opening_balance: 100, income: 50, expenses: 20, transfers_in: 5, transfers_out: 5, closing_balance: 130 };
        const accounts = {};
        for (const entry of monthlyCloseAccounts) accounts[entry.code] = { ...account };
        const report = {
            month: '2026-01',
            time_zone: 'Africa/Cairo',
            totals: { opening_balance: 100, income: 50, expenses: 20, net_movement: 30, closing_balance: 130 },
            accounts
        };
        const html = renderMonthlyClosePdfHtml(report);
        if (typeof html !== 'string' || !html.length) { problems.push('the monthly close PDF must produce markup'); return { problems }; }
        const allowed = new Set([...Object.values(documented), ...Object.values(REPORT_PDF_PALETTE)]);
        const colours = new Set();
        for (const match of html.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) colours.add(match[0].toLowerCase());
        const stray = [...colours].filter(colour => !allowed.has(colour));
        if (stray.length) problems.push(`colours outside the palettes: ${stray.join(', ')}`);
        const sharedUsed = Object.values(REPORT_PDF_PALETTE).filter(value => html.includes(value)).length;
        if (sharedUsed < 3) problems.push(`only ${sharedUsed} of the shared PDF colours are used`);
        return { problems };
    });
    expect(result.problems, result.problems.join('\n')).toEqual([]);
});

// لوحة شاشة الدخول عايشة في css/login.css: كل ألوانها توكنز على #pinLockModal،
// وكل توكن مستخدم في قاعدة، والثيم الفاتح بيعيد تعريف كل واحد فيهم.
test('the sign-in palette lives in one token layer and the light theme remaps it', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    const result = await page.evaluate(() => {
        const problems = [];
        const rules = [];
        for (const sheet of document.styleSheets) {
            if (!(sheet.href || '').includes('/css/login.css')) continue;
            let list; try { list = sheet.cssRules; } catch (e) { continue; }
            const walk = items => { for (const rule of items) { if (rule.cssRules && !rule.style) { walk(rule.cssRules); continue; } if (!rule.selectorText) continue; rules.push({ selector: rule.selectorText.trim(), style: rule.style, text: rule.cssText }); } };
            walk(list);
        }
        if (!rules.length) { problems.push('the sign-in stylesheet must load'); return { problems }; }

        const layer = rules.find(rule => rule.selector === '#pinLockModal');
        if (!layer) { problems.push('expected a #pinLockModal token layer'); return { problems }; }
        const tokens = [];
        const nonColours = [];
        for (let index = 0; index < layer.style.length; index += 1) {
            const name = layer.style[index];
            if (!name.startsWith('--auth-')) continue;
            const value = layer.style.getPropertyValue(name).trim();
            if (/^(#|rgba?\()/i.test(value)) tokens.push({ name, value });
            else nonColours.push(`${name}: ${value}`);
        }
        // الطبقة فيها كمان توكنز قياسات (--auth-gutter وغيره)، فالمهم إن عدد ألوانها
        // يفضل ثابت: ١٨ لون. لو لون اتحوّل لقياس أو اتشال، العدد بيقل والحارس بيمسك.
        if (nonColours.length && tokens.length !== 18) problems.push(`the sign-in palette must carry 18 colours, it carries ${tokens.length}`);
        if (tokens.length !== 18) problems.push(`the sign-in palette must carry 18 colours, it carries ${tokens.length}`);

        const sheetText = rules.map(rule => rule.text).join('\n');
        for (const { name, value } of tokens) {
            if (!sheetText.includes(`var(${name})`)) problems.push(`the sign-in rules must consume var(${name})`);
            if (!/^(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))$/.test(value)) problems.push(`${name} must hold a colour, it holds "${value}"`);
        }

        const light = rules.find(rule => rule.selector === 'html[data-theme="light"] #pinLockModal');
        if (!light) problems.push('expected a html[data-theme="light"] #pinLockModal layer');
        else {
            for (const { name } of tokens) {
                if (!light.style.getPropertyValue(name).trim()) problems.push(`the light sign-in layer must declare ${name}`);
            }
        }
        return { problems, tokens: tokens.length };
    });
    expect(result.problems, result.problems.join('\n')).toEqual([]);
    expect(result.tokens, 'the sign-in palette must carry its 18 colours as tokens').toBe(18);
});
