const assert = require('node:assert/strict');
const test = require('node:test');
const digits = require('./helpers/digits.cjs');

// في نص عربي (RTL) علامة الطرح بتتنقل لآخر الرقم وتبان كأنها شرطة زيادة بعد الوحدة،
// فالمبالغ السالبة بتتحط في عزل LTR (U+2066 … U+2069). دي حماية للعرض بس.
const LRI = '\u2066';
const PDI = '\u2069';

test('a negative amount keeps its minus on the left of the first digit', () => {
    assert.equal(digits.fmtMoneyExact(-1234.5), `${LRI}-١٬٢٣٤٫٥٠${PDI}`);
    assert.equal(digits.fmtMoneyExact(-150), `${LRI}-١٥٠${PDI}`);
    assert.equal(digits.fmtMoneyExact(-0.5), `${LRI}-٠٫٥٠${PDI}`);
    assert.equal(digits.fmtNumDisplay(-1234.5), `${LRI}-١٬٢٣٤٫٥${PDI}`);
});

test('a positive amount, zero and an empty value stay exactly as they were', () => {
    assert.equal(digits.fmtMoneyExact(1234.5), '١٬٢٣٤٫٥٠');
    assert.equal(digits.fmtMoneyExact(150), '١٥٠');
    assert.equal(digits.fmtMoneyExact(0), '٠');
    assert.equal(digits.fmtMoneyExact(null), '٠');
    assert.equal(digits.fmtNumDisplay(1234.5), '١٬٢٣٤٫٥');
    assert.equal(digits.fmtNumDisplay(0), '٠');
    for (const text of [digits.fmtMoneyExact(1234.5), digits.fmtMoneyExact(0), digits.fmtNumDisplay(12)]) {
        assert.equal(text.includes(LRI) || text.includes(PDI), false, `no isolation marks on ${text}`);
    }
});

test('the currency suffix stays outside the isolation so the amount reads as one unit', () => {
    assert.equal(`${digits.fmtMoneyExact(-150)} ج.م`, `${LRI}-١٥٠${PDI} ج.م`);
});
