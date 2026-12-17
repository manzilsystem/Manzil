import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..');
const templatePath = path.join(root, 'src', 'index.template.html');
const indexPath = path.join(root, 'index.html');
// sw.js وjs/telemetry.js بقوا بيتولّدوا من قوالب في src/، عشان المخرجات تفضل
// مش متتبعة في الريبو زي باقي الأصول المولّدة.
const swPath = path.join(root, 'sw.js');
const swTemplatePath = path.join(root, 'src', 'sw.template.js');
const telemetryPath = path.join(root, 'js', 'telemetry.js');
const telemetryTemplatePath = path.join(root, 'src', 'telemetry.template.js');
// A tiny file the running app polls to learn which release is deployed. It must
// never enter the release hash (it contains it) and must never be cached.
const versionPath = path.join(root, 'version.json');
const includePattern = /^[ \t]*<!-- @include ([^ ]+) -->$/;

// Stable placeholders so hashing never depends on a value this script writes.
const RELEASE_TOKEN = '__MANZIL_RELEASE__';
// A version token is either a per-file content hash or the shared release id
// (the loaded-at-runtime modules use the latter). Both forms must be recognised
// when a token is stripped or rewritten, otherwise a shared-release shell entry
// would keep a stale stamp forever.
const VERSION_TOKEN = '(?:manzil-)?[0-9a-f]+';
const VERSION_QUERY = new RegExp(`\\?v=${VERSION_TOKEN}`, 'g');
const VERSION_QUERY_SUFFIX = new RegExp(`\\?v=${VERSION_TOKEN}$`);
const RELEASE_LITERAL = /const RELEASE = '[^']*';/;
// الرقم المقروء اللي بيتعرض للمستخدم؛ البصمة (release) تفضل للكاش والتقارير.
const VERSION_LITERAL = /const VERSION = '[^']*';/;
const CACHE_LITERAL = /const CACHE_NAME = '[^']*';/;
const SHELL_BLOCK = /(const APP_SHELL = \[)([\s\S]*?)(\];)/;
const RE_DOT_SLASH_ENTRY = /'\.\/([^']*)'/g;
const OPTIONAL_SHELL_BLOCK = /(const OPTIONAL_SHELL = \[)([\s\S]*?)(\];)/;

// telemetry.js embeds the release id, so its content hash would not change between releases.
// assistant.js is loaded on demand by js/state.js, which builds its URL from window.MANZIL_RELEASE;
// stamping it with the shared release id keeps that URL identical to the pre-cached shell entry.
// Both use the shared release id instead of their own content hash.
const SHARED_RELEASE_ASSETS = new Set(['js/telemetry.js', 'js/assistant.js',
    // vendor/html2pdf.bundle.min.js بيتحمّل عند الطلب من js/app.js، والمسار اللي بتبنيه
    // (vendor/html2pdf.bundle.min.js?v=<release>) لازم يطابق اللي متخزّن في OPTIONAL_SHELL.
    'vendor/html2pdf.bundle.min.js',
    'js/reports.js',
    'js/reports/extended/reports-extended.js',
    'js/reports/extended/reports-insights.js',
    'js/reports/extended/reports-collection-curve.js',
    'js/reports/extended/reports-annual-summary.js',
    'js/reports/extended/reports-owner-statements.js',
    'js/reports/extended/reports-cashbox-forecast.js']);

const ASSET_DIRS = ['css', 'js', 'icons', 'vendor', 'fonts'];
const ASSET_FILES = ['manifest.json'];

function listFiles(dir, base = dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true })
        .flatMap(entry => {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) return listFiles(full, base);
            return [path.relative(base, full).split(path.sep).join('/')];
        })
        .sort();
}

// js/telemetry.js بيتولّد من قالب، فحسبته في بصمة الإصدار كانت بتخلي البصمة
// تعتمد على وجود بناء قديم من عدمه (بناء أول من غير الملف، وبناء تاني بوجوده).
// وهو أصلاً بيتختم ببصمة الإصدار المشتركة، فمش محتاج يدخل في الحساب.
const GENERATED_FROM_TEMPLATE = new Set(['js/telemetry.js']);

function relativeAssets() {
    const fromDirs = ASSET_DIRS.flatMap(dir => listFiles(path.join(root, dir), root));
    return [...fromDirs, ...ASSET_FILES].filter(relative => !GENERATED_FROM_TEMPLATE.has(relative)).sort();
}

/** Remove anything this script writes so the digest only follows real content. */
function normalize(relative) {
    const extension = path.extname(relative);
    if (!['.js', '.css', '.json', '.svg'].includes(extension)) return fs.readFileSync(path.join(root, relative));
    return fs.readFileSync(path.join(root, relative), 'utf8')
        .replace(VERSION_QUERY, '')
        .replace(RELEASE_LITERAL, `const RELEASE = '${RELEASE_TOKEN}';`)
        .replace(CACHE_LITERAL, `const CACHE_NAME = '${RELEASE_TOKEN}';`);
}

function shortHash(input) {
    return crypto.createHash('sha256').update(input).digest('hex').slice(0, 10);
}

const assets = relativeAssets();
const fileHashes = new Map(assets.map(relative => [relative, shortHash(normalize(relative))]));
const readableVersion = (() => {
    try {
        const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
        if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) return pkg.version.trim();
    } catch (error) { /* the build folder may not carry package.json */ }
    try {
        const current = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
        if (current && typeof current.version === 'string' && current.version.trim()) return current.version.trim();
    } catch (error) { /* first build */ }
    return '0.0.0';
})();
// بصمة الإصدار لازم تشمل الصفحة نفسها: index.html هو اللي بيتبني من src/partials،
// وتغيير HTML بس (زرار أو كلاس) مكانش بيحرّك البصمة، فالكاش بيفضل بنفس الاسم
// والـservice worker بيفضل يخدم نسخة الـindex القديمة للمستخدمين القدام، وفحص
// التحديث في version.json بيشوف نفس البصمة فمش بيقول إن فيه جديد.
const shellDigest = shortHash(shellSource());
const release = `manzil-${shortHash([
    ...assets.map(relative => `${relative}:${fileHashes.get(relative)}`),
    `index.html:${shellDigest}`
].join('\n'))}`;

function versionFor(relative) {
    if (SHARED_RELEASE_ASSETS.has(relative)) return release;
    return fileHashes.get(relative);
}

/** الصفحة قبل ختم ?v= — البصمة بتتحسب من هنا عشان متبقاش دائرية. */
function shellSource() {
    const template = fs.readFileSync(templatePath, 'utf8')
        .split('\n')
        .flatMap(line => {
            const match = line.match(includePattern);
            if (!match) return [line];
            const partial = fs.readFileSync(path.join(root, 'src', 'partials', match[1]), 'utf8');
            return partial.replace(/\n$/, '').split('\n');
        })
        .join('\n');

    // الملف الحرج بيتحط جوه الصفحة نفسها: رابط خارجي كان لسه طلب شبكة قبل أول رسمة.
    const inline = template.replace('<!-- @critical-css -->', () => {
        const critical = fs.readFileSync(path.join(root, 'css', 'style-critical.css'), 'utf8').trim();
        if (!critical) throw new Error('css/style-critical.css is empty: run node scripts/build-critical-css.mjs first');
        return '<style>\n' + critical + '\n</style>';
    });

    return inline;
}

function stampIndex() {
    return shellSource().replace(/(src|href)="((?:css|js|icons|fonts|vendor)\/[^"?]+|manifest\.json)"/g, (whole, attribute, url) => {
        const version = versionFor(url);
        return version ? `${attribute}="${url}?v=${version}"` : whole;
    });
}

/**
 * بيحط بصمة كل أصل على مساره جوه قايمة تخزين؛ الأصل الغائب بيسيب سطره زي ما هو.
 * @param {string} body
 */
function stampShellBlock(body) {
    return body.replace(RE_DOT_SLASH_ENTRY, (entry, raw) => {
        const relative = raw.replace(VERSION_QUERY_SUFFIX, '');
        const version = versionFor(relative);
        return version ? `'./${relative}?v=${version}'` : entry;
    });
}

function stampServiceWorker() {
    return fs.readFileSync(swTemplatePath, 'utf8')
        .replace(CACHE_LITERAL, `const CACHE_NAME = '${release}';`)
        .replace(SHELL_BLOCK, (whole, open, body, close) => open + stampShellBlock(body) + close)
        .replace(OPTIONAL_SHELL_BLOCK, (whole, open, body, close) => open + stampShellBlock(body) + close);
}

function stampTelemetry() {
    return fs.readFileSync(telemetryTemplatePath, 'utf8')
        .replace(RELEASE_LITERAL, `const RELEASE = '${release}';`)
        .replace(VERSION_LITERAL, `const VERSION = '${readableVersion}';`);
}

const outputs = [
    { file: indexPath, name: 'index.html', content: stampIndex() },
    { file: swPath, name: 'sw.js', content: stampServiceWorker() },
    { file: telemetryPath, name: 'js/telemetry.js', content: stampTelemetry() },
    { file: versionPath, name: 'version.json', content: `{\n    "version": "${readableVersion}",\n    "release": "${release}"\n}\n` }
];

// لو القالب فيه توكن ما اتحوّلش، الملف المولّد بيطلع فيه __MANZIL_RELEASE__
// حرفيًا والكاش بيطلب مسار مختلف عن اللي بيتخزن. نرفض البناء بدل ما يعدي صامت.
const unstamped = outputs.filter(output => output.content.includes(RELEASE_TOKEN));
if (unstamped.length) {
    console.error(`${unstamped.map(output => output.name).join(', ')} still contain ${RELEASE_TOKEN}; the template left a placeholder the stamping step does not rewrite`);
    process.exit(1);
}

if (process.argv.includes('--check')) {
    const stale = outputs.filter(output => !fs.existsSync(output.file) || fs.readFileSync(output.file, 'utf8') !== output.content);
    if (stale.length) {
        console.error(`${stale.map(output => output.name).join(', ')} out of date. Run: npm run build:index`);
        process.exit(1);
    }
    console.log(`assets match the release ${release}`);
} else {
    outputs.forEach(output => fs.writeFileSync(output.file, output.content));
    console.log(`Rebuilt index.html, sw.js, telemetry.js and version.json for ${release}`);
}