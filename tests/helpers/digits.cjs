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

// عدد + معدود: الدوال نفسها من js/state.js (مصدر واحد للقاعدة)، في سياق مستقل.
const countCtx = vm.createContext({});
vm.runInContext(
    source
    + '\nthis.arCountLabel = arCountLabel; this.arMonthsLabel = arMonthsLabel; this.arPaymentsLabel = arPaymentsLabel;'
    + ' this.arUnitsLabel = arUnitsLabel; this.arDaysLabel = arDaysLabel; this.arItemsLabel = arItemsLabel;'
    + ' this.arItemsExtraLabel = arItemsExtraLabel; this.arMinutesLabel = arMinutesLabel; this.AR_COUNT_FORMS = AR_COUNT_FORMS;',
    countCtx,
    { filename: 'js/state.js' }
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
    fmtMoney: value => `${ctx.fmtMoneyExact(value)} ج.م`,
    formatOverdueDuration: ctx.formatOverdueDuration,
    toArabicDigitsMessage: ctx.toArabicDigitsMessage,
    formatApartmentLabel: ctx.formatApartmentLabel,
    formatApartmentLabelMessage: ctx.formatApartmentLabelMessage,
    incomeReceiptReference: ctx.incomeReceiptReference,
    arCountLabel: countCtx.arCountLabel,
    arMonthsLabel: countCtx.arMonthsLabel,
    arPaymentsLabel: countCtx.arPaymentsLabel,
    arUnitsLabel: countCtx.arUnitsLabel,
    arDaysLabel: countCtx.arDaysLabel,
    arItemsLabel: countCtx.arItemsLabel,
    arItemsExtraLabel: countCtx.arItemsExtraLabel,
    arMinutesLabel: countCtx.arMinutesLabel,
    AR_COUNT_FORMS: countCtx.AR_COUNT_FORMS,
    // Sandboxes only need the current time; the Cairo/server clock logic has its own tests.
    appNow: () => new Date(),
    // The sandboxes stub fmtNum, so the document wrapper only needs to run the builder.
    withRawDigits: build => build()
};
