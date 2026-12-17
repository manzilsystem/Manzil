const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// The receipt face is declared once, in fonts/noto-kufi-arabic.css. Registering a second
// FontFace for the same file made the browser download the same 168KB woff2 twice on the
// first export (measured on 4G: two 2.6s requests). The export asks the existing face to
// load instead, and the shell preloads the file so the request starts with the app.
test('the receipt image never registers a second FontFace for the same woff2', () => {
    const access = read('js/access.js');
    assert.doesNotMatch(access, /new FontFace\(/, 'the receipt image must reuse the CSS-declared face');
    assert.match(access, /document\.fonts\.load\(/);
    assert.match(access, /700 40px "\' \+ RECEIPT_IMAGE_FONT_FAMILY \+ \'"/);
});

test('the receipt font is still awaited before the first image is planned or drawn', () => {
    const access = read('js/access.js');
    const exportStart = access.indexOf('async function exportActiveIncomeReceiptImage');
    const body = access.slice(exportStart, exportStart + 1200);
    assert.ok(
        body.indexOf('await ensureReceiptImageFont()') < body.indexOf('drawReceiptImage(buildReceiptImagePlan'),
        'the font must settle before the layout pass measures and the paint pass draws'
    );
    assert.match(access, /if \(!loaded\) receiptImageFontPromise = null;/, 'a failed load must be retried by the next export');
});

// A preload only helps when it asks for the exact URL the export waits on. The builder
// stamps the preload with ?v= while the @font-face src stays unversioned, so a preload
// here downloads a second copy of the same file instead of warming the one used (measured
// on 4G: two 168KB requests). The face is fetched once, through the CSS declaration.
test('the shell does not preload a second, differently-versioned copy of the receipt face', () => {
    const template = read('src/index.template.html');
    const css = read('fonts/noto-kufi-arabic.css');
    assert.match(css, /src: url\('\.\/noto-kufi-arabic\.woff2'\) format\('woff2'\)/);
    assert.doesNotMatch(template, /rel="preload" href="fonts\/noto-kufi-arabic\.woff2/);
});
