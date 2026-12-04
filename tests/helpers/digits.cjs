// Real digit helpers from js/state.js for test sandboxes that stub fmtNum.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'state.js'), 'utf8');
const start = source.indexOf('function toArabicDigits');
const end = source.indexOf('function arabicCount');
const raw = source.slice(start, end);
const block = raw.slice(0, raw.lastIndexOf('/**'));
const ctx = vm.createContext({});
vm.runInContext(block + '\nthis.toArabicDigits = toArabicDigits; this.toLatinDigits = toLatinDigits; this.fmtNumRaw = fmtNumRaw; this.fmtNum = fmtNum; this.fmtMoneyExact = fmtMoneyExact; this.displayMonth = displayMonth; this.latinIdentifierDigits = latinIdentifierDigits; this.analyzePhone = analyzePhone; this.phoneProblemText = phoneProblemText; this.findPhoneDuplicates = findPhoneDuplicates;', ctx);

module.exports = {
    toArabicDigits: ctx.toArabicDigits,
    toLatinDigits: ctx.toLatinDigits,
    fmtNumRaw: ctx.fmtNumRaw,
    displayMonth: ctx.displayMonth,
    latinIdentifierDigits: ctx.latinIdentifierDigits,
    analyzePhone: ctx.analyzePhone,
    phoneProblemText: ctx.phoneProblemText,
    findPhoneDuplicates: ctx.findPhoneDuplicates,
    fmtNumDisplay: ctx.fmtNum,
    fmtMoneyExact: ctx.fmtMoneyExact,
    // Sandboxes only need the current time; the Cairo/server clock logic has its own tests.
    appNow: () => new Date(),
    // The sandboxes stub fmtNum, so the document wrapper only needs to run the builder.
    withRawDigits: build => build()
};
