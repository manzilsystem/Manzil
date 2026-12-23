// Backup freshness guard. It watches the OUTCOME (a recent successful backup
// exists), not the trigger. A missed, delayed or failed scheduled run all end
// the same way: no recent successful run, so an issue is opened.
'use strict';

const BACKUP_WORKFLOW = 'supabase-backup.yml';
const MAX_AGE_HOURS = 30;
const ALERT_TITLE = 'النسخة الاحتياطية متأخرة أو غائبة';
const REPEAT_COMMENT_HOURS = 24;
// بوابة السلوت المجدول: نتخطى الموعد فقط إذا كانت هناك نسخة فعلية أحدث من ٥ ساعات.
// أي نسخة أقدم من ذلك تعني أن الموعد التالي حان، فيُنشئ هذا التشغيل نسخة جديدة.
// النسخة الزائدة أأمن من نسخة ناقصة،
//
const SKIP_IF_NEWER_THAN_HOURS = 5;
// لو التشغيل لقى النسخة أقدم من ٢٤ ساعة، ده تنبيه ظاهر في اللوج مش صمت.
const ALERT_IF_OLDER_THAN_HOURS = 24;
const BACKUP_JOB = 'backup';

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


// A workflow run can finish "success" with the backup job skipped (the gate
// found a fresh backup), so only a successful backup JOB counts as a backup.
async function findLastBackup(api) {
    const page = await api('GET', `/actions/workflows/${BACKUP_WORKFLOW}/runs?status=success&per_page=10`);
    const runs = (page.workflow_runs || []).slice().sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    const found = [];
    for (const run of runs) {
        const jobs = await api('GET', `/actions/runs/${run.id}/jobs?per_page=30`);
        const job = (jobs.jobs || []).find(item => item.name === BACKUP_JOB && item.conclusion === 'success');
        if (job) { found.push({ updated_at: job.completed_at || run.updated_at }); break; }
    }
    return found;
}

// نداء GitHub هنا كان مرة واحدة، فأي 503 عابر كان بيطوّح الحارس كله ويطلّع
// فحص أحمر على main (run 51219149912 في ٢٣/١٢: HTTP 503 على /issues).
// بقى ٣ محاولات بفاصل ٢ و٥ ثواني. القاعدة ما اتغيرتش: أي شك = مانسكّبش.
const RETRY_DELAYS_MS = [2000, 5000];
const RETRY_STATUS = status => status >= 500 || status === 429;

function retryDelays(env, override) {
    if (Array.isArray(override)) return override;
    const raw = env && env.BACKUP_GUARD_RETRY_DELAYS_MS;
    if (typeof raw === 'string' && raw.trim() !== '') {
        const parsed = raw.split(',').map(part => Number(part.trim())).filter(Number.isFinite);
        if (parsed.length) return parsed;
    }
    return RETRY_DELAYS_MS;
}

function makeApi(fetchImpl, env, overrideDelays) {
    const repo = env.GITHUB_REPOSITORY;
    const token = env.GITHUB_TOKEN;
    if (!repo || !token) throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are required');
    const delays = retryDelays(env, overrideDelays);
    return async (method, path, body) => {
        let lastError;
        for (let attempt = 0; attempt <= delays.length; attempt += 1) {
            try {
                const res = await fetchImpl(`https://api.github.com/repos/${repo}${path}`, {
                    method,
                    headers: {
                        Authorization: `Bearer ${token}`,
                        Accept: 'application/vnd.github+json',
                        'Content-Type': 'application/json'
                    },
                    body: body ? JSON.stringify(body) : undefined
                });
                if (res.ok) return res.json();
                lastError = new Error(`GitHub API ${method} ${path} failed: HTTP ${res.status}`);
                lastError.status = res.status;
                if (!RETRY_STATUS(res.status)) throw lastError;
            } catch (error) {
                // خطأ شبكة أو استجابة قابلة للإعادة: نعيد المحاولة، وأي خطأ غير
                // قابل للإعادة بيخرج فورًا زي الأول.
                if (error !== lastError) {
                    lastError = new Error(`GitHub API ${method} ${path} failed: ${String(error.message || error)}`);
                }
                if (error.status && !RETRY_STATUS(error.status)) throw lastError;
            }
            if (attempt < delays.length) await new Promise(resolve => setTimeout(resolve, delays[attempt]));
        }
        throw lastError;
    };
}

// Gate for the scheduled backup: skip only when a real backup is clearly recent.
// Any doubt (API error, no data) means "do not skip": a duplicate backup is
// harmless, a skipped one is not.
async function shouldSkipScheduledBackup({ fetchImpl, env, now = new Date(), retryDelaysMs }) {
    try {
        const api = makeApi(fetchImpl, env, retryDelaysMs);
        const result = evaluateBackupFreshness(await findLastBackup(api), now, SKIP_IF_NEWER_THAN_HOURS);
        const alert = typeof result.ageHours === 'number' && result.ageHours > ALERT_IF_OLDER_THAN_HOURS;
        return { skip: result.status === 'ok', alert, ...result };
    } catch (error) {
        return { skip: false, status: 'unknown', error: String(error.message || error) };
    }
}

async function runGuard({ fetchImpl, env, now = new Date(), retryDelaysMs }) {
    const api = makeApi(fetchImpl, env, retryDelaysMs);
    const result = evaluateBackupFreshness(await findLastBackup(api), now, Number(env.MAX_AGE_HOURS) || MAX_AGE_HOURS);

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

module.exports = { evaluateBackupFreshness, runGuard, shouldSkipScheduledBackup, findLastBackup, ALERT_TITLE, MAX_AGE_HOURS, BACKUP_WORKFLOW, SKIP_IF_NEWER_THAN_HOURS, ALERT_IF_OLDER_THAN_HOURS, RETRY_DELAYS_MS };

if (require.main === module && process.argv.includes('--gate')) {
    shouldSkipScheduledBackup({ fetchImpl: fetch, env: process.env }).then(result => {
        console.log(JSON.stringify(result));
        if (result.alert) {
            console.log(`::warning::أحدث نسخة ناجحة عمرها ${result.ageHours} ساعة (أكثر من ${ALERT_IF_OLDER_THAN_HOURS}) — التشغيل ده بيعمل نسخة جديدة بدل ما يستنى السلوت الجاي.`);
        }
        const out = process.env.GITHUB_OUTPUT;
        if (out) {
            require('node:fs').appendFileSync(out, `skip=${result.skip ? 'true' : 'false'}\n`);
            require('node:fs').appendFileSync(out, `alert=${result.alert ? 'true' : 'false'}\n`);
        }
    });
} else if (require.main === module) {
    runGuard({ fetchImpl: fetch, env: process.env }).then(result => {
        console.log(JSON.stringify(result));
        if (result.status !== 'ok') console.log('::warning::' + describe(result));
    }).catch(error => {
        console.error(error);
        process.exit(1);
    });
}
