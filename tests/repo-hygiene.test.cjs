const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('no build-log "Part NN:" comments remain in the runtime modules', () => {
    for (const file of fs.readdirSync(path.join(root, 'js')).filter(name => name.endsWith('.js'))) {
        const source = fs.readFileSync(path.join(root, 'js', file), 'utf8');
        assert.ok(!/\/\/\s*Part \d+\b/.test(source), `js/${file} still carries a build-log "Part NN" comment`);
    }
});

test('stale root files stay out of the repository root', () => {
    assert.ok(!fs.existsSync(path.join(root, 'update_script.ps1')));
    assert.ok(!fs.existsSync(path.join(root, 'REPORTS-REBUILD.md')));
    assert.ok(fs.existsSync(path.join(root, 'docs', 'reports-rebuild-history.md')));
});

test('README describes the two real themes and no longer promises Groq speech', () => {
    const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
    assert.ok(!readme.includes('الثيمات الستة'));
    assert.ok(!/صوت عربي رجالي من Groq/.test(readme));
    assert.match(readme, /ثيمان/);
});
