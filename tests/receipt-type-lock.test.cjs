const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const access = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');
const style = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');

/* The receipt face, its sizes and its spacing are locked on purpose. On 8 December
   2026 Mohamed Adel sent the receipt image the app exports and asked for it to be
   fixed: "عايزك تثبت خط الإيصالات يبقى نفس الخط اللي في الصورة دي", and again that the
   same face and size are what keep a receipt readable on a phone. Every value below is
   the one that image was drawn with; the note is docs/receipt-type-lock.md.
   A failing assertion here is not a formatting preference — it changes what every
   owner receives, so it needs his explicit request, not a cleanup. */
const LOCKED = {
    family: 'Noto Kufi Arabic',
    width: 1080,
    // 1.5 instead of 2: product decision on 17 December 2026 (recorded in the conversation).
    // after a measurement showed the 2160px canvas paid 340-380ms of PNG encoding for
    // pixels no phone screen shows. The face, the sizes and the spacing are unchanged.
    scale: 1.5,
    spacing: { inset: 62, row: 96, tableHead: 60, tableRow: 66 },
    sizes: {
        building: [56, 50, 44, 38],
        badge: 37,
        subtitle: 34,
        amount: [150, 132, 114, 96],
        pill: 36,
        caption: 30,
        rowLabel: 35,
        rowValue: [47, 41, 35, 29],
        sectionTitle: 40,
        tableLabel: 33,
        tableValue: [38, 33, 28],
        notes: 36,
        notesTitle: 32,
        noteLine: 52,
        prior: 33,
        stripLabel: 33,
        stripRef: 44,
        footer: 33,
        source: 25
    }
};

const LOCK_NOTE = 'The receipt type is locked on purpose (Mohamed Adel, 8 Dec 2026: the exported receipt image must stay the reference). '
    + 'Changing it changes every receipt an owner receives; see docs/receipt-type-lock.md.';

/** The frozen RECEIPT_TYPE object as the app builds it, evaluated from the source. */
function receiptType() {
    const start = access.indexOf('const RECEIPT_TYPE = Object.freeze({');
    assert.ok(start >= 0, `RECEIPT_TYPE is gone. ${LOCK_NOTE}`);
    const open = access.indexOf('{', start);
    let depth = 0;
    let end = -1;
    for (let index = open; index < access.length; index += 1) {
        const char = access[index];
        if (char === '{') depth += 1;
        else if (char === '}') {
            depth -= 1;
            if (depth === 0) { end = index + 1; break; }
        }
    }
    assert.ok(end > open, `RECEIPT_TYPE is not a closed object literal. ${LOCK_NOTE}`);
    const literal = access.slice(open, end);
    return vm.runInNewContext(`(${literal})`);
}

test('the receipt face is Noto Kufi Arabic, the face the exported image was drawn in', () => {
    const type = receiptType();
    assert.equal(type.family, LOCKED.family, LOCK_NOTE);
    assert.equal(type.width, LOCKED.width, LOCK_NOTE);
    assert.equal(type.scale, LOCKED.scale, LOCK_NOTE);
    assert.match(type.fallback, /Tahoma/, `The fallback stack must stay after the face, never before it. ${LOCK_NOTE}`);
});

test('the receipt sizes are the sizes of the reference image', () => {
    const type = receiptType();
    for (const [key, value] of Object.entries(LOCKED.sizes)) {
        assert.deepEqual(JSON.parse(JSON.stringify(type.sizes[key])), value, `receipt size "${key}" changed. ${LOCK_NOTE}`);
    }
});

test('the receipt spacing is the spacing of the reference image', () => {
    const type = receiptType();
    for (const [key, value] of Object.entries(LOCKED.spacing)) {
        assert.equal(type.spacing[key], value, `receipt spacing "${key}" changed. ${LOCK_NOTE}`);
    }
});

test('the paint pass reads the locked sizes instead of literals of its own', () => {
    const paint = access.slice(access.indexOf('function paintReceiptImage'), access.indexOf('function receiptImageHeight'));
    assert.match(paint, /RECEIPT_TYPE\.sizes\.amount/, `The amount must come from the locked sizes. ${LOCK_NOTE}`);
    assert.match(paint, /RECEIPT_TYPE\.sizes\.rowLabel/, `The row labels must come from the locked sizes. ${LOCK_NOTE}`);
    assert.match(paint, /RECEIPT_TYPE\.sizes\.rowValue/, `The row values must come from the locked sizes. ${LOCK_NOTE}`);
    // A literal size in the sheet is a second source of truth for the receipt's type.
    const literals = paint.match(/\bsize:\s*\d+/g) || [];
    assert.deepEqual(literals, [], `A literal font size came back to the receipt image. ${LOCK_NOTE}`);
});

test('every receipt surface is set in the one receipt face', () => {
    assert.match(style, /--font-receipt:\s*'Noto Kufi Arabic'/, `The receipt face token is gone from css/style.css. ${LOCK_NOTE}`);
    assert.match(style, /#incomeReceiptModal :is\(#incomeReceiptTitle, #incomeReceiptSubtitle, #incomeReceiptContent\),\s*\.ow-rcpt \{ font-family: var\(--font-receipt\); \}/,
        `The receipt modal and the owner receipt entries must use the receipt face. ${LOCK_NOTE}`);
});

test('the printed receipt and the exported image are drawn in the same face', () => {
    const documentBody = access.slice(access.indexOf('function buildReceiptDocumentBody'), access.indexOf('function openReceiptPrintWindow'));
    assert.match(documentBody, /@font-face \{ font-family:'Noto Kufi Arabic'/, `The printed receipt no longer declares the receipt face. ${LOCK_NOTE}`);
    assert.match(documentBody, /font-family:'Noto Kufi Arabic',Tahoma,Arial,sans-serif/, `The printed receipt must be set in the receipt face. ${LOCK_NOTE}`);
    assert.match(documentBody, /new URL\('fonts\/noto-kufi-arabic\.woff2', document\.baseURI\)\.href/,
        `The print window is written into about:blank, so the face needs an absolute URL. ${LOCK_NOTE}`);
    assert.match(access, /const RECEIPT_IMAGE_FONT_FAMILY = RECEIPT_TYPE\.family;/, `The exported image must take its face from the lock. ${LOCK_NOTE}`);
});

test('the print window never prints before the receipt face has loaded', () => {
    const printWindow = access.slice(access.indexOf('function openReceiptPrintWindow'), access.indexOf('function getOwnerManagerWhatsAppPhone'));
    assert.match(printWindow, /document\.fonts\.ready/, `Printing must wait for the face, or the sheet goes out in the fallback font. ${LOCK_NOTE}`);
    assert.match(printWindow, /printed = true/, `Printing must happen once, even if both the font gate and its timeout fire. ${LOCK_NOTE}`);
});
