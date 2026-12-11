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

const isStyleSheet = (url) => /\/css\/style\.css(\?|$)/.test(url || '')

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
        const { root: doc } = await cdp.send('DOM.getDocument', { depth: -1 })
        const ids = []
        for (const sel of ['html', 'body']) {
            try { const r = await cdp.send('DOM.querySelector', { nodeId: doc.nodeId, selector: sel }); if (r.nodeId) ids.push(r.nodeId) } catch {}
        }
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
                if (!isStyleSheet(sheets.get(rule.styleSheetId))) continue
                const range = rule.style && rule.style.range
                if (!range) continue
                const key = range.startLine + ':' + range.startColumn
                if (rules.has(key)) continue
                rules.set(key, { line: range.startLine, col: range.startColumn, selector: rule.selectorList.text, body: rule.style.cssText, media: (rule.media || []).map((x) => x.text).filter((t) => t && t.trim() && t.trim() !== 'all').join(' ') })
            }
        }
    } finally {
        await ctx.close()
    }
}

async function extract(port) {
    const { chromium } = await import('playwright')
    const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] })
    try {
        const sheets = new Map()
        const rules = new Map()
        for (const state of STATES) await collect(browser, port, state, rules, sheets)
        const sorted = [...rules.values()].sort((a, b) => a.line - b.line || a.col - b.col)
        const chunks = []
        let openMedia = null
        for (const r of sorted) {
            if (r.media && r.media !== openMedia) { if (openMedia) chunks.push('}'); chunks.push('@media ' + r.media + '{'); openMedia = r.media }
            else if (!r.media && openMedia) { chunks.push('}'); openMedia = null }
            chunks.push(r.selector + '{' + r.body + '}')
        }
        if (openMedia) chunks.push('}')
        console.error('DEBUG states=' + STATES.length + ' sheets=' + sheets.size + ' rules=' + rules.size)
        return chunks.join('\n')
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
