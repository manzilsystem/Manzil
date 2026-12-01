const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
assert.ok(meta, 'index.html must define a Content-Security-Policy meta tag');

const directives = new Map(
    meta[1].split(';')
        .map(part => part.trim().split(/\s+/))
        .filter(parts => parts[0])
        .map(parts => [parts[0], parts.slice(1)])
);

const tokens = name => directives.get(name) || [];

test('CSP is declared before any script or stylesheet is loaded', () => {
    const cspIndex = html.indexOf('Content-Security-Policy');
    assert.ok(cspIndex > -1);
    assert.ok(cspIndex < html.indexOf('<script'), 'CSP must precede the first script');
    assert.ok(cspIndex < html.indexOf('<link rel="stylesheet"'), 'CSP must precede the first stylesheet');
});

test('CSP blocks plugins, framing, base hijacking and cross-origin forms', () => {
    assert.deepEqual(tokens('default-src'), ["'self'"]);
    assert.deepEqual(tokens('object-src'), ["'none'"]);
    assert.deepEqual(tokens('frame-src'), ["'none'"]);
    assert.deepEqual(tokens('base-uri'), ["'self'"]);
    assert.deepEqual(tokens('form-action'), ["'self'"]);
    assert.deepEqual(tokens('worker-src'), ["'self'"]);
});

test('CSP allows in-memory Groq audio but no new network origins', () => {
    assert.deepEqual([...tokens('media-src')].sort(), ["'self'", 'blob:'].sort());
    assert.ok(!tokens('media-src').some(token => token.startsWith('http')));
});

test('Cairo is self-hosted: local @font-face files, precached, and no Google Fonts origin allowed', () => {
    const fontsDir = path.join(root, 'fonts');
    const cairoCss = fs.readFileSync(path.join(fontsDir, 'cairo.css'), 'utf8');
    const faces = cairoCss.match(/@font-face\s*{[^}]*}/g) || [];
    assert.deepEqual(faces.map(f => f.match(/font-weight:\s*(\d+)/)[1]), ['400', '600', '700', '900']);
    for (const face of faces) {
        const url = face.match(/url\('\.\/([^'?]+)/)[1];
        assert.ok(!/^https?:/.test(url), 'font source must be a relative file');
        assert.ok(fs.statSync(path.join(fontsDir, url)).size > 10000, `${url} must exist and not be empty`);
    }
    assert.ok(!/https?:\/\//.test(cairoCss), 'cairo.css must not reference a remote URL');
    assert.match(html, /<link rel="stylesheet" href="fonts\/cairo\.css/);
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    for (const name of ['cairo.css', 'cairo-v400.woff2', 'cairo-v600.woff2', 'cairo-v700.woff2', 'cairo-v900.woff2']) {
        assert.ok(sw.includes(`./fonts/${name}`), `${name} must be precached for offline use`);
    }
    for (const directive of ['style-src', 'font-src']) {
        assert.ok(!tokens(directive).some(t => /googleapis|gstatic/.test(t)), `${directive} must not allow Google Fonts`);
    }
});

test('CSP allows only the CDNs and Supabase origins the app actually uses', () => {
    // Tailwind is built locally via PostCSS and JS libraries are self-hosted.
    assert.ok(!tokens('script-src').includes('https://cdn.tailwindcss.com'));
    assert.ok(!tokens('script-src').includes('https://cdn.jsdelivr.net'));
    assert.ok(!tokens('style-src').includes('https://cdnjs.cloudflare.com'), 'Font Awesome is self-hosted');
    assert.ok(!tokens('font-src').includes('https://cdnjs.cloudflare.com'), 'Font Awesome is self-hosted');
    assert.ok(tokens('connect-src').includes('https://musvcrkljccubwbcrtjs.supabase.co'));
    assert.ok(tokens('connect-src').includes('wss://musvcrkljccubwbcrtjs.supabase.co'));
    assert.ok(!tokens('connect-src').includes('https://raw.githubusercontent.com'));
    assert.ok(!tokens('connect-src').includes('https://huggingface.co'));
});

test('connect-src is restricted to same-origin and the configured Supabase project', () => {
    const supabaseSource = fs.readFileSync(path.join(root, 'js', 'supabase.js'), 'utf8');
    const configured = /const SUPABASE_URL = '([^']+)'/.exec(supabaseSource);
    assert.ok(configured, 'the Supabase project URL must be declared in js/supabase.js');
    const httpsOrigin = new URL(configured[1]).origin;
    const wssOrigin = httpsOrigin.replace(/^https:/, 'wss:');
    assert.deepEqual([...tokens('connect-src')].sort(), ["'self'", httpsOrigin, wssOrigin].sort());
});

test('CSP never falls back to a wildcard for scripts, styles or connections', () => {
    for (const name of ['script-src', 'style-src', 'default-src']) {
        assert.ok(!tokens(name).some(token => token.includes('*')), `${name} must not use a wildcard`);
    }
    // The assistant uses only same-origin app assets and the configured Supabase endpoints.
    const wildcards = tokens('connect-src').filter(token => token.includes('*'));
    assert.deepEqual(wildcards, []);
});

test('every external stylesheet and script host is permitted by the CSP (none today)', () => {
    const tags = [...html.matchAll(/<(?:link|script)\b[^>]*>/g)].map(match => match[0]);
    const hosts = tags
        .map(tag => tag.match(/(?:src|href)="(https:\/\/[^"]+)"/)?.[1])
        .filter(Boolean)
        .map(url => new URL(url).origin);
    assert.deepEqual(hosts, [], 'every stylesheet and script is self-hosted');
    for (const origin of hosts) {
        const allowed = [...tokens('style-src'), ...tokens('font-src'), ...tokens('script-src')];
        assert.ok(allowed.includes(origin), `${origin} must be allowlisted`);
    }
});

test('Tailwind is served from a local built stylesheet, not the browser CDN', () => {
    assert.ok(!html.includes('cdn.tailwindcss.com'), 'the browser Tailwind CDN must not be loaded');
    assert.match(html, /<link rel="stylesheet" href="css\/tailwind\.css\?v=[0-9a-f]+">/);
    const css = fs.readFileSync(path.join(root, 'css', 'tailwind.css'), 'utf8');
    assert.ok(css.includes('.flex'), 'the built stylesheet must contain Tailwind utilities');
    assert.ok(css.includes('.min-h-screen'));
});

test('script-src does not allow eval or new Function', () => {
    assert.ok(!tokens('script-src').includes("'unsafe-eval'"), "'unsafe-eval' must stay removed");
    assert.ok(!tokens('script-src').some(token => token.startsWith('http')), 'no remote script hosts');
});

test('no production module reads inline handler attributes off the shell', () => {
    const files = [];
    const walk = dir => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.js')) files.push(full);
        }
    };
    walk(path.join(root, 'js'));
    const pattern = /getAttribute\(['"]on(?:click|change|input|submit|keydown)['"]\)|\[on(?:click|change|input|submit|keydown)[\]=\^~]/;
    const offenders = files
        .filter(file => pattern.test(fs.readFileSync(file, 'utf8')))
        .map(file => path.relative(root, file));
    assert.deepEqual(offenders, [], 'modules must read data-action, not inline handler attributes');
});

// An inline handler is an attribute whose name starts with "on". Two shapes catch it: a quoted value anywhere
// (onclick="…", onclick = '…'), and an unquoted value inside a tag (onclick=alert(1)). The tag anchor keeps
// JS out: `const onTimeCount = …` and `utterance.onerror = …` are not attributes.
const INLINE_HANDLER_PATTERNS = [
    // A quoted value, any case: onclick="…", ONCLICK='…', onclick = "…".
    /\son[a-z]+\s*=\s*(?:"|')/i,
    // A bare value: onclick=alert(1), onerror=.... Lower case only, so JS names such as onTimeCount do not match.
    /\son[a-z]+\s*=\s*[^\s"'>]/
];

// The scan reads every file raw. Nothing is stripped, because a "//" inside a template literal, a "/*" inside a
// string and an HTML comment are all text that can reach the DOM: stripping them would hide a real handler.
// The one escape hatch is a marker token on a line comment. A match is excused only when the same line is a
// "//" comment carrying the marker, so the excuse can never cover live markup, and no line numbers are
// involved: editing above the excused comment cannot break the build.
const INLINE_HANDLER_IGNORE = 'csp-guard-ignore';

function inlineHandlerMatches(line) {
    return INLINE_HANDLER_PATTERNS.some(pattern => pattern.test(line));
}

// A line is a JS line comment when its first non-space characters are "//".
function isCommentLine(line) {
    return line.trimStart().startsWith('//');
}

// Walk the source up to a character offset and report which construct the offset sits in: plain code, a
// string, a comment, or a template literal. A "//" line inside a template literal is emitted markup, not a
// comment, so the marker must not excuse it. Nested "${...}" regions are tracked with a small stack; the
// walk errs towards "template" when it meets a construct it cannot resolve, which can only refuse an excuse.
function stateAt(text, endIndex) {
    const stack = ['code'];
    const top = () => stack[stack.length - 1];
    let i = 0;
    while (i < endIndex) {
        const state = top();
        const c = text[i];
        const next = text[i + 1];
        if (state === 'code') {
            if (c === '/' && next === '/') {
                while (i < endIndex && text[i] !== '\n') i += 1;
                continue;
            }
            if (c === '/' && next === '*') {
                i += 2;
                while (i < endIndex && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
                i += 2;
                continue;
            }
            if (c === "'") { stack.push('single'); i += 1; continue; }
            if (c === '"') { stack.push('double'); i += 1; continue; }
            if (c === '`') { stack.push('template'); i += 1; continue; }
            if (c === '}' && stack.length > 1) { stack.pop(); i += 1; continue; }
            i += 1;
            continue;
        }
        if (state === 'template') {
            if (c === '\\') { i += 2; continue; }
            if (c === '`') { stack.pop(); i += 1; continue; }
            if (c === '$' && next === '{') { stack.push('code'); i += 2; continue; }
            i += 1;
            continue;
        }
        if (c === '\\') { i += 2; continue; }
        if ((state === 'single' && c === "'") || (state === 'double' && c === '"')) { stack.pop(); i += 1; continue; }
        if (c === '\n') { stack.pop(); i += 1; continue; }
        i += 1;
    }
    return top();
}

function isExcusedLine(line, text, lineStart) {
    if (!isCommentLine(line) || !line.includes(INLINE_HANDLER_IGNORE)) return false;
    return stateAt(text, lineStart) !== 'template';
}

function inlineHandlerOffenders(files, base) {
    const offenders = [];
    for (const file of files) {
        const relative = path.relative(base, file).split(path.sep).join('/');
        const text = fs.readFileSync(file, 'utf8');
        let lineStart = 0;
        text.split('\n').forEach((line, index) => {
            const start = lineStart;
            lineStart += line.length + 1;
            if (!inlineHandlerMatches(line)) return;
            if (isExcusedLine(line, text, start)) return;
            offenders.push(relative + ':' + (index + 1));
        });
    }
    return offenders;
}

function sourceFiles() {
    const files = [path.join(root, 'index.html')];
    const walk = dir => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (/\.(?:js|html)$/.test(entry.name)) files.push(full);
        }
    };
    walk(path.join(root, 'js'));
    walk(path.join(root, 'src'));
    return files;
}

test('no markup source carries an inline handler attribute', () => {
    const files = sourceFiles();
    // Stage 2 converted every template, module and the shell to data-on/data-action. An inline handler that
    // creeps back in would silently stop working once script-src drops 'unsafe-inline', so it fails here first.
    assert.ok(files.length > 40, 'the scan must cover the whole source tree, not a handful of files');
    assert.deepEqual(inlineHandlerOffenders(files, root), [], 'markup must dispatch through data-on/data-action, never an inline handler');
});

test('the marker only ever excuses a comment outside a template literal, and it is not dead weight', () => {
    const marked = [];
    for (const file of sourceFiles()) {
        const relative = path.relative(root, file).split(path.sep).join('/');
        const text = fs.readFileSync(file, 'utf8');
        let lineStart = 0;
        text.split('\n').forEach((line, index) => {
            const start = lineStart;
            lineStart += line.length + 1;
            if (line.includes(INLINE_HANDLER_IGNORE)) marked.push({ key: relative + ':' + (index + 1), line, text, start });
        });
    }
    assert.ok(marked.length > 0, 'the documented hostile example must stay excused, not deleted');
    for (const { key, line, text, start } of marked) {
        assert.ok(isCommentLine(line), key + ' carries the marker, so it must be a // comment, never markup');
        assert.ok(inlineHandlerMatches(line), key + ' no longer matches anything; drop the marker');
        assert.notEqual(stateAt(text, start), 'template', key + ' carries the marker inside a template literal, which is emitted markup');
    }
});

test('the inline handler scan catches every shape, including ones a comment stripper would hide', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-handler-scan-'));
    const write = (relative, contents) => {
        const file = path.join(base, relative);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, contents);
        return file;
    };
    try {
        const offenders = [
            write('unquoted.html', '<button onclick=alert(1)>x</button>'),
            write('upper.html', '<button ONCLICK="doThing()">x</button>'),
            write('pointer.html', '<div onpointerdown="doThing()">x</div>'),
            write('spaced.html', '<div onclick = "doThing()">x</div>'),
            write('nested/deep/module.js', "html += '<li onwheel=\"doThing()\">x</li>';"),
            // A line starting with // inside a template literal is emitted markup, not a comment.
            write('template.js', "const html = `<div>${value}</div>\n// <button onclick=\"doThing()\">x</button>`;"),
            // A "/*" inside a string literal is text, not a comment opener.
            write('string.js', "const note = 'see /* onclick=\"doThing()\" */ for details';"),
            write('comment.html', '<p>ok</p><!-- <button onclick="doThing()">x</button> -->')
        ];
        const clean = [
            write('clean.html', '<button data-on="click" data-action="doThing" aria-label="x">x</button>'),
            write('clean.js', "const url = 'https://example.test/a';\nconst onTimeCount = rows.length;\nif (typeof onEnd === 'function') onEnd();\nutterance.onerror = () => {};\nhtml += '<p>ok</p>';")
        ];
        assert.deepEqual(inlineHandlerOffenders(offenders, base).sort(), [
            'comment.html:1',
            'nested/deep/module.js:1',
            'pointer.html:1',
            'spaced.html:1',
            'string.js:1',
            'template.js:2',
            'unquoted.html:1',
            'upper.html:1'
        ]);
        assert.deepEqual(inlineHandlerOffenders(clean, base), [], 'data-on, aria, URLs and JS identifiers are not handlers');
    } finally {
        fs.rmSync(base, { recursive: true, force: true });
    }
});

test('the marker cannot excuse live markup, and it does not care where in the file it sits', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-handler-marker-'));
    const write = (relative, contents) => {
        const file = path.join(base, relative);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, contents);
        return file;
    };
    try {
        const padding = Array.from({ length: 200 }, (_, index) => 'const line' + index + ' = ' + index + ';').join('\n');
        // Same excused comment, 200 lines lower in the file: the excuse follows the marker, not a line number.
        const drifted = write('drifted.js', padding + "\n// <img alt='>' onerror=...> is the hostile example (csp-guard-ignore)\n");
        // The marker on markup, and inside an HTML comment, excuses nothing.
        const markup = write('markup.js', 'html += \'<button onclick="doThing()">x</button>\'; // csp-guard-ignore\n');
        const htmlComment = write('html-comment.html', '<!-- csp-guard-ignore --> <button onclick="doThing()">x</button>\n');
        // The reviewer's case: a "//" line inside a template literal is emitted markup, so the marker cannot
        // excuse it even though the line textually starts with "//".
        const template = write('template.js', 'const html = `<div>\n// <button onclick="doThing()">x</button> (csp-guard-ignore)\n</div>`;\n');
        // A marked comment after a template literal has closed is a real comment again.
        const afterTemplate = write('after.js', 'const html = `<div>${value}</div>`;\n// <img alt=\'>\' onerror=...> hostile example (csp-guard-ignore)\n');
        assert.deepEqual(inlineHandlerOffenders([drifted], base), [], 'a marked comment is excused wherever it sits');
        assert.deepEqual(inlineHandlerOffenders([markup], base), ['markup.js:1'], 'a trailing marker does not excuse markup');
        assert.deepEqual(inlineHandlerOffenders([htmlComment], base), ['html-comment.html:1'], 'an HTML comment is not a JS comment');
        assert.deepEqual(inlineHandlerOffenders([template], base), ['template.js:2'], 'a marker inside a template literal is markup, not a comment');
        assert.deepEqual(inlineHandlerOffenders([afterTemplate], base), [], 'a marked comment after a closed template is still a comment');
    } finally {
        fs.rmSync(base, { recursive: true, force: true });
    }
});

test('the report image button is built from the delegated action and gets a listener', () => {
    const reports = fs.readFileSync(path.join(root, 'js', 'reports.js'), 'utf8');
    assert.match(reports, /getAttribute\('data-action'\)/);
    assert.match(reports, /button\.addEventListener\('click', \(\) => \{ exportReportAsImage/);
    assert.ok(!/setAttribute\('on(?:click|change|input|submit|keydown)'/.test(reports), 'dynamic buttons must not carry inline handlers');
});

test('stylesheets select shell controls by data-action, never by inline handler attributes', () => {
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    assert.ok(!/\[on(?:click|change|input|submit|keydown)[\]=^~*$|]/.test(css), 'css must not select [onclick] style attributes');
    assert.match(css, /#tab-dashboard button\[data-action="openNoticeModal"\]/);
    assert.match(css, /button\.text-xs\.text-indigo-400\[data-action="switchTab"\]/);
});
