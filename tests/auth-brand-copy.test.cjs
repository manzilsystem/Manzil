const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

// شاشة الدخول فيها لوحتين: لوحة الهوية (اللوجو + البنود + سطر الأمان) وكارت الفورم (الكيكر +
// العنوان + الوصف). الحادثة اللي الاختبار ده بيقفلها: اللوحة كانت بتعيد نفس السطر التلاتة بتوع
// الفورم حرفيًا، فالمستخدم على 1440 كان بيقرا «دخول مدير المبنى» مرتين جنب بعض.

const html = fs.readFileSync('index.html', 'utf8');
const authMarkup = html.slice(html.indexOf('id="pinLockModal"'), html.indexOf('id="managerSignupModal"'));

function block(markup, startMarker, endMarker) {
    const start = markup.indexOf(startMarker);
    assert.ok(start > -1, `missing markup: ${startMarker}`);
    const end = markup.indexOf(endMarker, start);
    assert.ok(end > start, `missing closing marker ${endMarker} after ${startMarker}`);
    return markup.slice(start, end);
}

/** نص البلوك من غير وسوم، بمسافات مطبّعة، سطر لكل عنصر نصّي. */
function textLines(markup) {
    return markup
        .replace(/<[^>]*>/g, '\n')
        .replace(/&amp;/g, '&')
        .replace(/&nbsp;/g, ' ')
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
}

const brandPanel = block(authMarkup, '<aside class="auth-brand-panel"', '</aside>');
const formHeading = block(authMarkup, '<div class="auth-form-heading">', '</div>');

test('the identity panel and the sign-in card never carry the same line of copy', () => {
    const brand = textLines(brandPanel);
    const card = textLines(formHeading);
    const shared = brand.filter((line) => card.includes(line));
    assert.deepEqual(shared, [],
        'the same copy must not appear in both panels: ' + JSON.stringify(shared));
    assert.ok(brand.length >= 5, 'the identity panel still carries its logo, benefits and trust line');
    assert.ok(card.length >= 3, 'the card still carries the kicker, the title and the hint');
});

test('every sign-in line is written once in the dialog', () => {
    // النصوص اللي كانت مكرّرة بالظبط قبل الإصلاح.
    for (const line of ['دخول مدير المبنى', 'أهلاً بيك في المنزل',
        'استخدم البريد الإلكتروني وكلمة مرور الحساب الإداري']) {
        const hits = textLines(authMarkup).filter((text) => text.startsWith(line)).length;
        assert.equal(hits, 1, `"${line}" must be written once, found ${hits}`);
    }
});

test('the identity panel keeps its own job: logo, benefits and the security line', () => {
    assert.ok(brandPanel.includes('class="auth-logo-frame"'), 'the brand logo stays in the panel');
    assert.ok(brandPanel.includes('class="auth-brand-benefits"'), 'the benefit rows stay in the panel');
    assert.ok(brandPanel.includes('class="auth-trust-note"'), 'the security line stays in the panel');
    assert.ok(!/auth-brand-(kicker|title|sub)/.test(brandPanel),
        'the panel carries no heading copy that the card already writes');
});
