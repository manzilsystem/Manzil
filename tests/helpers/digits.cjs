// Real helpers from js/state.js for test sandboxes that stub fmtNum.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'state.js'), 'utf8');
const start = source.indexOf('function toArabicDigits');
const end = source.indexOf('function arabicCount');
const raw = source.slice(start, end);
const block = raw.slice(0, raw.lastIndexOf('/**'));
// Two standalone helpers that live further down state.js and carry no other globals.
const standalone = name => {
    const from = source.indexOf(`function ${name}`);
    const to = source.indexOf('\n}', from) + 2;
    return source.slice(from, to);
};
const ctx = vm.createContext({});
vm.runInContext(
    block
    + '\n' + standalone('formatOverdueDuration')
    + '\n' + standalone('formatApartmentLabel')
    + '\n' + standalone('formatApartmentLabelMessage')
    + '\n' + standalone('incomeReceiptReference')
    + '\nthis.toArabicDigits = toArabicDigits; this.toLatinDigits = toLatinDigits; this.fmtNumRaw = fmtNumRaw; this.fmtNum = fmtNum; this.fmtNumMessage = fmtNumMessage; this.fmtMoneyExact = fmtMoneyExact; this.displayMonth = displayMonth; this.latinIdentifierDigits = latinIdentifierDigits; this.analyzePhone = analyzePhone; this.phoneProblemText = phoneProblemText; this.findPhoneDuplicates = findPhoneDuplicates; this.formatOverdueDuration = formatOverdueDuration; this.incomeReceiptReference = incomeReceiptReference; this.toArabicDigitsMessage = toArabicDigitsMessage; this.formatApartmentLabel = formatApartmentLabel; this.formatApartmentLabelMessage = formatApartmentLabelMessage;',
    ctx
);

module.exports = {
    toArabicDigits: ctx.toArabicDigits,
    toLatinDigits: ctx.toLatinDigits,
    fmtNumRaw: ctx.fmtNumRaw,
    fmtNumMessage: ctx.fmtNumMessage,
    displayMonth: ctx.displayMonth,
    latinIdentifierDigits: ctx.latinIdentifierDigits,
    analyzePhone: ctx.analyzePhone,
    phoneProblemText: ctx.phoneProblemText,
    findPhoneDuplicates: ctx.findPhoneDuplicates,
    fmtNumDisplay: ctx.fmtNum,
    fmtMoneyExact: ctx.fmtMoneyExact,
    formatOverdueDuration: ctx.formatOverdueDuration,
    toArabicDigitsMessage: ctx.toArabicDigitsMessage,
    formatApartmentLabel: ctx.formatApartmentLabel,
    formatApartmentLabelMessage: ctx.formatApartmentLabelMessage,
    incomeReceiptReference: ctx.incomeReceiptReference,
    // Sandboxes only need the current time; the Cairo/server clock logic has its own tests.
    appNow: () => new Date(),
    // The sandboxes stub fmtNum, so the document wrapper only needs to run the builder.
    withRawDigits: build => build()
};
