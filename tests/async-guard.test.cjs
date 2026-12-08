const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

function listJsFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...listJsFiles(full));
        else if (entry.name.endsWith('.js')) out.push(full);
    }
    return out.sort();
}

const ASYNC_PATTERNS = [
    /async\s+function\s+([A-Za-z_$][\w$]*)\s*\(/g,
    /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*async\b/g,
    /^\s{0,12}async\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/gm,
    /([A-Za-z_$][\w$]*)\s*:\s*async\s*(?:function|\()/g
];

/** Names of functions declared `async` in the given sources. */
function collectAsyncNames(sources) {
    const names = new Set();
    for (const text of sources.values()) {
        for (const pattern of ASYNC_PATTERNS) {
            pattern.lastIndex = 0;
            let match;
            while ((match = pattern.exec(text)) !== null) names.add(match[1]);
        }
    }
    return names;
}

function closingParen(text, openIndex) {
    let depth = 0;
    for (let i = openIndex; i < text.length; i += 1) {
        if (text[i] === '(') depth += 1;
        else if (text[i] === ')') {
            depth -= 1;
            if (depth === 0) return i;
        }
    }
    return -1;
}

function lineOf(text, index) {
    return text.slice(0, index).split('\n').length;
}

function callPattern(name) {
    return new RegExp(`(?<![\\w$.])${name}\\s*\\(`, 'g');
}

const AWAITED = /(await\s+|return\s+|void\s+|\.then\s*\(\s*)$/;

/**
 * The incident class: an async call whose promise is used directly as a truth value,
 * compared, or pasted into a string. A promise is always truthy, so a "the reason is
 * required" check passes even when the caller cancelled.
 */
function findMisusedPromises(text, asyncNames) {
    const problems = [];
    for (const name of asyncNames) {
        const call = callPattern(name);
        let match;
        while ((match = call.exec(text)) !== null) {
            const before = text.slice(Math.max(0, match.index - 80), match.index);
            if (AWAITED.test(before)) continue;
            const open = match.index + name.length;
            const close = closingParen(text, open);
            const after = close < 0 ? '' : text.slice(close + 1, close + 24);
            const lineStart = text.lastIndexOf('\n', match.index) + 1;
            const line = text.slice(lineStart, text.indexOf('\n', match.index));

            if (/(\bif\s*\(|\bwhile\s*\(|!\s*|&&\s*|\|\|\s*)$/.test(before)) {
                problems.push({ name, line, reason: 'promise used as a truth value' });
                continue;
            }
            if (/^\s*(===|!==|==|!=|&&|\|\||\?)/.test(after)) {
                problems.push({ name, line, reason: 'promise compared or combined' });
                continue;
            }
            if (/(\$\{|\+\s*)$/.test(before) || (/(\+|\()\s*$/.test(before) && /^\s*(\+|\?\.|\.|\[)/.test(after))) {
                problems.push({ name, line, reason: 'promise used as a value' });
            }
        }
    }
    return problems;
}

/**
 * The other half of the incident: the promise was stored first and the stored value was
 * later tested as a truth value. A promise variable is fine when the same file awaits it,
 * returns it, or hands it to Promise.all/Promise.resolve, or attaches a handler to it.
 */
function findStoredPromisesTestedAsTruth(text, asyncNames) {
    const problems = [];
    for (const name of asyncNames) {
        const assignment = new RegExp(`(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*(?<!await\\s)${name}\\s*\\(`, 'g');
        let match;
        while ((match = assignment.exec(text)) !== null) {
            const variable = match[1];
            const settledByAwaitOrReturn = new RegExp(`(await\\s+|return\\s+|Promise\\.(all|allSettled|resolve|race)\\s*\\([^)]*)${variable}\\b`).test(text);
            const settledByHandler = new RegExp(`${variable}\\s*\\.(then|catch|finally)\\s*\\(`).test(text);
            if (settledByAwaitOrReturn || settledByHandler) continue;
            const tested = new RegExp(`(if\\s*\\(\\s*!?\\s*|!\\s*)${variable}\\b|${variable}\\s*(===|!==|==|!=|\\?)`).test(text);
            if (tested) problems.push({ name, variable, reason: 'stored promise tested as a truth value' });
        }
    }
    return problems;
}

const ASYNC_CALLBACK_ARRAYS = /\.(filter|some|every|find|findIndex|sort|reduce)\s*\(\s*async\b/g;

test('no async call is used as a condition, comparison or string without await', () => {
    const files = listJsFiles(path.join(root, 'js'));
    const sources = new Map(files.map(file => [file, fs.readFileSync(file, 'utf8')]));
    const asyncNames = collectAsyncNames(sources);
    assert.ok(asyncNames.size > 50, `expected the async function inventory to be populated, got ${asyncNames.size}`);

    const problems = [];
    for (const [file, text] of sources) {
        for (const problem of findMisusedPromises(text, asyncNames)) {
            problems.push(`${path.relative(root, file)}:${lineOf(text, text.indexOf(problem.line))} ${problem.name}: ${problem.reason}`);
        }
        for (const problem of findStoredPromisesTestedAsTruth(text, asyncNames)) {
            problems.push(`${path.relative(root, file)} ${problem.name} stored in ${problem.variable}: ${problem.reason}`);
        }
    }
    assert.deepEqual(problems, []);
});

test('no async callback is passed to a synchronous array predicate', () => {
    const files = listJsFiles(path.join(root, 'js'));
    const offenders = [];
    for (const file of files) {
        const text = fs.readFileSync(file, 'utf8');
        ASYNC_CALLBACK_ARRAYS.lastIndex = 0;
        let match;
        while ((match = ASYNC_CALLBACK_ARRAYS.exec(text)) !== null) {
            offenders.push(`${path.relative(root, file)}:${lineOf(text, match.index)} .${match[1]}(async ...)`);
        }
    }
    assert.deepEqual(offenders, []);
});

test('the guard flags the incident shape: an un-awaited call used as the condition', () => {
    const source = `
async function promptRecordDeletionReason(label) { return label; }
function remove() {
    if (promptRecordDeletionReason('هذا المصروف')) deleteIt();
}
`;
    const problems = findMisusedPromises(source, new Set(['promptRecordDeletionReason']));
    assert.ok(problems.length >= 1, 'the scanner must flag an un-awaited async call used as a condition');
    assert.ok(problems.some(problem => problem.reason === 'promise used as a truth value'));
});

test('the guard flags a stored promise that is later tested as a truth value', () => {
    const source = `
async function promptRecordDeletionReason(label) { return label; }
function remove() {
    const reason = promptRecordDeletionReason('هذا التحصيل');
    if (!reason) return;
    deleteIt();
}
`;
    const problems = findStoredPromisesTestedAsTruth(source, new Set(['promptRecordDeletionReason']));
    assert.equal(problems.length, 1);
    assert.equal(problems[0].reason, 'stored promise tested as a truth value');
});

test('the guard stays quiet on awaited calls, promise handles and fire-and-forget', () => {
    const source = `
async function promptRecordDeletionReason(label) { return label; }
async function saveWithRollback(state) { return state; }
async function load(options) { return options; }
function remove() {
    const reason = await promptRecordDeletionReason('هذا التحصيل');
    if (!reason) return;
    if (!await saveWithRollback({})) return;
    void promptRecordDeletionReason('x');
    const loading = load({});
    if (loading) return loading;
    const pending = promptRecordDeletionReason('y');
    pending.then(value => value);
}
`;
    const names = new Set(['promptRecordDeletionReason', 'saveWithRollback', 'load']);
    assert.deepEqual(findMisusedPromises(source, names), []);
    assert.deepEqual(findStoredPromisesTestedAsTruth(source, names), []);
});
