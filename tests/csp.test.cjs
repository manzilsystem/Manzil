const assert = require('node:assert/strict');
function __readReportsBundle() {
    const fsMod = require('fs');
    const pathMod = require('path');
    return ['js/reports/core/shared.js', 'js/reports.js']
        .map(file => fsMod.readFileSync(pathMod.join(__dirname, '..', file), 'utf8'))
        .join('\n');
}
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
    // زي style.css بالظبط: الوسم ممكن يكون مؤجل بـmedia="print" data-defer-media (js/ui-prefs.js بيحوّله لـall).
    assert.match(html, /<link rel="stylesheet" href="css\/tailwind\.css\?v=[0-9a-f]+"(?: media="print" data-defer-media)?>/);
    const css = fs.readFileSync(path.join(root, 'css', 'tailwind.css'), 'utf8');
    assert.ok(css.includes('.flex'), 'the built stylesheet must contain Tailwind utilities');
    assert.ok(css.includes('.min-h-screen'));
});

test('script-src is enforced: same-origin only, no inline and no eval', () => {
    // Stage 3. The shell has no inline script, every handler dispatches through data-on/data-action, and the
    // scan above keeps it that way, so the browser can refuse inline script outright.
    assert.deepEqual(tokens('script-src'), ["'self'"]);
    assert.ok(!tokens('script-src').includes("'unsafe-inline'"), "'unsafe-inline' must stay removed from script-src");
    assert.ok(!tokens('script-src').includes("'unsafe-eval'"), "'unsafe-eval' must stay removed");
    assert.ok(!tokens('script-src').some(token => token.startsWith('http')), 'no remote script hosts');
    assert.ok(!html.includes('javascript:'), 'no javascript: URL may survive in the shell');
});

test('style-src stays permissive for now: the inline styles move in the next stage', () => {
    // 164 style= attributes in js/ and 4 in src/ still rely on this. Removing it here would break layouts,
    // so the move to classes is its own stage and this test records the decision.
    assert.ok(tokens('style-src').includes("'unsafe-inline'"));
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

// An inline handler is an attribute whose name starts with "on". Two shapes catch it, both read from the whole
// file text so a handler split across lines is still found: a quoted value anywhere (onclick="…", ONCLICK='…',
// onclick = "…"), and a bare value (onclick=alert(1), ONCLICK=alert(1)). The name must start at a boundary a
// browser accepts: the start of the text, whitespace, a quote, a slash or ">", and never after a word character
// or a dot, because `script.onload = …` is a property, not an attribute.
const INLINE_HANDLER_PATTERNS = [
    /(?<![\w.-])on[a-z]+\s*=\s*(?:"|')/gi,
    /(?<![\w.-])on[a-z]+\s*=\s*[^=\s"'>]/gi
];

// The bare pattern is case-insensitive, which also matches a camelCase variable declaration. That is a
// declaration, not an attribute, so a name introduced by const, let or var is not an offender, but only when
// the line holds no "<" before it: inside a tag the same words are attribute names, and a browser still
// honours the handler after them.
const INLINE_HANDLER_DECLARATION = /\b(?:const|let|var)\s+$/;

// Every file is scanned raw. Nothing is stripped, tokenised or excused, because stripping is what makes a scan
// lie: a "//" inside a template literal, a "/*" inside a string and an HTML comment are all text that can
// reach the DOM, so no line here may be treated as "not markup". Any match fails, wherever it sits.
function inlineHandlerOffenders(files, base) {
    const offenders = new Set();
    for (const file of files) {
        const relative = path.relative(base, file).split(path.sep).join('/');
        const text = fs.readFileSync(file, 'utf8');
        for (const pattern of INLINE_HANDLER_PATTERNS) {
            pattern.lastIndex = 0;
            let match;
            while ((match = pattern.exec(text)) !== null) {
                const lineStart = text.lastIndexOf('\n', match.index) + 1;
                const before = text.slice(lineStart, match.index);
                if (INLINE_HANDLER_DECLARATION.test(before) && !before.includes('<')) continue;
                offenders.add(relative + ':' + (text.slice(0, match.index).split('\n').length));
            }
        }
    }
    return [...offenders].sort((a, b) => {
        const fileA = a.slice(0, a.lastIndexOf(':'));
        const fileB = b.slice(0, b.lastIndexOf(':'));
        if (fileA !== fileB) return fileA < fileB ? -1 : 1;
        return Number(a.slice(a.lastIndexOf(':') + 1)) - Number(b.slice(b.lastIndexOf(':') + 1));
    });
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

test('the scan catches every handler spelling a browser honours', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-handler-scan-'));
    const write = (relative, contents) => {
        const file = path.join(base, relative);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, contents);
        return file;
    };
    try {
        const caught = {
            'unquoted.html': '<button onclick=alert(1)>x</button>',
            'upper.html': '<button ONCLICK="doThing()">x</button>',
            'pointer.html': '<div onpointerdown="doThing()">x</div>',
            'spaced.html': '<div onclick = "doThing()">x</div>',
            'nested/deep/module.js': "html += '<li onwheel=\"doThing()\">x</li>';",
            // Spellings the line-by-line scan used to miss.
            'column-zero.html': 'onclick="doThing()"',
            'no-space.html': '<button"onclick="doThing()">x</button>',
            'equals-next-line.html': '<button onclick\n="doThing()">x</button>',
            'upper-bare.html': '<button ONCLICK=alert(1)>x</button>',
            'mixed-bare.html': '<button OnClick=alert(1)>x</button>',
            'slash.html': '<div/onclick="doThing()">x</div>',
            'newline-after-tag.html': '<button\nonclick="doThing()">x</button>',
            // Text that reaches the DOM but is not a comment, a string or an attribute.
            'template.js': 'const html = `<div>${value}</div>\n// <button onclick="doThing()">x</button>`;',
            'string.js': "const note = 'see /* onclick=\"doThing()\" */ for details';",
            'comment.html': '<p>ok</p><!-- <button onclick="doThing()">x</button> -->',
            // Every construct below fooled an earlier scanner that tried to parse JS state.
            'regex-backtick.js': 'const strip = /`/;\nconst html = `<div>\n// <button onclick="doThing()">x</button>\n</div>`;',
            'division-increment.js': 'let total = 0; total++;\nconst half = total / 2;\n// <button onclick="doThing()">x</button>',
            'division-block-comment.js': 'const total = 4; /* count */ const half = total / 2;\n// <button onclick="doThing()">x</button>',
            'regex-after-paren.js': 'if (ready) /`/.test(value);\n// <button onclick="doThing()">x</button>',
            // A declaration keyword inside a tag is an attribute name, not a declaration.
            'smuggle-const.html': '<div const onclick="alert(1)">x</div>',
            'smuggle-data-const.html': '<div data-const onclick="alert(1)">x</div>',
            'smuggle-data-let.html': '<div data-let onclick=alert(1)>x</div>'
        };
        for (const [relative, contents] of Object.entries(caught)) {
            const found = inlineHandlerOffenders([write(relative, contents)], base);
            assert.equal(found.length, 1, relative + ' must be caught, got ' + JSON.stringify(found));
            assert.ok(found[0].startsWith(relative + ':'), relative + ' must name its own line');
        }
        const clean = write('clean.js', [
            "const url = 'https://example.test/a';",
            'const onTimeCount = rows.length;',
            'let onTime = 0;',
            'const total = 0; const onTimeTotal = total + 1;',
            "if (typeof onEnd === 'function') onEnd();",
            'utterance.onerror = () => {};',
            'script.onload = resolve;',
            "html += '<p>ok</p>';"
        ].join('\n'));
        assert.deepEqual(inlineHandlerOffenders([clean], base), [], 'declarations, properties and JS identifiers are not handlers');
    } finally {
        fs.rmSync(base, { recursive: true, force: true });
    }
});

test('the report image button is built from the delegated action and gets a listener', () => {
    const reports = __readReportsBundle();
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
