const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const workflow = fs.readFileSync('.github/workflows/node-tests.yml', 'utf8');
const e2eWorkflow = fs.readFileSync('.github/workflows/e2e.yml', 'utf8');

function triggerSection(text, name) {
    const marker = `  ${name}:`;
    const start = text.indexOf(marker);
    assert.notEqual(start, -1, `missing ${name} trigger`);
    const following = ['  pull_request:', '  push:', '  schedule:', '  workflow_dispatch:', '\npermissions:']
        .map(value => text.indexOf(value, start + marker.length))
        .filter(index => index !== -1);
    const end = following.length ? Math.min(...following) : text.length;
    return text.slice(start, end);
}

test('pull requests only run the app CI for changes that can affect app code or tests', () => {
    // index.html وsw.js بقوا مولّدين ومش متتبوعين، فمش ممكن يظهروا في diff؛
    // بدالهم المصادر اللي بتولّدهم.
    const requiredPaths = [
        'src/**',
        'scripts/**',
        'package.json',
        'package-lock.json',
        'css/**',
        'js/**',
        'icons/**',
        'manifest.json',
        'supabase/**',
        'tests/**',
        '.github/workflows/**'
    ];

    const section = triggerSection(workflow, 'pull_request');
    assert.match(section, /branches: \[main\]/);
    assert.match(section, /paths:/);
    for (const path of requiredPaths) {
        assert.ok(section.includes(`      - "${path}"`), `pull_request must include ${path}`);
    }
});

test('every push to main runs the Node CI, so the required check always reports', () => {
    const section = triggerSection(workflow, 'push');
    assert.match(section, /branches: \[main\]/);
    assert.ok(!section.includes('paths:'), 'push must not filter by path: the required check has to report on every push');
});

test('every push to main runs all six browser shards, so the eight required checks always report', () => {
    const section = triggerSection(e2eWorkflow, 'push');
    assert.match(section, /branches: \[main\]/);
    assert.ok(!section.includes('paths:'), 'push must not filter by path: the six shard checks have to report on every push');
    assert.match(e2eWorkflow, /shard: \[1, 2, 3, 4, 5, 6\]/, 'every trigger must run all six shards');
});

test('docs-only changes do not trigger the Node and PostgreSQL workflow on pull requests', () => {
    const section = triggerSection(workflow, 'pull_request');
    assert.ok(!section.includes('README.md'));
    assert.ok(!section.includes('docs/**'));
});
