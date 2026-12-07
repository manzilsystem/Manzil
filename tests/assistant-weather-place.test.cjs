const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const assistant = fs.readFileSync(path.join(root, 'js/assistant.js'), 'utf8');
const fn = fs.readFileSync(path.join(root, 'supabase/functions/assistant-groq/index.ts'), 'utf8');

function loadWeatherPlace() {
    const stop = assistant.match(/const ASSISTANT_WEATHER_PLACE_STOP = (\/.*?\/);/);
    const body = assistant.match(/function assistantWeatherPlace\(normalized\) \{[\s\S]*?\n\}/);
    assert.ok(stop && body, 'assistantWeatherPlace must stay a named function in js/assistant.js');
    const factory = new Function(`const ASSISTANT_WEATHER_PLACE_STOP = ${stop[1]};${body[0]};return assistantWeatherPlace;`);
    return factory();
}

test('the weather place never swallows Arabic punctuation', () => {
    const place = loadWeatherPlace();
    // «؟» is U+061F, inside \u0600-\u06FF: it used to be captured as part of the name,
    // and the geocoder answered place_not_found for every Arabic city.
    assert.equal(place('هوا الجو بكره عامل ايه في طنطا؟'), 'طنطا');
    assert.equal(place('الجو النهارده في القاهره؟'), 'القاهره');
    assert.equal(place('الطقس في اسكندريه بكره'), 'اسكندريه');
    assert.equal(place('الجو عامل ايه'), '');
    assert.match(assistant, /normalized\.match\([^\n]*\\u0621-\\u064A/);
    assert.doesNotMatch(assistant, /normalized\.match\([^\n]*\\u0600-\\u06FF/);
});

test('the weather city comes from the building settings, with no fixed city left in code', () => {
    assert.doesNotMatch(assistant, /طنطا/, 'no hardcoded city left in the assistant');
    const groq = fs.readFileSync(path.join(root, 'js/assistant-groq.js'), 'utf8');
    assert.doesNotMatch(groq, /طنطا/);
    const builder = assistant.match(/function buildAssistantWeatherAnswer\([\s\S]*?\n\}/);
    assert.ok(builder, 'buildAssistantWeatherAnswer must stay a named function');
    assert.match(builder[0], /assistantPlaceArea\(\)/);
});

test('the weather function strips punctuation before it geocodes', () => {
    assert.match(fn, /\\u061F/);
    assert.match(fn, /body\.place[\s\S]{0,200}\.replace\(/);
});

test('the weather answer shows the figures only, with no source credit line', () => {
    // The card is the answer, not a citation: «المصدر Open-Meteo» read as clutter on a
    // phone and the owner asked for it gone. The numbers themselves are unchanged.
    const groq = fs.readFileSync(path.join(root, 'js/assistant-groq.js'), 'utf8');
    const card = groq.match(/globalThis\.assistantWeatherAnswer = async function[\s\S]*?\n        \};/);
    assert.ok(card, 'the weather card builder must stay in js/assistant-groq.js');
    assert.doesNotMatch(card[0], /Open-Meteo/);
    assert.doesNotMatch(card[0], /المصدر/);
    assert.match(card[0], /احتمال المطر/);
});
