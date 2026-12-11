const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// كل تقرير في مركز التقارير لازم يطلع بنفس التلاتة: PDF (الأساسي) وExcel وصورة.
// زر الصورة بيتولد تلقائيًا جنب زر الـPDF، فالشرط الحقيقي إن كل بانل فيه زر PDF
// بالاسم اللي مولّد الصورة بيدوّر عليه، وزر Excel.
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/partials/main-tabs.html'), 'utf8');
const reports = fs.readFileSync(path.join(root, 'js/reports.js'), 'utf8');

const panels = html.split(/(?=<div id="[A-Za-z]+" class="report-panel)/).slice(1).map(chunk => {
    const id = /^<div id="([A-Za-z]+)"/.exec(chunk)[1];
    const title = (/class="report-card-title"[^>]*>([^<]+)</.exec(chunk) || [])[1] || id;
    return { id, title, chunk };
});

test('كل تقرير عنده زر PDF بالاسم اللي زر الصورة بيتبني عليه', () => {
    assert.ok(panels.length >= 18, 'لقيت ' + panels.length + ' بانل تقرير');
    for (const panel of panels) {
        const ids = [...panel.chunk.matchAll(/<button[^>]*id="([A-Za-z0-9_]+)"/g)].map(m => m[1]);
        const pdfIds = ids.filter(id => /(?:PdfBtn|PdfButton)$/.test(id));
        assert.ok(pdfIds.length > 0, panel.title + ' مالوش زر PDF');
    }
});

test('كل تقرير عنده زر Excel', () => {
    for (const panel of panels) {
        const ids = [...panel.chunk.matchAll(/<button[^>]*id="([A-Za-z0-9_]+)"/g)].map(m => m[1]);
        assert.ok(ids.some(id => /Excel/.test(id)), panel.title + ' مالوش زر Excel');
    }
});

test('مولّد زر الصورة بيغطي الشكلين PdfBtn وPdfButton', () => {
    assert.match(reports, /querySelectorAll\('button\[id\$="PdfBtn"\], button\[id\$="PdfButton"\]'\)/);
});
