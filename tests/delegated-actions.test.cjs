const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

// حارس الأزرار الميتة: أي `data-action` مش مسجّل في `DELEGATED_ACTIONS` بيتجاهل بصمت،
// فالزر بيدوس ومفيش حاجة بتحصل ومفيش إيرور. التيست ده بيفشل قبل ما الباج يوصل المستخدم.
const root = path.join(__dirname, '..');
const appSource = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');

function readSet(name) {
    const start = appSource.indexOf('const ' + name + ' = new Set([');
    assert.ok(start >= 0, 'missing ' + name);
    const end = appSource.indexOf(']);', start);
    assert.ok(end > start, name + ' is not closed');
    return new Set([...appSource.slice(start, end).matchAll(/'([A-Za-z0-9_]+)'/g)].map(match => match[1]));
}

const delegated = readSet('DELEGATED_ACTIONS');
const assistantOwned = readSet('ASSISTANT_OWNED_ACTIONS');

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'vendor') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(html|js|cjs)$/.test(entry.name)) out.push(full);
    }
    return out;
}

const sources = walk(path.join(root, 'src'))
    .concat(walk(path.join(root, 'js')))
    .concat([path.join(root, 'index.html')].filter(file => fs.existsSync(file)));

// كل الأكشنات المكتوبة في الماركب أو في قوالب JS. القيم الديناميكية (${…}) مستثناة لأنها مش معروفة وقت البناء.
const actionPattern = /data-action\s*=\s*(?:"([^"$`{]+)"|'([^'$`{]+)')/g;
const used = new Map();
for (const file of sources) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(actionPattern)) {
        const action = (match[1] || match[2] || '').trim();
        if (!action) continue;
        const rel = path.relative(root, file);
        if (!used.has(action)) used.set(action, new Set());
        used.get(action).add(rel);
    }
}

test('every data-action in the app is registered in DELEGATED_ACTIONS', () => {
    const missing = [...used.entries()]
        .filter(([action]) => !delegated.has(action) && !assistantOwned.has(action))
        .sort((a, b) => a[0].localeCompare(b[0]));
    assert.deepEqual(
        missing.map(([action, files]) => `${action} (${[...files].join(', ')})`),
        [],
        'أزرار مش مسجّلة: بيانات data-action دي مش في DELEGATED_ACTIONS، فهي بتتجاهل بصمت'
    );
});

test('every action used in the markup resolves to a global function', () => {
    const globals = new Set();
    for (const file of sources) {
        const text = fs.readFileSync(file, 'utf8');
        for (const match of text.matchAll(/window\.([A-Za-z0-9_]+)\s*=/g)) globals.add(match[1]);
        for (const match of text.matchAll(/^(?:async\s+)?function ([A-Za-z0-9_]+)\s*\(/gm)) globals.add(match[1]);
    }
    // أكشنات المساعد بتتحمّل عند أول ضغطة من ملف تاني، فمش مطلوب نلاقيها هنا.
    const unresolved = [...used.keys()]
        .filter(action => !assistantOwned.has(action) && !globals.has(action))
        .sort();
    assert.deepEqual(unresolved, [], 'أكشنات مسجّلة بس من غير دالة عالمية بنفس الاسم');
});
