// Generates INVENTORY.md (الجرد) straight from its sources. Nothing in the
// output is typed by hand: every number comes from one of these reads, and each
// section names the read it came from. A source that cannot be read is written
// as "مش متاح" with the reason; it is never dropped and never guessed. The
// one exception is the live site: a transient 503 is retried, and if it still
// cannot be read the file says it could not be verified just now and repeats
// the last version the previous inventory knew, instead of claiming the site
// has no version.
//
// Sources:
//   GitHub REST API  : merged PRs, open PRs, check runs, main head, Pages deployments, Deploy Pages runs
//   Live site        : <SITE_URL>/version.json (fetched with a cache-buster)
//   Production ledger: not shown in the public file. The public run never sets LEDGER_FILE, so the
//                      section says it is not shown. LEDGER_FILE (one migration version per line) exists
//                      only for a private, local run; the state snapshot is no longer published anywhere.
//
// Usage: GITHUB_TOKEN=... node scripts/generate-inventory.mjs [out.md]
import fs from 'node:fs';
import path from 'node:path';

const REPO = process.env.REPO || process.env.GITHUB_REPOSITORY || 'manzilsystem/Manzil';
const SITE_URL = (process.env.SITE_URL || 'https://manzilsystem.github.io/Manzil').replace(/\/$/, '');
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
const LEDGER_FILE = process.env.LEDGER_FILE || '';
const LEDGER_AS_OF = process.env.LEDGER_AS_OF || '';
const LEDGER_SNAPSHOT_SHA = process.env.LEDGER_SNAPSHOT_SHA || '';
const MIGRATIONS_DIR = process.env.MIGRATIONS_DIR || 'supabase/migrations';
// النسخ الاحتياطية عايشة في ريبو تاني. الـworkflow ما عندوش توكن عليه، فالسكشن
// بيتقرا لما يتوفر BACKUPS_TOKEN (نسخة خاصة)، وبيتكتب «مش متاح» مع السبب لو مفيش.
const BACKUPS_REPO = process.env.BACKUPS_REPO || 'manzilsystem/manzil_backups';
const BACKUPS_TOKEN = process.env.BACKUPS_TOKEN || '';
// حالة الإنتاج ما بتتنشرش في الريبو العام. السكشن بيتكتب بس لما PRIVATE_STATE=1
// وتكون بيانات مشروع Supabase موجودة، والنسخة اللي الـworkflow بيعملها ما بتحطش
// المتغيرات دي أصلًا، فبتفضل «مش متاح» مع السبب.
const PRIVATE_STATE = process.env.PRIVATE_STATE === '1';
const SUPABASE_REF = process.env.SUPABASE_PROJECT_REF || '';
const SUPABASE_TOKEN = process.env.SUPABASE_ACCESS_TOKEN || '';
const OUT = process.argv[2] || 'INVENTORY.md';
const TZ = 'Africa/Cairo';
const API = 'https://api.github.com';
const NA = 'مش متاح';

async function gh(route) {
    let last;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        try {
            const res = await fetch(`${API}${route}`, {
                headers: {
                    Accept: 'application/vnd.github+json',
                    'X-GitHub-Api-Version': '2022-11-28',
                    ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
                },
            });
            const text = await res.text();
            if (res.ok) return JSON.parse(text);
            last = new Error(`HTTP ${res.status} ${route}`);
            if (res.status < 500 && res.status !== 429) break;
        } catch (error) {
            last = error;
        }
        await new Promise(resolve => setTimeout(resolve, attempt * 1500));
    }
    throw last;
}

// Run a read; on failure return { error } so the section can say "مش متاح".
async function attempt(fn) {
    try {
        return { value: await fn() };
    } catch (error) {
        return {
            error: String(error.message || error).slice(0, 160),
            detail: error && error.detail ? String(error.detail).slice(0, 120) : '',
        };
    }
}

const fmt = iso => new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(new Date(iso)).replace(',', '');
const short = sha => String(sha).slice(0, 8);
const cell = text => String(text).replace(/[|<>\[\]`]/g, ' ').replace(/\s+/g, ' ').trim();

// عدّاد الفحوصات: GitHub بيرجّع run لكل محاولة، والفحص الواحد ممكن يبقى له أكتر من
// run (إعادة تشغيل، shards). عدّ الـruns بيطلع رقم أكبر من عدد الفحوصات اللي صاحب
// المشروع شايفها في الـPR، فيبقى رقم واحد بمعنيين. هنا بنجمّع بالاسم وناخد آخر run
// لكل اسم، وبنحتفظ بعدد الـruns جانبًا عشان السطر يقول أساسه في نفس السطر.
function summarizeChecks(runs) {
    const bad = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure', 'stale']);
    const latest = new Map();
    for (const run of runs) {
        const at = String(run.completed_at || run.started_at || '');
        const prev = latest.get(run.name);
        if (!prev || at >= prev.at) latest.set(run.name, { run, at });
    }
    const out = { runs: runs.length, total: latest.size, ok: 0, skipped: 0, failed: [], pending: 0 };
    for (const { run } of latest.values()) {
        if (run.status !== 'completed') out.pending += 1;
        else if (run.conclusion === 'success') out.ok += 1;
        else if (run.conclusion === 'skipped' || run.conclusion === 'neutral') out.skipped += 1;
        else if (bad.has(run.conclusion)) out.failed.push(run.name);
        else out.pending += 1;
    }
    return out;
}

// كل سطر فيه عدّاد بيكتب أساسه: «فحوصات مميزة» = أسماء، و«runs» = المحاولات الخام.
function describeChecks(c) {
    return `فحوصات مميزة: ${c.ok} ناجح + ${c.skipped} مخطّي من ${c.total} (runs: ${c.runs})`;
}

// الفحوصات بتتقري كلها بصفحات: الكوميت الواحد ممكن يعدّي ١٠٠ run، وقراية صفحة
// واحدة كانت بتخلي العدّاد يقف عند ١٠٠ ويطلع رقم مش هو عدد الفحوصات.
async function checksFor(sha) {
    const runs = [];
    for (let page = 1; page <= 10; page += 1) {
        const data = await gh(`/repos/${REPO}/commits/${sha}/check-runs?per_page=100&page=${page}`);
        runs.push(...data.check_runs);
        if (runs.length >= data.total_count || data.check_runs.length === 0) break;
    }
    return summarizeChecks(runs);
}

// قايمة الـPRs المقفولة مرتّبة بـupdated تنفع كبداية، بس مش كافية لوحدها: أي تعديل
// على PR قديم (حذف فرعه، label، تعليق) بيرفعه لفوق ويزحم أول ١٠٠ صف، فالدمجات
// الجديدة بتختفي. بنقرأ كذا صفحة ونفلتر المدموج، وبنرتّب بالتاريخ الفعلي للدمج.
const MERGED_PAGES = 5;

async function readMerged() {
    const count = await gh(`/search/issues?q=${encodeURIComponent(`repo:${REPO} is:pr is:merged`)}&per_page=1`);
    const pages = [];
    for (let page = 1; page <= MERGED_PAGES; page += 1) {
        pages.push(gh(`/repos/${REPO}/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`));
    }
    const lists = await Promise.all(pages);
    const seen = new Set();
    const merged = [];
    for (const pr of lists.flat()) {
        if (!pr.merged_at || seen.has(pr.number)) continue;
        seen.add(pr.number);
        merged.push(pr);
    }
    merged.sort((a, b) => new Date(b.merged_at) - new Date(a.merged_at));
    return { total: count.total_count, recent: merged.slice(0, 25), last24: merged };
}

async function readOpen() {
    const open = await gh(`/repos/${REPO}/pulls?state=open&sort=created&direction=asc&per_page=100`);
    const rows = [];
    for (const pr of open) {
        const detail = await attempt(() => gh(`/repos/${REPO}/pulls/${pr.number}`));
        const checks = await attempt(() => checksFor(pr.head.sha));
        rows.push({ pr, detail: detail.value, checks: checks.value, checksError: checks.error });
    }
    return rows;
}

function classify(row) {
    const { pr, detail, checks, checksError } = row;
    const hold = /مش للدمج|do not merge|\bWIP\b/i.test(pr.title) || pr.labels.some(l => /do-not-merge|hold/i.test(l.name));
    if (hold) return { bucket: 'stopped', reason: 'العنوان أو الـlabel بيقول مش للدمج' };
    if (pr.draft) return { bucket: 'stopped', reason: 'مسودة (draft)' };
    if (detail && detail.mergeable_state === 'dirty') return { bucket: 'stopped', reason: 'تعارض مع main' };
    if (checksError || !checks) return { bucket: 'stopped', reason: `حالة الفحوصات ${NA} (${checksError || 'بدون رد'})` };
    if (checks.failed.length) return { bucket: 'stopped', reason: `فحص فاشل: ${checks.failed.join('، ')}` };
    if (checks.total === 0) return { bucket: 'running', reason: 'لسه ما فيش فحوصات على الكوميت' };
    if (checks.pending > 0) return { bucket: 'running', reason: `فحوصات شغالة: ${checks.pending} من ${checks.total} فحص مميز لسه ما خلصش (runs: ${checks.runs})` };
    return { bucket: 'next', reason: `${describeChecks(checks)} (مؤكد من GitHub؛ مش معناه إن الدمج مسموح)` };
}

async function readDeploy() {
    const [deployments, runs] = await Promise.all([
        gh(`/repos/${REPO}/deployments?environment=github-pages&per_page=5`),
        gh(`/repos/${REPO}/actions/workflows/deploy-pages.yml/runs?per_page=5`),
    ]);
    let live = null;
    for (const deployment of deployments) {
        const statuses = await gh(`/repos/${REPO}/deployments/${deployment.id}/statuses?per_page=1`);
        if (statuses[0] && statuses[0].state === 'success') {
            live = { sha: deployment.sha, at: statuses[0].created_at };
            break;
        }
    }
    return { live, runs: runs.workflow_runs };
}

// الموقع المنشور بيتقرا بـ٣ محاولات: GitHub Pages بيرجّع 503 لحظي أحيانًا،
// ومحاولة واحدة كانت بتخلّي الجرد يكتب «مش متاح» على حقيقة هو عارفها.
const SITE_RETRY_WAITS_MS = [2000, 5000];
async function readSite() {
    let last = 'unknown';
    for (let i = 0; i <= SITE_RETRY_WAITS_MS.length; i += 1) {
        try {
            const res = await fetch(`${SITE_URL}/version.json?inv=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
            if (res.ok) return JSON.parse(await res.text());
            last = `HTTP ${res.status}`;
            if (res.status < 500 && res.status !== 429) break;
        } catch (error) {
            last = error && error.name === 'AbortError' ? 'timeout' : String((error && error.message) || error);
        }
        if (i < SITE_RETRY_WAITS_MS.length) await new Promise(resolve => setTimeout(resolve, SITE_RETRY_WAITS_MS[i]));
    }
    const error = new Error('تعذر التحقق دلوقتي');
    error.detail = String(last).slice(0, 80);
    throw error;
}

// آخر نسخة معروفة من الجرد السابق: لو الموقع ما اتقراش، الجرد بينزل باللي كان
// عارفه قبل كده بدل ما يكتب إن مفيش نسخة.
async function readPreviousSite() {
    const res = await fetch(`${API}/repos/${REPO}/contents/INVENTORY.md?ref=inventory`, {
        headers: {
            Accept: 'application/vnd.github.raw',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
        },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} INVENTORY.md@inventory`);
    const text = await res.text();
    const release = /release=([\w.-]+)/.exec(text) || /\((manzil-[0-9a-f]+)\)/.exec(text);
    if (!release) return null;
    const version = /version=([\d.]+)/.exec(text);
    const at = /آخر توليد: ([^|]+)/.exec(text);
    const atText = at ? at[1].trim().replace(/\s*\([^()]*\)\s*$/, '').trim() : null;
    return { release: release[1], version: version ? version[1] : null, at: atText || null };
}

/** عدد ملفات الهجرة على main — بيتقرأ من الريبو، فمتاح حتى في النسخة العامة اللي مش شايفة القاعدة. */
function countMigrationFiles() {
    try {
        return fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).length;
    } catch {
        return null;
    }
}

function readMigrations() {
    if (!LEDGER_FILE) throw new Error('حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)');
    const ledger = fs.readFileSync(LEDGER_FILE, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (ledger.length === 0) throw new Error('السجل رجع فاضي');
    const files = fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort();
    const versionOf = file => (/^(\d+)_/.exec(file) || [])[1];
    const applied = new Set(ledger);
    const local = new Set(files.map(versionOf));
    const last = ledger.slice().sort().at(-1);
    return {
        ledgerCount: ledger.length,
        fileCount: files.length,
        asOf: LEDGER_AS_OF,
        snapshotSha: LEDGER_SNAPSHOT_SHA,
        lastVersion: last,
        lastFile: files.find(f => versionOf(f) === last) || null,
        pending: files.filter(f => !applied.has(versionOf(f))),
        missingLocally: ledger.filter(v => !local.has(v)),
    };
}

async function readBackups() {
    const token = BACKUPS_TOKEN;
    const res = await fetch(`${API}/repos/${BACKUPS_REPO}/releases?per_page=5`, {
        headers: {
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
    });
    if (!res.ok) {
        throw new Error(token
            ? `HTTP ${res.status} على ${BACKUPS_REPO} (التوكن مش مقروء عليه)`
            : `الريبو ${BACKUPS_REPO} خاص ومفيش توكن مقروء عليه في النسخة العامة`);
    }
    const releases = await res.json();
    return releases
        .filter(r => !r.draft && r.tag_name)
        .map(r => ({
            tag: r.tag_name,
            id: r.id,
            published: r.published_at || r.created_at,
            assets: (r.assets || []).map(a => ({ name: a.name, size: a.size })),
            hasQaNote: /QA/.test(r.body || ''),
        }));
}

async function readProductionState() {
    if (!PRIVATE_STATE) throw new Error('حالة قاعدة الإنتاج مش معروضة في النسخة العامة (الريبو عام)');
    if (!SUPABASE_REF || !SUPABASE_TOKEN) throw new Error('محتاج SUPABASE_PROJECT_REF و SUPABASE_ACCESS_TOKEN');
    const query = [
        "select 'buildings' as t, count(*)::int as n from buildings",
        "union all select 'profiles', count(*)::int from profiles",
        "union all select 'auth_users', count(*)::int from auth.users",
        "union all select 'building_members', count(*)::int from building_members",
        "union all select 'income', count(*)::int from income",
        "union all select 'residents', count(*)::int from residents",
        "union all select 'resident_adjustments', count(*)::int from resident_adjustments",
        "union all select 'notifications', count(*)::int from notifications",
    ].join(' ');
    const res = await fetch(`https://api.supabase.com/v1/projects/${SUPABASE_REF}/database/query`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${SUPABASE_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} على استعلام الإنتاج: ${body.slice(0, 120)}`);
    const rows = JSON.parse(body);
    const counts = {};
    for (const row of rows) counts[row.t] = row.n;
    // أسماء المباني جزء من الحالة الخاصة: بتظهر في النسخة الخاصة بس.
    const namesRes = await fetch(`https://api.supabase.com/v1/projects/${SUPABASE_REF}/database/query`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${SUPABASE_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'select id, name from buildings order by created_at' }),
    });
    const names = namesRes.ok ? JSON.parse(await namesRes.text()) : null;
    return { counts, names, at: new Date() };
}

const generatedAt = new Date();
const [merged, open, mainHead, mainChecks, deploy, site, previousSite, migrations, backups, production] = await Promise.all([
    attempt(readMerged),
    attempt(readOpen),
    attempt(() => gh(`/repos/${REPO}/commits/main`)),
    attempt(async () => checksFor((await gh(`/repos/${REPO}/commits/main`)).sha)),
    attempt(readDeploy),
    attempt(readSite),
    attempt(readPreviousSite),
    attempt(async () => readMigrations()),
    attempt(readBackups),
    attempt(readProductionState),
]);

const lines = [];
const push = (...l) => lines.push(...l);
const na = (name, source) => `- ${name}: ${NA} (${source.error})`;
// آخر نسخة معروفة من الجرد السابق، بصياغة عربية مقروءة (من غير أكواد حالة).
const knownSite = () => {
    const prev = previousSite && previousSite.value;
    if (!prev || !prev.release) return 'ومفيش نسخة معروفة سابقة في الجرد';
    return `آخر نسخة معروفة من الجرد السابق: ${prev.version ? `${prev.version} · ` : ''}${prev.release}${prev.at ? ` (جرد ${prev.at})` : ''}`;
};

// ---------- header ----------
push('# جرد منزل (بيتولد أوتوماتيك)', '');
push('الملف ده بيتكتب لوحده من GitHub والموقع المنشور. مفيش فيه سطر مكتوب بإيد. أي مصدر مش متاح بيتكتب «مش متاح» مع السبب.', '');
push(`آخر توليد: ${fmt(generatedAt)} (توقيت القاهرة) | الريبو: ${REPO} | ${PRIVATE_STATE ? 'نسخة خاصة (مش للنشر)' : 'النسخة العامة'}`, '');

// ---------- summary ----------
const buckets = { running: [], stopped: [], next: [] };
if (open.value) for (const row of open.value) buckets[classify(row).bucket].push({ row, ...classify(row) });
const prLabel = ({ row }) => `#${row.pr.number} ${cell(row.pr.title)}`;
const day = 24 * 3600 * 1000;
const merged24 = merged.value ? merged.value.last24.filter(pr => generatedAt - new Date(pr.merged_at) < day).length : null;
const liveSha = deploy.value && deploy.value.live ? deploy.value.live.sha : null;
const deployRunning = deploy.value ? deploy.value.runs.filter(r => r.status !== 'completed') : [];

push('## الملخص', '');
push('**إيه اللي خلص**');
if (merged.value) {
    const first = merged.value.recent[0];
    push(`- ${merged.value.total} PR مدموجة على main كلها${merged24 === null ? '' : `، منها ${merged24} في آخر ٢٤ ساعة (عدّاد دمج: محسوب من آخر ${merged.value.last24.length} دمج مقروء من GitHub)`}.`);
    if (first) push(`- آخر دمج: #${first.number} ${cell(first.title)} (${fmt(first.merged_at)}).`);
} else push(`- الدمجات ${NA}: ${merged.error}`);
if (site.value && deploy.value) {
    push(`- الموقع بيقدم النسخة ${site.value.version} (${site.value.release}) ${liveSha && mainHead.value ? (liveSha === mainHead.value.sha ? 'وهي نفس آخر main' : `من الكوميت ${short(liveSha)} وآخر main هو ${short(mainHead.value.sha)}، يعني النشر لسه وراه`) : ''}.`);
} else if (site.value) push(`- الموقع بيقدم ${site.value.version} (${site.value.release})؛ كوميت النشر ${NA}.`);
else push(`- نسخة الموقع: تعذر التحقق دلوقتي (${knownSite()}).`);
if (migrations.value) push(`- الميجريشنز على الإنتاج (نسخة خاصة، من لقطة فحص الإنتاج على main${migrations.value.asOf ? " وقت " + fmt(migrations.value.asOf) : ""}، مش قراية لحظية): ${migrations.value.ledgerCount} مطبقة، آخرها ${migrations.value.lastFile || migrations.value.lastVersion}.`);
else {
    const repoFiles = countMigrationFiles();
    push(`- الميجريشنز: ${repoFiles === null ? 'مجلد الهجرات مش موجود' : `${repoFiles} ملف على main`}، وحالة قاعدة الإنتاج ${NA} (${migrations.error}).`);
}

push('', '**إيه اللي شغال**');
if (open.value) {
    if (buckets.running.length) buckets.running.forEach(x => push(`- ${prLabel(x)}: ${x.reason}.`));
    else push('- مفيش PR فحوصاتها شغالة دلوقتي.');
} else push(`- الـPRs المفتوحة ${NA}: ${open.error}`);
if (deploy.value) {
    if (deployRunning.length) deployRunning.forEach(r => push(`- نشر شغال: Deploy Pages على ${short(r.head_sha)} (${r.status === 'queued' ? 'في الطابور' : 'بيتنفذ'} من ${fmt(r.created_at)}).`));
    else push('- مفيش نشر شغال دلوقتي.');
} else push(`- حالة النشر ${NA}: ${deploy.error}`);
if (mainChecks.value && mainChecks.value.pending > 0) push(`- فحوصات main نفسه: ${mainChecks.value.pending} من ${mainChecks.value.total} فحص مميز لسه ما خلصش (runs: ${mainChecks.value.runs}).`);

push('', '**إيه اللي واقف وليه**');
if (open.value) {
    if (buckets.stopped.length) buckets.stopped.forEach(x => push(`- ${prLabel(x)}: ${x.reason}.`));
    else push('- مفيش PR واقفة.');
} else push(`- ${NA}: ${open.error}`);
if (deploy.value) {
    for (const r of deploy.value.runs.filter(x => x.status === 'completed' && x.conclusion === 'failure').slice(0, 2)) {
        push(`- نشر فشل: Deploy Pages على ${short(r.head_sha)} (${fmt(r.created_at)}).`);
    }
}
if (mainChecks.value && mainChecks.value.failed.length) push(`- main نفسه فيه فحص فاشل: ${mainChecks.value.failed.join('، ')}.`);

push('', '**إيه اللي جاي** (الترتيب برقم الـPR، مش أولوية)');
if (open.value) {
    if (buckets.next.length) buckets.next.forEach(x => push(`- ${prLabel(x)}: ${x.reason}.`));
    else push('- مفيش PR جاهزة للدمج دلوقتي.');
}
if (migrations.value) {
    if (migrations.value.pending.length) push(`- ${migrations.value.pending.length} ميجريشن على main لسه مش مطبقة على الإنتاج: ${migrations.value.pending.join('، ')}.`);
    else push('- مفيش ميجريشن على main مستنية التطبيق على الإنتاج.');
}
if (liveSha && mainHead.value && liveSha !== mainHead.value.sha) push(`- نشر main (${short(mainHead.value.sha)}) لحد ما يبقى هو اللي على الموقع.`);

// ---------- evidence ----------
push('', '## الدليل من المصدر', '');
push('### PRs مفتوحة', `المصدر: GET /repos/${REPO}/pulls?state=open ثم /pulls/{n} و /commits/{sha}/check-runs`, '');
if (open.value) {
    push('| PR | العنوان | الكوميت | الفحوصات (مميزة: ناجح + مخطّي من الكل، فاشل، شغال؛ runs) | حالة الدمج | الحالة |', '|---|---|---|---|---|---|');
    for (const row of open.value) {
        const c = row.checks;
        const checks = c ? `${c.ok} ناجح + ${c.skipped} مخطّي من ${c.total}، فاشل ${c.failed.length}، شغال ${c.pending} (runs: ${c.runs})` : NA;
        push(`| [#${row.pr.number}](${row.pr.html_url}) | ${cell(row.pr.title)} | ${short(row.pr.head.sha)} | ${checks} | ${row.detail ? row.detail.mergeable_state : NA} | ${classify(row).reason} |`);
    }
    if (open.value.length === 0) push('| (مفيش PR مفتوحة) | | | | | |');
    push('', 'حالة الدمج هي قيمة GitHub الحيّة (clean/dirty/blocked/unknown)؛ blocked معناها فحص مطلوب لسه ما اتأكدش، مش فحص فاشل.');
} else push(`${NA}: ${open.error}`);

push('', '### آخر الدمجات', `المصدر: GET /repos/${REPO}/pulls?state=closed (المدموجة بس)، والإجمالي من search/issues is:merged`, '');
if (merged.value) {
    push('| PR | العنوان | وقت الدمج |', '|---|---|---|');
    for (const pr of merged.value.recent) push(`| [#${pr.number}](${pr.html_url}) | ${cell(pr.title)} | ${fmt(pr.merged_at)} |`);
} else push(`${NA}: ${merged.error}`);

push('', '### main والنشر', `المصدر: GET /repos/${REPO}/commits/main، /deployments?environment=github-pages، /actions/workflows/deploy-pages.yml/runs، و ${SITE_URL}/version.json`, '');
if (mainHead.value) push(`- main: ${short(mainHead.value.sha)} (${fmt(mainHead.value.commit.committer.date)})${mainChecks.value ? `، ${describeChecks(mainChecks.value)}` : ''}`);
else push(na('main', mainHead));
if (deploy.value) {
    push(deploy.value.live ? `- آخر نشر ناجح على Pages: كوميت ${short(deploy.value.live.sha)} (${fmt(deploy.value.live.at)})` : `- آخر نشر ناجح على Pages: ${NA}`);
    for (const r of deploy.value.runs) push(`- Deploy Pages ${short(r.head_sha)}: ${r.status}${r.conclusion ? `/${r.conclusion}` : ''} (${fmt(r.created_at)})`);
} else push(na('النشر', deploy));
if (site.value) push(`- version.json على الموقع: version=${site.value.version}، release=${site.value.release}`);
else push(`- version.json: تعذر التحقق دلوقتي${site.detail ? ` (${site.detail})` : ''} — ${knownSite()}`);

push('', '### ميجريشنز الإنتاج', LEDGER_FILE ? 'المصدر (نسخة خاصة، مش للنشر): سجل الإنتاج مقارنة بملفات supabase/migrations على main.' : 'قاعدة الإنتاج مش معروضة في النسخة العامة لأن الريبو عام. النسخة الخاصة بتتولد عند الطلب وما بتتنشرش.', '');
if (migrations.value) {
    const m = migrations.value;
    push(`- مطبقة على الإنتاج: ${m.ledgerCount}، ملفات على main: ${m.fileCount}`);
    push(`- آخر نسخة مطبقة: ${m.lastVersion}${m.lastFile ? ` (${m.lastFile})` : ''}`);
    push(`- ملفات مش مطبقة: ${m.pending.length ? m.pending.join('، ') : 'مفيش'}`);
    push(`- نسخ على الإنتاج بلا ملف على main: ${m.missingLocally.length ? m.missingLocally.join('، ') : 'مفيش'}`);
} else {
    // القاعدة مش مقروءة في النسخة العامة، لكن عدد ملفات الهجرة على main معروف من الريبو،
    // فالسطر ما يبقاش صفر معلومة.
    const repoFiles = countMigrationFiles();
    push(`- ملفات الهجرة على main: ${repoFiles === null ? 'مجلد الهجرات مش موجود' : repoFiles}`);
    push(na('المطبّق على الإنتاج', migrations));
}

push('', '### النسخ الاحتياطية', `المصدر: GET /repos/${BACKUPS_REPO}/releases (ريبو خاص، بيتقرا بتوكن النسخة الخاصة)`, '');
if (backups.value && backups.value.length) {
    const list = backups.value;
    const newest = list[0];
    push('| النسخة | وقت النشر | حجم الملف | سطر تدقيق QA |', '|---|---|---|---|');
    for (const b of list) {
        const dump = b.assets.find(a => a.name.endsWith('.dump'));
        push(`| ${cell(b.tag)} | ${fmt(b.published)} | ${dump ? `${dump.size} بايت` : NA} | ${b.hasQaNote ? 'مكتوب' : 'مفيش'} |`);
    }
    const ageHours = Math.floor((generatedAt - new Date(newest.published)) / 3600000);
    push('', `- أحدث نسخة: ${cell(newest.tag)}، عمرها ${ageHours} ساعة${ageHours > 6 ? ' (أقدم من ٦ ساعات: محتاجة تشغيل يدوي)' : ''}`);
} else push(na('النسخ الاحتياطية', backups));

if (PRIVATE_STATE) {
    push('', '## حالة الإنتاج (نسخة خاصة، مش للنشر)', 'المصدر: استعلام قراءة على قاعدة الإنتاج (أعداد وأسماء مباني بس، مفيش بيانات شخصية).', '');
    if (production.value) {
        const c = production.value.counts;
        push('| الجدول | العدد |', '|---|---|');
        for (const [k, v] of Object.entries(c)) push(`| ${k} | ${v} |`);
        if (production.value.names) {
            push('', 'المباني:');
            for (const b of production.value.names) push(`- ${cell(b.name)} (${short(b.id)})`);
        }
    } else push(na('حالة الإنتاج', production));
}

fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(`wrote ${OUT} (${lines.length} lines)`);
