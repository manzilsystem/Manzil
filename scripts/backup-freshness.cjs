// Backup freshness guard. It watches the OUTCOME (a recent successful backup
// exists), not the trigger. A missed, delayed or failed scheduled run all end
// the same way: no recent successful run, so an issue is opened.
'use strict';

const BACKUP_WORKFLOW = 'supabase-backup.yml';
const MAX_AGE_HOURS = 30;
const ALERT_TITLE = 'النسخة الاحتياطية متأخرة أو غائبة';
const REPEAT_COMMENT_HOURS = 24;

// runs: workflow runs whose conclusion is "success" (any trigger).
function evaluateBackupFreshness(runs, now, maxAgeHours = MAX_AGE_HOURS) {
    const times = (Array.isArray(runs) ? runs : [])
        .map(run => Date.parse(run && (run.updated_at || run.run_started_at || run.created_at)))
        .filter(Number.isFinite);
    if (!times.length) return { status: 'missing', lastSuccessAt: null, ageHours: null, maxAgeHours };
    const last = Math.max(...times);
    const ageHours = (now.getTime() - last) / 3600000;
    return {
        status: ageHours > maxAgeHours ? 'stale' : 'ok',
        lastSuccessAt: new Date(last).toISOString(),
        ageHours: Math.round(ageHours * 10) / 10,
        maxAgeHours
    };
}

function describe(result) {
    return result.status === 'missing'
        ? `لا توجد أي نسخة ناجحة مسجلة في سجل التشغيل.`
        : `آخر نسخة ناجحة: ${result.lastSuccessAt} (من ${result.ageHours} ساعة، الحد ${result.maxAgeHours} ساعة).`;
}

async function runGuard({ fetchImpl, env, now = new Date() }) {
    const repo = env.GITHUB_REPOSITORY;
    const token = env.GITHUB_TOKEN;
    if (!repo || !token) throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are required');
    const api = async (method, path, body) => {
        const res = await fetchImpl(`https://api.github.com/repos/${repo}${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: 'application/vnd.github+json',
                'Content-Type': 'application/json'
            },
            body: body ? JSON.stringify(body) : undefined
        });
        if (!res.ok) throw new Error(`GitHub API ${method} ${path} failed: HTTP ${res.status}`);
        return res.json();
    };

    const runsPage = await api('GET', `/actions/workflows/${BACKUP_WORKFLOW}/runs?status=success&per_page=10`);
    const result = evaluateBackupFreshness(runsPage.workflow_runs, now, Number(env.MAX_AGE_HOURS) || MAX_AGE_HOURS);

    const open = await api('GET', '/issues?state=open&per_page=100');
    const existing = open.find(item => item.title === ALERT_TITLE && !item.pull_request);

    if (result.status === 'ok') {
        if (existing) {
            await api('POST', `/issues/${existing.number}/comments`, { body: `عادت النسخ إلى الوضع الطبيعي. ${describe(result)}` });
            await api('PATCH', `/issues/${existing.number}`, { state: 'closed' });
        }
        return { ...result, action: existing ? 'closed' : 'none' };
    }

    const line = `- ${now.toISOString()}: ${describe(result)}`;
    if (!existing) {
        await api('POST', '/issues', {
            title: ALERT_TITLE,
            body: `لا توجد نسخة احتياطية ناجحة خلال آخر ${result.maxAgeHours} ساعة، بغض النظر عن السبب (لم تعمل الجدولة، فشلت، أو تأخرت).\n\n${line}\n\nافحص سجل «Supabase database backup» ويمكن تشغيله يدويًا من تبويب Actions. تُغلق هذه المسألة تلقائيًا عند ظهور نسخة ناجحة حديثة.`
        });
        return { ...result, action: 'opened' };
    }
    const comments = await api('GET', `/issues/${existing.number}/comments?per_page=100`);
    const last = comments.length ? Date.parse(comments[comments.length - 1].created_at) : Date.parse(existing.created_at);
    if (now.getTime() - last >= REPEAT_COMMENT_HOURS * 3600000) {
        await api('POST', `/issues/${existing.number}/comments`, { body: `ما زالت النسخة متأخرة:\n${line}` });
        return { ...result, action: 'commented' };
    }
    return { ...result, action: 'already_open' };
}

module.exports = { evaluateBackupFreshness, runGuard, ALERT_TITLE, MAX_AGE_HOURS, BACKUP_WORKFLOW };

if (require.main === module) {
    runGuard({ fetchImpl: fetch, env: process.env }).then(result => {
        console.log(JSON.stringify(result));
        if (result.status !== 'ok') console.log('::warning::' + describe(result));
    }).catch(error => {
        console.error(error);
        process.exit(1);
    });
}
