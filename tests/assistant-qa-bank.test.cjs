const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const bank = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'fixtures', 'assistant-qa-bank.json'), 'utf8'));
const scenarios = bank.scenarios;

test('the question bank covers every audience and every section of the app', () => {
    assert.ok(scenarios.length >= 60, `the bank needs at least 60 scenarios, found ${scenarios.length}`);
    const categories = new Set(scenarios.map(item => item.category));
    for (const category of ['تحصيل', 'متأخرات', 'مصروفات', 'خزينة', 'شقق', 'صيانة', 'تقارير', 'مالك', 'ساكن', 'مش في البيانات']) {
        assert.ok(categories.has(category), `the bank is missing the ${category} section`);
    }
    const audiences = new Set(scenarios.map(item => item.audience));
    for (const audience of ['manager', 'owner', 'resident']) {
        assert.ok(audiences.has(audience), `the bank has no ${audience} question`);
    }
});

test('every scenario is a real question with a stable id and a known expectation', () => {
    const ids = new Set();
    const questions = new Set();
    for (const item of scenarios) {
        assert.match(item.id, /^[^\s]+-\d+$/, `${item.question} needs a stable id`);
        assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
        ids.add(item.id);
        assert.ok(item.question.trim().length >= 4, `${item.id} has no real question`);
        assert.ok(!questions.has(item.question), `duplicate question: ${item.question}`);
        questions.add(item.question);
        assert.ok(['answer', 'fixed'].includes(item.expected), `${item.id} has an unknown expectation`);
        assert.ok(['manager', 'owner', 'resident'].includes(item.audience), `${item.id} has an unknown audience`);
    }
});

test('a question that is not in the data expects the fixed line and nothing else', () => {
    const offData = scenarios.filter(item => item.category === 'مش في البيانات');
    assert.ok(offData.length >= 6, 'the out-of-data section needs at least six scenarios');
    for (const item of offData) assert.equal(item.expected, 'fixed', `${item.question} must expect the fixed line`);

    const functionSource = fs.readFileSync(path.join(root, 'supabase', 'functions', 'assistant-groq', 'index.ts'), 'utf8');
    assert.ok(
        functionSource.includes('معنديش المعلومة دي، هسأل الإدارة وأرد على حضرتك.'),
        'the fixed line must live in the function'
    );
    assert.match(functionSource, /if \(answerId === 'unknown'\) return json\(200, \{ content: FIXED_NO_INFO_REPLY/,
        'an unknown question returns the fixed line before any model call');
    assert.match(functionSource, /NO_INFO_REPLY\.test\(line\) \? FIXED_NO_INFO_REPLY : line/,
        'a reply that admits it has no information is replaced by the fixed line');
});

test('the bank keeps the manager and the owner apart', () => {
    const manager = scenarios.filter(item => item.audience === 'manager');
    const owner = scenarios.filter(item => item.audience === 'owner');
    assert.ok(manager.length >= 40, 'the manager is the main user of the assistant');
    assert.ok(owner.length >= 6, 'owners need their own questions');
    for (const item of owner) {
        assert.ok(!/باشا/.test(item.question), `${item.question} speaks to an owner like the manager`);
    }
});
