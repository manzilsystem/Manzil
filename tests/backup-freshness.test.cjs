const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { evaluateBackupFreshness, runGuard, shouldSkipScheduledBackup, ALERT_TITLE } = require('../scripts/backup-freshness.cjs');

const NOW = new Date('2026-12-01T17:00:00Z');
const hoursAgo = h => new Date(NOW.getTime() - h * 3600000).toISOString();

test('a recent successful run is ok', () => {
    const r = evaluateBackupFreshness([{ updated_at: hoursAgo(10) }, { updated_at: hoursAgo(34) }], NOW);
    assert.equal(r.status, 'ok');
    assert.equal(r.ageHours, 10);
});

test('absence of a recent success is stale whatever the reason (not run, delayed, failed)', () => {
    assert.equal(evaluateBackupFreshness([{ updated_at: hoursAgo(31) }], NOW).status, 'stale');
    assert.equal(evaluateBackupFreshness([], NOW).status, 'missing');
    assert.equal(evaluateBackupFreshness(undefined, NOW).status, 'missing');
});

function fakeGitHub({ runs, issues = [], comments = [], jobsByRun = null }) {
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
        const method = init.method || 'GET';
        const u = url.replace('https://api.github.com/repos/o/r', '');
        calls.push({ method, u, body: init.body ? JSON.parse(init.body) : null });
        let data = {};
        if (u.startsWith('/actions/workflows/supabase-backup.yml/runs')) data = { workflow_runs: runs.map((r, i) => ({ id: r.id || i + 1, ...r })) };
        else if (u.startsWith('/actions/runs/')) {
            const id = Number(u.split('/')[3]);
            data = { jobs: jobsByRun ? (jobsByRun[id] || []) : [{ name: 'backup', conclusion: 'success', completed_at: (runs.find((r, i) => (r.id || i + 1) === id) || {}).updated_at }] };
        }
        else if (u.startsWith('/issues?')) data = issues;
        else if (u.includes('/comments?')) data = comments;
        return { ok: true, status: 200, json: async () => data };
    };
    return { fetchImpl, calls };
}
const env = { GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't' };

test('guard opens an issue when no backup ran at all in the window', async () => {
    const gh = fakeGitHub({ runs: [{ updated_at: hoursAgo(40) }] });
    const result = await runGuard({ fetchImpl: gh.fetchImpl, env, now: NOW });
    assert.equal(result.status, 'stale');
    assert.equal(result.action, 'opened');
    const create = gh.calls.find(c => c.method === 'POST' && c.u === '/issues');
    assert.ok(create, 'issue must be created');
    assert.equal(create.body.title, ALERT_TITLE);
});

test('guard opens an issue when the workflow has never succeeded', async () => {
    const gh = fakeGitHub({ runs: [] });
    const result = await runGuard({ fetchImpl: gh.fetchImpl, env, now: NOW });
    assert.equal(result.status, 'missing');
    assert.equal(result.action, 'opened');
});

test('guard does not open an issue or spam comments when one is already open', async () => {
    const issue = { number: 9, title: ALERT_TITLE, created_at: hoursAgo(3) };
    const gh = fakeGitHub({ runs: [], issues: [issue], comments: [] });
    const result = await runGuard({ fetchImpl: gh.fetchImpl, env, now: NOW });
    assert.equal(result.action, 'already_open');
    assert.equal(gh.calls.filter(c => c.method !== 'GET').length, 0);
    const old = fakeGitHub({ runs: [], issues: [{ ...issue, created_at: hoursAgo(30) }], comments: [] });
    assert.equal((await runGuard({ fetchImpl: old.fetchImpl, env, now: NOW })).action, 'commented');
});

test('guard stays quiet when fresh and closes a leftover alert issue', async () => {
    const quiet = fakeGitHub({ runs: [{ updated_at: hoursAgo(5) }] });
    assert.equal((await runGuard({ fetchImpl: quiet.fetchImpl, env, now: NOW })).action, 'none');
    assert.equal(quiet.calls.filter(c => c.method !== 'GET').length, 0);
    const open = fakeGitHub({ runs: [{ updated_at: hoursAgo(5) }], issues: [{ number: 4, title: ALERT_TITLE, created_at: hoursAgo(50) }] });
    assert.equal((await runGuard({ fetchImpl: open.fetchImpl, env, now: NOW })).action, 'closed');
    assert.ok(open.calls.some(c => c.method === 'PATCH' && c.body.state === 'closed'));
});

test('guard surfaces API failures instead of reporting a false all-clear', async () => {
    const fetchImpl = async () => ({ ok: false, status: 500, json: async () => ({}) });
    await assert.rejects(runGuard({ fetchImpl, env, now: NOW, retryDelaysMs: [0, 0] }), /HTTP 500/);
});

test('a transient 503 is retried and the guard still finishes (the 23/12 red check)', async () => {
    const gh = fakeGitHub({ runs: [{ updated_at: hoursAgo(3) }] });
    let failures = 1;
    const flaky = async (url, init) => {
        if (url.includes('/issues?') && failures > 0) {
            failures -= 1;
            return { ok: false, status: 503, json: async () => ({}) };
        }
        return gh.fetchImpl(url, init);
    };
    const result = await runGuard({ fetchImpl: flaky, env, now: NOW, retryDelaysMs: [0, 0] });
    assert.equal(result.status, 'ok');
    assert.equal(result.action, 'none');
    assert.equal(failures, 0);
});

test('three failed attempts still fail the guard loudly (no false all-clear)', async () => {
    let attempts = 0;
    const fetchImpl = async () => {
        attempts += 1;
        return { ok: false, status: 503, json: async () => ({}) };
    };
    await assert.rejects(runGuard({ fetchImpl, env, now: NOW, retryDelaysMs: [0, 0] }), /HTTP 503/);
    assert.equal(attempts, 3, 'one try plus two retries');
});

test('a 4xx that is not 429 is not retried (a bad token is not a hiccup)', async () => {
    let attempts = 0;
    const fetchImpl = async () => {
        attempts += 1;
        return { ok: false, status: 401, json: async () => ({}) };
    };
    await assert.rejects(runGuard({ fetchImpl, env, now: NOW, retryDelaysMs: [0, 0] }), /HTTP 401/);
    assert.equal(attempts, 1);
});

test('guard workflow runs on its own schedule and does not depend on the backup workflow running', () => {
    const wf = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/backup-freshness-guard.yml'), 'utf8');
    assert.match(wf, /schedule:\s*\n\s*- cron:/);
    assert.match(wf, /workflow_dispatch:/);
    assert.doesNotMatch(wf, /workflow_run:/);
    assert.match(wf, /issues: write/);
    assert.match(wf, /actions: read/);
    assert.doesNotMatch(wf, /secrets\./);
});

test('a successful run whose backup job was skipped does not count as a backup', async () => {
    const gh = fakeGitHub({
        runs: [{ id: 1, updated_at: hoursAgo(1) }, { id: 2, updated_at: hoursAgo(45) }],
        jobsByRun: {
            1: [{ name: 'gate', conclusion: 'success' }, { name: 'backup', conclusion: 'skipped' }],
            2: [{ name: 'backup', conclusion: 'success', completed_at: hoursAgo(45) }]
        }
    });
    const result = await runGuard({ fetchImpl: gh.fetchImpl, env, now: NOW });
    assert.equal(result.status, 'stale');
    assert.equal(result.action, 'opened');
});

test('gate skips a scheduled slot only when a real backup is under 5 hours old', async () => {
    const fresh = fakeGitHub({ runs: [{ updated_at: hoursAgo(4) }] });
    assert.equal((await shouldSkipScheduledBackup({ fetchImpl: fresh.fetchImpl, env, now: NOW })).skip, true);
    const fourHours = fakeGitHub({ runs: [{ updated_at: hoursAgo(4) }] });
    assert.equal((await shouldSkipScheduledBackup({ fetchImpl: fourHours.fetchImpl, env, now: NOW })).skip, true);
    const fiveHours = fakeGitHub({ runs: [{ updated_at: hoursAgo(5) }] });
    assert.equal((await shouldSkipScheduledBackup({ fetchImpl: fiveHours.fetchImpl, env, now: NOW })).skip, true);
    const sixHours = fakeGitHub({ runs: [{ updated_at: hoursAgo(6) }] });
    assert.equal((await shouldSkipScheduledBackup({ fetchImpl: sixHours.fetchImpl, env, now: NOW })).skip, false);
    const old = fakeGitHub({ runs: [{ updated_at: hoursAgo(21) }] });
    assert.equal((await shouldSkipScheduledBackup({ fetchImpl: old.fetchImpl, env, now: NOW })).skip, false);
    const none = fakeGitHub({ runs: [] });
    assert.equal((await shouldSkipScheduledBackup({ fetchImpl: none.fetchImpl, env, now: NOW })).skip, false);
});

test('a scheduled run that catches up on a backup older than 24 hours raises a visible warning', async () => {
    const stale = fakeGitHub({ runs: [{ updated_at: hoursAgo(30) }] });
    const staleResult = await shouldSkipScheduledBackup({ fetchImpl: stale.fetchImpl, env, now: NOW });
    assert.equal(staleResult.skip, false);
    assert.equal(staleResult.alert, true, 'older than 24h must alert, not stay silent');
    const caughtUp = fakeGitHub({ runs: [{ updated_at: hoursAgo(6) }] });
    const caughtUpResult = await shouldSkipScheduledBackup({ fetchImpl: caughtUp.fetchImpl, env, now: NOW });
    assert.equal(caughtUpResult.skip, false, 'a dropped slot must be caught up in this very run');
    assert.equal(caughtUpResult.alert, false, 'between 5 and 24 hours it catches up quietly');
});

test('gate never skips on doubt: an API error runs the backup', async () => {
    const fetchImpl = async () => ({ ok: false, status: 503, json: async () => ({}) });
    const result = await shouldSkipScheduledBackup({ fetchImpl, env, now: NOW, retryDelaysMs: [0, 0] });
    assert.equal(result.skip, false);
    assert.match(result.error, /HTTP 503/);
});

test('guard CLI exits non-zero when the GitHub API fails (workflow fails, not a false all-clear)', () => {
    const { spawnSync } = require('node:child_process');
    const os = require('node:os');
    const stub = path.join(os.tmpdir(), `fail-fetch-${process.pid}.cjs`);
    fs.writeFileSync(stub, "global.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });");
    const res = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts/backup-freshness.cjs')], {
        env: { ...process.env, GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', BACKUP_GUARD_RETRY_DELAYS_MS: '0,0', NODE_OPTIONS: `--require ${stub}` },
        encoding: 'utf8'
    });
    fs.unlinkSync(stub);
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /HTTP 500/);
});

test('guard also runs on push to main and by hand, not only on schedule', () => {
    const wf = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/backup-freshness-guard.yml'), 'utf8');
    assert.match(wf, /push:\s*\n\s*branches: \[main\]/);
    assert.match(wf, /workflow_dispatch:/);
});

test('the gate step names the 5 hour catch-up rule', () => {
    const wf = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/supabase-backup.yml'), 'utf8');
    assert.match(wf, /backup under 5 hours old exists/);
});

test('backup workflow has four daily slots and a gate that only skips scheduled runs', () => {
    const wf = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/supabase-backup.yml'), 'utf8');
    for (const hour of ['2', '8', '14', '20']) assert.ok(wf.includes(`- cron: "23 ${hour} * * *"`), `slot ${hour}`);
    assert.match(wf, /needs\.gate\.outputs\.skip != 'true'/);
    assert.match(wf, /\[ "\$EVENT_NAME" != "schedule" \]/);
});
