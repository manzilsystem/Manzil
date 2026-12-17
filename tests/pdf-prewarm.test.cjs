const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const shared = fs.readFileSync(path.join(root, 'js', 'reports', 'core', 'shared.js'), 'utf8');

/** دالة كاملة من المصدر بموازنة الأقواس (زي ما هي، من غير أي تعديل). */
function extractFunction(source, name) {
    const marker = 'function ' + name + '(';
    let start = source.indexOf(marker);
    if (start < 0) throw new Error('missing function ' + name);
    if (source.slice(start - 6, start) === 'async ') start -= 6;
    const open = source.indexOf('{', start);
    let depth = 0;
    for (let index = open; index < source.length; index += 1) {
        const char = source[index];
        if (char === '{') depth += 1;
        else if (char === '}') {
            depth -= 1;
            if (depth === 0) return source.slice(start, index + 1);
        }
    }
    throw new Error('unbalanced function ' + name);
}

function extractConst(source, name) {
    const marker = 'const ' + name + ' =';
    const start = source.indexOf(marker);
    if (start < 0) throw new Error('missing const ' + name);
    return source.slice(start, source.indexOf(';\n', start) + 1);
}

function extractLet(source, name) {
    const marker = 'let ' + name + ' =';
    const start = source.indexOf(marker);
    if (start < 0) throw new Error('missing let ' + name);
    return source.slice(start, source.indexOf(';\n', start) + 1);
}

/**
 * بيشغّل دالة التسخين الحقيقية من js/app.js في سياق معزول، بمصادر شبكة وهمية،
 * عشان الاختبار يعدّ التحميلات نفسها مش يقرا الكود بالـregex بس.
 */
function makeHarness(options = {}) {
    const state = { scripts: [], idle: [], fontLoads: 0, html2pdf: false };
    const head = {
        appendChild(script) {
            state.scripts.push(script);
            // المتصفح بينفّذ الحزمة قبل onload؛ هنا بنحاكي نفس الترتيب.
            queueMicrotask(() => {
                state.html2pdf = true;
                sandbox.window.html2pdf = () => {};
                if (typeof script.onload === 'function') script.onload();
            });
        }
    };
    const sandbox = {
        window: { MANZIL_RELEASE: 'manzil-testrelease' },
        navigator: options.connection === undefined ? {} : { connection: options.connection },
        document: {
            fonts: { load: () => { state.fontLoads += 1; return Promise.resolve([]); } },
            createElement: () => ({ src: '', async: false, fetchPriority: 'auto', onload: null, onerror: null }),
            head
        },
        requestIdleCallback: (callback) => { state.idle.push(callback); return state.idle.length; },
        setTimeout: (callback) => { state.idle.push(callback); return state.idle.length; },
        console,
        Promise,
        queueMicrotask
    };
    if (options.loadReportPdfFonts !== false) {
        sandbox.loadReportPdfFonts = async () => { state.fontLoads += 1; };
    }
    vm.createContext(sandbox);
    vm.runInContext([
        extractLet(app, 'pdfLibraryPromise'),
        extractFunction(app, 'loadPdfLibrary'),
        extractFunction(app, 'ensurePdfLibrary'),
        extractConst(app, 'PDF_PREWARM_IDLE_TIMEOUT_MS'),
        extractConst(app, 'PDF_PREWARM_FALLBACK_DELAY_MS'),
        extractConst(app, 'PDF_PREWARM_FONT_WEIGHTS'),
        extractConst(app, 'PDF_PREWARM_FONT_SAMPLE'),
        extractLet(app, 'pdfPrewarmState'),
        extractFunction(app, 'pdfPrewarmAllowed'),
        extractFunction(app, 'prewarmPdfFonts'),
        extractFunction(app, 'prewarmPdfExport')
    ].join('\n\n'), sandbox, { filename: 'js/app.js#prewarm' });

    /** بينفّذ كل ما اتحجز في وقت خامل (idle callbacks) ويسيب الوعود تتحل. */
    const flushIdle = async () => {
        const queued = state.idle.splice(0);
        queued.forEach(callback => callback({ didTimeout: false, timeRemaining: () => 0 }));
        await new Promise(resolve => setImmediate(resolve));
        await new Promise(resolve => setImmediate(resolve));
    };
    return { sandbox, state, flushIdle };
}

test('التسخين بيتنفّذ مرة واحدة بس مهما اتنادى', async () => {
    const { sandbox, state, flushIdle } = makeHarness();
    sandbox.prewarmPdfExport();
    sandbox.prewarmPdfExport();
    sandbox.prewarmPdfExport();
    await flushIdle();
    assert.equal(state.scripts.length, 1, 'الحزمة تتحمّل مرة واحدة');
    assert.equal(state.fontLoads, 1, 'الخطوط تتسخّن مرة واحدة');
    // نداء رابع بعد ما خلص ما بيعملش أي حاجة تانية.
    sandbox.prewarmPdfExport();
    await flushIdle();
    assert.equal(state.scripts.length, 1);
    assert.equal(state.fontLoads, 1);
});

test('التسخين بيعيد نفس وعد التصدير: ضغطة تصدير في نص التسخين مابتكررش التحميل', async () => {
    const { sandbox, state, flushIdle } = makeHarness();
    sandbox.prewarmPdfExport();
    // المستخدم ضغط تصدير قبل ما وقت الخمول يوصل.
    await sandbox.ensurePdfLibrary();
    assert.equal(state.scripts.length, 1, 'التصدير حمّل الحزمة');
    await flushIdle();
    assert.equal(state.scripts.length, 1, 'التسخين لقى الحزمة موجودة فما حمّلهاش تاني');
    // والعكس: تسخين جاري والتصدير بيستنى نفس الوعد.
    const second = makeHarness();
    second.sandbox.prewarmPdfExport();
    const warm = second.flushIdle();
    const [exported] = await Promise.all([second.sandbox.ensurePdfLibrary(), warm]);
    assert.equal(second.state.scripts.length, 1);
    assert.equal(exported, undefined);
});

test('التسخين بيتخطّى على Save-Data أو اتصال بطيء', async () => {
    for (const connection of [{ saveData: true, effectiveType: '4g' }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }, { effectiveType: '3g' }]) {
        const { sandbox, state, flushIdle } = makeHarness({ connection });
        sandbox.prewarmPdfExport();
        await flushIdle();
        assert.equal(state.scripts.length, 0, 'مفيش تحميل على ' + JSON.stringify(connection));
        assert.equal(state.fontLoads, 0);
    }
    // اتصال سريع أو مش معروف: التسخين بيمشي عادي.
    for (const connection of [{ effectiveType: '4g' }, undefined]) {
        const { sandbox, state, flushIdle } = makeHarness({ connection });
        sandbox.prewarmPdfExport();
        await flushIdle();
        assert.equal(state.scripts.length, 1, 'التسخين بيمشي على ' + JSON.stringify(connection));
    }
});

test('التسخين بيطلب الحزمة بمسارها المُبصَّم وبأولوية منخفضة', async () => {
    const { sandbox, state, flushIdle } = makeHarness();
    sandbox.prewarmPdfExport();
    await flushIdle();
    assert.equal(state.scripts[0].src, 'vendor/html2pdf.bundle.min.js?v=manzil-testrelease');
    assert.equal(state.scripts[0].fetchPriority, 'low');
    // من غير بصمة (نسخة قديمة من الصفحة) المسار يفضل صالح.
    const bare = makeHarness();
    bare.sandbox.window.MANZIL_RELEASE = '';
    bare.sandbox.prewarmPdfExport();
    await bare.flushIdle();
    assert.equal(bare.state.scripts[0].src, 'vendor/html2pdf.bundle.min.js');
});

test('فشل التسخين مابيسيبش التصدير مكسور', async () => {
    const { sandbox, state, flushIdle } = makeHarness();
    sandbox.prewarmPdfExport();
    await flushIdle();
    // نفس الوعد اللي فشل بيتصفّر، فالتصدير بيحاول من جديد.
    const failed = makeHarness();
    failed.sandbox.document.head.appendChild = script => {
        failed.state.scripts.push(script);
        queueMicrotask(() => { if (typeof script.onerror === 'function') script.onerror(); });
    };
    failed.sandbox.prewarmPdfExport();
    await failed.flushIdle();
    assert.equal(failed.state.scripts.length, 1);
    await assert.rejects(() => failed.sandbox.ensurePdfLibrary());
    assert.equal(state.scripts.length, 1);
});

test('التسخين بيتنادى من إقلاع التطبيق مرة واحدة، وأوزان الخطوط مطابقة للي التصدير بيحمّله', () => {
    const calls = app.match(/^\s*prewarmPdfExport\(\);\s*$/gm) || [];
    assert.equal(calls.length, 1, 'نداء واحد بس في js/app.js');
    assert.match(app, /if \(window\.manzilShellReady\) await window\.manzilShellReady;[\s\S]{0,200}prewarmPdfExport\(\);/);
    // نقطة الدخول اللي كل مسارات التصدير بتنادي عليها باقية بلا وسائط.
    assert.match(app, /function ensurePdfLibrary\(\) \{\s*\n\s*return loadPdfLibrary\('high'\);\s*\n\}/);
    // نفس أوزان Cairo اللي loadReportPdfFonts بتفكها قبل الرسم.
    const weights = extractConst(shared, 'REPORT_PDF_FONT_WEIGHTS');
    const prewarmWeights = extractConst(app, 'PDF_PREWARM_FONT_WEIGHTS');
    assert.equal(prewarmWeights.replace('PDF_PREWARM_FONT_WEIGHTS', ''), weights.replace('REPORT_PDF_FONT_WEIGHTS', ''));
});

test('حزمة التصدير متخزّنة بالبصمة اللي التطبيق بيطلبها، ومش بتتحمّل على اتصال بطيء', () => {
    const cache = sw.match(/const CACHE_NAME = '(manzil-[0-9a-f]{10})'/);
    assert.ok(cache, 'CACHE_NAME must carry the derived release id');
    const optional = sw.match(/const OPTIONAL_SHELL = \[([\s\S]*?)\];/);
    assert.ok(optional, 'OPTIONAL_SHELL must exist');
    assert.match(
        optional[1],
        new RegExp("'\\./vendor/html2pdf\\.bundle\\.min\\.js\\?v=" + cache[1] + "'"),
        'الحزمة لازم تتحمل نفس البصمة اللي js/app.js بيبنيها من window.MANZIL_RELEASE'
    );
    assert.ok(fs.existsSync(path.join(root, 'vendor', 'html2pdf.bundle.min.js')), 'الحزمة موجودة في الريبو');
    // install بيفحص نوع الاتصال قبل المجموعة الاختيارية، وبيسيب الأصل الغائب ما يفشّلش التثبيت.
    assert.match(sw, /function shellWorthPreloading\(\)/);
    assert.match(sw, /shellWorthPreloading\(\) \? cacheShellAssets\(cache, OPTIONAL_SHELL/);
    assert.match(sw, /cacheShellAssets\(cache, APP_SHELL, 'reload'\)/);
    assert.ok(!sw.includes('cache.addAll'), 'cache.addAll aborts the whole install on one 404');
});
