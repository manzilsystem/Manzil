// نفس مساعد أسماء الأدوار اللي في js/state.js، متاح للاختبارات اللي بتشغّل الملفات في sandbox
// من غير ما تحمّل state.js كله.
const fs = require('node:fs');
const path = require('node:path');

const state = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'state.js'), 'utf8');
const source = state.slice(state.indexOf('const AR_FLOOR_ORDINALS'), state.indexOf('function toLatinDigits'));
const toArabicDigits = value => String(value ?? '').replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);

const { floorBandLabel, arFloorOrdinal } = new Function('toArabicDigits', `${source}\nreturn { floorBandLabel, arFloorOrdinal };`)(toArabicDigits);

module.exports = { floorBandLabel, arFloorOrdinal, floorHelpers: { floorBandLabel, arFloorOrdinal } };
