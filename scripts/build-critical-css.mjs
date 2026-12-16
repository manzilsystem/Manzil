/* يستخرج القواعد التي تحتاجها شاشة الدخول فعلاً من css/style.css ويكتبها في css/style-critical.css.
   المصدر هو Chrome نفسه (CDP matched styles). النطاق: شاشة الدخول فقط + html/body. */
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(root, 'css/style-critical.css')
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' }

function serve() {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const rel = decodeURIComponent(req.url.split('?')[0])
            const file = path.join(root, rel === '/' ? 'index.html' : rel)
            if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('nf') }
            res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' })
            res.end(fs.readFileSync(file))
        })
        server.listen(0, '127.0.0.1', () => resolve(server))
    })
}

// ترتيب الورق في الصفحة = ترتيب الشلال. الملف الحرج بيجمع من كل ورقة بتشارك في أول رسمة
// لشاشة الدخول، بنفس ترتيبها، عشان القواعد المتأخرة تفضل هي اللي بتفوز زي ما هي في المتصفح.
const CRITICAL_SHEETS = ['css/tailwind.css', 'css/style.css', 'css/ds-tokens.css', 'css/ds-components.css', 'css/login.css']
const sheetRank = (url) => {
    const clean = String(url || '').replace(/\?.*$/, '').replace(/^.*?\/(css\/[^/]+)$/, '$1')
    const index = CRITICAL_SHEETS.indexOf(clean)
    return index === -1 ? -1 : index
}
const isStyleSheet = (url) => sheetRank(url) !== -1

const STATES = [
    { width: 390, theme: 'dark' }, { width: 390, theme: 'light' },
    { width: 768, theme: 'dark' }, { width: 768, theme: 'light' },
    { width: 1440, theme: 'dark' }, { width: 1440, theme: 'light' },
    { width: 2560, theme: 'dark' }, { width: 2560, theme: 'light' }
]

async function collect(browser, port, state, rules, sheets) {
    const ctx = await browser.newContext({ viewport: { width: state.width, height: 900 } })
    try {
        const page = await ctx.newPage()
        await page.addInitScript((theme) => {
            try {
                localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: theme, updatedAt: Date.now() }))
                localStorage.setItem('manzil:platform:theme', theme)
            } catch {}
        }, state.theme)
        const cdp = await ctx.newCDPSession(page)
        cdp.on('CSS.styleSheetAdded', (e) => sheets.set(e.header.styleSheetId, e.header.sourceURL || ''))
        await cdp.send('DOM.enable')
        await cdp.send('CSS.enable')
        await page.goto('http://127.0.0.1:' + port + '/index.html', { waitUntil: 'load', timeout: 60000 })
        await page.evaluate(() => { document.querySelectorAll('link[data-defer-media]').forEach((l) => { l.media = 'all' }) })
        await page.waitForTimeout(400)
        const scope = await page.evaluate((theme) => {
            document.documentElement.setAttribute('data-theme', theme)
            const shell = document.querySelector('.auth-shell')
            if (!shell) return null
            const host = shell.closest('body > *') || shell.parentElement
            host.setAttribute('data-login-scope', '1')
            return '[data-login-scope]'
        }, state.theme)
        const ids = []

        // the login screen is not .auth-shell alone: the brand block and the loading bar are separate elements above it.
        // scope = every element visible in the first screen (no scroll) at load, plus its children; hidden app screens stay out.
        try {
            await page.evaluate(() => {
                // the splash removes itself once the app is ready, so by extraction time it can be gone.
                // without its rules the critical file cannot hide it, and the login screen waits for style.css.
                // always a fresh element: the app removes the real splash on boot, and a node that disappears
                // between marking and the CDP snapshot loses its matched rules silently.
                document.querySelectorAll('#appSplash').forEach((node) => node.remove());
                const splash = document.createElement('div');
                splash.id = 'appSplash';
                splash.innerHTML = '<img class="app-splash-logo" alt=""><p class="app-splash-name">Manzil</p><div class="app-splash-bar"><span></span></div>';
                document.body.prepend(splash);
                const mark = (el) => { el.setAttribute('data-login-scope', '1'); for (const c of el.children) mark(c) }
                const walk = (el) => {
                    const r = el.getBoundingClientRect()
                    const cs = getComputedStyle(el)
                    if (cs.display === 'none' || cs.visibility === 'hidden') return
                    if (!(r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth)) return
                    el.setAttribute('data-login-scope', '1')
                    for (const c of el.children) walk(c)
                }
                for (const c of document.body.children) walk(c)
                // the login card's own hidden parts (closed details, error and success messages) are one tap away,
                // so they carry the same rules even though the first paint never shows them.
                const shell = document.querySelector('.auth-shell')
                if (shell) mark(shell)
            })
            // the DOM snapshot must be taken after the marking, otherwise the node ids point at a stale tree
            const { root: doc } = await cdp.send('DOM.getDocument', { depth: -1 })
            for (const sel of ['html', 'body']) {
                try { const r = await cdp.send('DOM.querySelector', { nodeId: doc.nodeId, selector: sel }); if (r.nodeId) ids.push(r.nodeId) } catch {}
            }
            const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: doc.nodeId, selector: '[data-login-scope]' })
            for (const id of nodeIds || []) if (!ids.includes(id)) ids.push(id)
            // and every body-level element itself, so the rules that keep the app screens hidden travel with the login screen
            const top = await cdp.send('DOM.querySelectorAll', { nodeId: doc.nodeId, selector: 'body > *' })
            for (const id of top.nodeIds || []) if (!ids.includes(id)) ids.push(id)
            console.error('DEBUG visible login elements=' + (nodeIds || []).length + ' body children=' + (top.nodeIds || []).length)
        } catch (e) { console.error('DEBUG visible scope failed: ' + e.message) }
        if (scope) {
            try {
                const r = await cdp.send('DOM.querySelector', { nodeId: doc.nodeId, selector: scope })
                if (r.nodeId) {
                    const { node } = await cdp.send('DOM.describeNode', { nodeId: r.nodeId, depth: -1 })
                    const walk = (n) => { if (n.nodeType === 1) ids.push(n.nodeId); for (const c of n.children || []) walk(c) }
                    walk(node)
                }
            } catch {}
        }
        for (const nodeId of ids) {
            let matched
            try { matched = await cdp.send('CSS.getMatchedStylesForNode', { nodeId }) } catch { continue }
            for (const m of matched.matchedCSSRules || []) {
                const rule = m.rule
                const sheetUrl = sheets.get(rule.styleSheetId)
                if (!isStyleSheet(sheetUrl)) continue
                const range = rule.style && rule.style.range
                if (!range) continue
                // المفتاح لازم يشمل الورقة: أرقام السطور بتتكرر بين الملفات، فمن غيرها قواعد
                // login.css كانت هتتخلط بقواعد style.css وتضيع.
                const key = sheetUrl + ':' + range.startLine + ':' + range.startColumn
                if (rules.has(key)) continue
                rules.set(key, { rank: sheetRank(sheetUrl), line: range.startLine, col: range.startColumn, selector: rule.selectorList.text, body: rule.style.cssText, media: (rule.media || []).map((x) => x.text).filter((t) => t && t.trim() && t.trim() !== 'all').join(' ') })
            }
        }
    } finally {
        await ctx.close()
    }
}


/* فحص إلزامي: الملف المولّد لازم يكون سليم بنيوياً ومطابق لعناصر حقيقية، وإلا البناء يفشل.
   سبب وجوده: نسخة أولى من الأداة كتبت شرط ميديا من غير @media، فطلع «all{» والمتصفح رمى كل اللي بعده. */

/* any animation in the critical file needs its @keyframes next to it, otherwise the browser
   drops the animation and the splash never leaves until style.css arrives. CDP matched styles
   do not return keyframes, so they are collected from style.css itself. */
function collectKeyframes(css) {
    const names = new Set()
    const re = /animation(?:-name)?\s*:\s*([^;}]+)/g
    let m
    while ((m = re.exec(css))) {
        for (const part of m[1].split(',')) {
            const name = part.trim().split(/\s+/)[0]
            if (!name || /^(none|initial|inherit|unset|revert)$/i.test(name)) continue
            if (!/^[a-zA-Z_-][\w-]*$/.test(name)) continue
            names.add(name)
        }
    }
    if (!names.size) return ''
    const source = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8')
    const blocks = []
    for (const name of names) {
        const at = source.indexOf('@keyframes ' + name)
        if (at === -1) continue
        let depth = 0
        let end = -1
        for (let i = source.indexOf('{', at); i < source.length; i += 1) {
            if (source[i] === '{') depth += 1
            else if (source[i] === '}') { depth -= 1; if (depth === 0) { end = i + 1; break } }
        }
        if (end !== -1) blocks.push(source.slice(at, end).trim())
    }
    return blocks.join('\n')
}

async function validate(browser, port, css, rules) {
    const problems = []
    const head = css.split('\n').slice(0, 10).join('\n')
    if (!head.includes('{')) problems.push('the first lines contain no rule at all')
    let depth = 0
    for (const ch of css) {
        if (ch === '{') depth += 1
        else if (ch === '}') { depth -= 1; if (depth < 0) { problems.push('a closing brace appears before its opening brace'); break } }
    }
    if (depth !== 0) problems.push('braces are not balanced (depth ' + depth + ' at end of file)')
    if (/@media\s+all\s*[\{]/i.test(css)) problems.push('a media block uses the meaningless condition "all"')
    if (/(^|[}\s;])all\s*[\{]/i.test(css)) problems.push('a rule selector is the bare word "all", which matches no real element')
    if (/@import/i.test(css)) problems.push('the file imports another stylesheet')
    const declared = new Set()
    const kf = /@keyframes\s+([\w-]+)/g
    let km
    while ((km = kf.exec(css))) declared.add(km[1])
    const used = new Set()
    const an = /animation(?:-name)?\s*:\s*([^;}]+)/g
    let am
    while ((am = an.exec(css))) {
        for (const part of am[1].split(',')) {
            const name = part.trim().split(/\s+/)[0]
            if (!name || /^(none|initial|inherit|unset|revert)$/i.test(name)) continue
            if (/^[a-zA-Z_-][\w-]*$/.test(name)) used.add(name)
        }
    }
    for (const name of used) if (!declared.has(name)) problems.push('animation "' + name + '" has no @keyframes in the file, so it would never run')
    // url() مسموح بس لو الملف موجود فعلاً (صورة خلفية شاشة الدخول مثلًا)؛ رابط مكسور بيسيب فراغ.
    for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
        const ref = m[1].trim()
        if (/^(data:|https?:)/i.test(ref)) continue
        const candidates = [path.join(root, 'css', ref), path.join(root, ref), path.join(root, 'icons', path.basename(ref)), path.join(root, 'fonts', path.basename(ref))]
        if (!candidates.some((candidate) => fs.existsSync(candidate))) problems.push('the file references a missing asset: ' + ref)
    }

    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } })
    try {
        const page = await ctx.newPage()
        await page.goto('http://127.0.0.1:' + port + '/index.html', { waitUntil: 'load', timeout: 60000 })
        const res = await page.evaluate((text) => {
            const el = document.createElement('style')
            el.textContent = text
            document.head.appendChild(el)
            const count = (list) => { let n = 0; for (const r of list) { n += 1; if (r.cssRules) n += count(r.cssRules) } return n }
            const parsed = count(el.sheet ? el.sheet.cssRules : [])
            const dead = []
            const DYNAMIC = /:(hover|focus-visible|focus-within|focus|active|target|visited|checked|disabled|enabled|placeholder-shown|invalid|valid|indeterminate|open|autofill)\b/gi
            const splitSelectors = (text) => {
                const out = []; let depth = 0; let current = '';
                for (const ch of text) {
                    if (ch === '(' || ch === '[') depth += 1;
                    else if (ch === ')' || ch === ']') depth -= 1;
                    if (ch === ',' && depth === 0) { out.push(current); current = ''; continue; }
                    current += ch;
                }
                if (current.trim()) out.push(current);
                return out;
            };
            const walk = (list) => { for (const r of list) { if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue } if (!r.selectorText) continue; for (const part of splitSelectors(r.selectorText)) {
                const sel = part.trim().replace(/::[a-z-]+(\([^)]*\))?$/i, '').trim()
                if (!sel || sel.includes('::')) continue
                const base = sel.replace(DYNAMIC, '').trim()
                if (!base || /\[data-(theme|palette)/.test(base)) continue
                try { document.querySelector(base) } catch (e) { dead.push('UNPARSEABLE ' + sel) }
            } } }
            walk(el.sheet ? el.sheet.cssRules : [])
            el.remove()
            return { parsed, dead: dead.slice(0, 8), deadCount: dead.length }
        }, css)
        const expected = (css.match(/\{/g) || []).length
        if (res.parsed !== expected) problems.push('the browser parsed ' + res.parsed + ' rules but the file declares ' + expected)
        if (res.deadCount > 0) problems.push(res.deadCount + ' selectors are not valid CSS selectors, for example: ' + res.dead.join(' | '))
    } finally {
        await ctx.close()
    }
    if (problems.length) {
        throw new Error('critical stylesheet rejected by its own check:\n - ' + problems.join('\n - '))
    }
    console.log('critical stylesheet check passed: ' + rules.length + ' rules, balanced, every selector is valid CSS')
}

async function extract(port) {
    const { chromium } = await import('playwright')
    const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] })
    try {
        const sheets = new Map()
        const rules = new Map()
        for (const state of STATES) await collect(browser, port, state, rules, sheets)
        const sorted = [...rules.values()].sort((a, b) => a.rank - b.rank || a.line - b.line || a.col - b.col)
        const emit = (list) => {
            const chunks = []
            let openMedia = null
            for (const r of list) {
                if (r.media && r.media !== openMedia) { if (openMedia) chunks.push('}'); chunks.push('@media ' + r.media + '{'); openMedia = r.media }
                else if (!r.media && openMedia) { chunks.push('}'); openMedia = null }
                chunks.push(r.selector + '{' + r.body + '}')
            }
            if (openMedia) chunks.push('}')
            return chunks.join('\n')
        }
        // قواعد tailwind.css بتتنقل جوّه @layer utilities زي ما هي في ملفها الأصلي. من غير الطبقة
        // دي بتفضل «غير متطبَّقة» فبتغلب قواعد style.css اللي كانت بتغلبها، والفرق بيبان في
        // شاشات التطبيق الداخلية (زر «رجوع» في التحصيل اتحرك ٥٥ بكسل). الطبقة بترجّع الشلال زي ما كان.
        const tailwindRules = sorted.filter((r) => r.rank === 0)
        const otherRules = sorted.filter((r) => r.rank !== 0)
        const tailwindCss = tailwindRules.length ? '@layer utilities{\n' + emit(tailwindRules) + '\n}' : ''
        const rulesCss = [tailwindCss, emit(otherRules)].filter(Boolean).join('\n')
        const keyframes = collectKeyframes(rulesCss)
        const css = keyframes ? rulesCss + '\n' + keyframes : rulesCss
        console.error('DEBUG states=' + STATES.length + ' sheets=' + sheets.size + ' rules=' + rules.size + ' keyframeBlocks=' + (keyframes ? keyframes.split('@keyframes').length - 1 : 0))
        await validate(browser, port, css, sorted)
        return css
    } finally {
        await browser.close()
    }
}

const server = await serve()
try {
    const css = await extract(server.address().port)
    fs.writeFileSync(OUT, '/* generated by scripts/build-critical-css.mjs — do not edit by hand */\n' + css + '\n')
    console.log('style-critical.css: ' + Buffer.byteLength(css) + ' bytes, ' + (css.match(/\{/g) || []).length + ' blocks')
} finally {
    server.close()
}
