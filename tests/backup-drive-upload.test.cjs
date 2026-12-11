const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/supabase-backup.yml'), 'utf8');
const script = fs.readFileSync(path.join(root, 'scripts/upload-backup-to-drive.cjs'), 'utf8');

function stepBlock(name) {
    const start = workflow.indexOf(`- name: ${name}`);
    assert.ok(start >= 0, `step "${name}" must exist`);
    const next = workflow.indexOf('\n      - name: ', start + 1);
    return workflow.slice(start, next === -1 ? undefined : next);
}

test('drive copy runs only after the backup, upload and catalog registration succeeded', () => {
    const block = stepBlock('Copy the finished backup to Google Drive');
    assert.match(block, /steps\.dump\.outcome == 'success'/);
    assert.match(block, /steps\.upload\.outcome == 'success'/);
    assert.match(block, /steps\.register\.outcome == 'success'/);
    assert.ok(
        workflow.indexOf('id: register') < workflow.indexOf('Copy the finished backup to Google Drive'),
        'drive copy must come after registration'
    );
});

test('a failed drive copy cannot fail the backup workflow', () => {
    const block = stepBlock('Copy the finished backup to Google Drive');
    assert.match(block, /continue-on-error: true/);
    assert.doesNotMatch(block, /set -euo pipefail/, 'the drive step must not abort the job');
    assert.match(script, /\.catch\(error => \{[\s\S]*?process\.exit\(0\);/);
});

test('the drive copy never deletes or overwrites an existing file', () => {
    assert.doesNotMatch(script, /files\/\$\{[^}]*\}:delete/);
    assert.doesNotMatch(script, /method: 'DELETE'/);
    assert.doesNotMatch(script, /method: 'PATCH'/);
    assert.doesNotMatch(script, /method: 'PUT'/);
    assert.match(script, /if \(already\) \{/, 'an existing same-name file must be skipped, not replaced');
});

test('drive credentials come from the environment, never from the repository', () => {
    assert.match(script, /process\.env\.GDRIVE_SERVICE_ACCOUNT_JSON/);
    assert.doesNotMatch(script, /client_secret\s*:\s*['"][A-Za-z0-9_-]{10,}/);
    assert.doesNotMatch(script, /-----BEGIN PRIVATE KEY-----/);
    assert.match(stepBlock('Copy the finished backup to Google Drive'), /secrets\.GDRIVE_SERVICE_ACCOUNT_JSON/);
});

test('a missing secret is a logged warning that still succeeds', () => {
    assert.match(script, /if \(!rawCredentials\.trim\(\)\) \{[\s\S]*?return 0;/);
    assert.match(script, /::warning::/);
    assert.match(script, /::error::/, 'a real drive failure must be annotated in the log');
});
