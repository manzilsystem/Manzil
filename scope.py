import io
p='scripts/build-critical-css.mjs'
s=io.open(p,encoding='utf-8').read()
old = "        const { root: doc } = await cdp.send('DOM.getDocument', { depth: -1 })\n        const ids = []\n        const walk = (node) => {\n            if (node.nodeType === 1) ids.push(node.nodeId)\n            for (const child of node.children || []) walk(child)\n            if (node.contentDocument) walk(node.contentDocument)\n        }\n        walk(doc)"
new = ("        // نطاق الاستخراج: شاشة الدخول فقط + html/body (التوكنز والـresets). محتوى التطبيق مش داخل.\n"
       "        await page.evaluate(() => {\n"
       "            const shell = document.querySelector('.auth-shell') || document.querySelector('#authScreen')\n"
       "            const loginRoot = shell ? (shell.closest('body > div') || shell.parentElement || shell) : document.body\n"
       "            if (loginRoot) loginRoot.setAttribute('data-login-scope', '1')\n"
       "        })\n"
       "        const { root: doc } = await cdp.send('DOM.getDocument', { depth: -1 })\n"
       "        const ids = [doc.nodeId]\n"
       "        for (const sel of ['html', 'body', '[data-login-scope]']) {\n"
       "            let nodeId = 0\n"
       "            try { ({ nodeId } = await cdp.send('DOM.querySelector', { nodeId: doc.nodeId, selector: sel })) } catch { continue }\n"
       "            if (!nodeId) continue\n"
       "            const { node } = await cdp.send('DOM.describeNode', { nodeId, depth: -1, pierce: false })\n"
       "            const walk = (n) => { if (n.nodeType === 1) ids.push(n.nodeId); for (const c of n.children || []) walk(c) }\n"
       "            walk(node)\n"
       "        }")
assert s.count(old) == 1, 'pattern not found'
io.open(p, 'w', encoding='utf-8').write(s.replace(old, new))
print('scoped to login')
