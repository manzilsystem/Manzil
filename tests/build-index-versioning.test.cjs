const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

// A small copy of the repo: only what scripts/build-index.mjs reads. Missing
// asset folders are fine — the script simply has nothing to hash there.
function makeBuildDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manzil-build-'));
    // icons: عشان اختبار الـpreload يقدر يتأكد إن الشعار بياخد ?v= زي الـimg.
    for (const entry of ['index.html', 'sw.js', 'version.json', 'manifest.json', 'css', 'js', 'src', 'icons']) {
        fs.cpSync(path.join(root, entry), path.join(dir, entry), { recursive: true });
    }
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.copyFileSync(path.join(root, 'scripts', 'build-index.mjs'), path.join(dir, 'scripts', 'build-index.mjs'));
    return dir;
}

function build(dir) {
    execFileSync(process.execPath, [path.join(dir, 'scripts', 'build-index.mjs')], { cwd: dir });
}

const versionOf = (source, asset) => {
    const match = source.match(new RegExp(`${asset.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\?v=([0-9a-z]+)`));
    return match ? match[1] : null;
};

test('a file that changes gets a new ?v= and the old token is gone everywhere', () => {
    const dir = makeBuildDir();
    build(dir);
    const indexBefore = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    const swBefore = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
    const before = versionOf(indexBefore, 'js/app.js');
    assert.ok(before, 'js/app.js must carry a ?v= token');

    fs.appendFileSync(path.join(dir, 'js', 'app.js'), '\n// changed for the version test\n');
    build(dir);

    const indexAfter = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    const swAfter = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
    const after = versionOf(indexAfter, 'js/app.js');
    assert.notEqual(after, before, 'the token follows the bytes, not the build time');
    assert.ok(!indexAfter.includes(`js/app.js?v=${before}`), 'index.html must not keep the old token');
    assert.ok(!swAfter.includes(`js/app.js?v=${before}`), 'the service worker shell must not keep the old token');
    assert.ok(swAfter.includes(`js/app.js?v=${after}`), 'the shell must point at the new token');
    assert.equal(versionOf(indexBefore, 'js/state.js'), versionOf(indexAfter, 'js/state.js'), 'untouched files keep their token');
});

test('two builds of the same content are byte-identical, so the version is never time-based', () => {
    const dir = makeBuildDir();
    build(dir);
    const first = ['index.html', 'sw.js', 'js/telemetry.js', 'version.json']
        .map(file => fs.readFileSync(path.join(dir, file), 'utf8'));
    build(dir);
    const second = ['index.html', 'sw.js', 'js/telemetry.js', 'version.json']
        .map(file => fs.readFileSync(path.join(dir, file), 'utf8'));
    assert.deepEqual(second, first, 'nothing may depend on the clock');
});

test('version.json carries the same release as the service worker cache and the telemetry build', () => {
    const dir = makeBuildDir();
    build(dir);
    const version = JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8'));
    const sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
    const telemetry = fs.readFileSync(path.join(dir, 'js', 'telemetry.js'), 'utf8');
    assert.match(version.release, /^manzil-[0-9a-f]{10}$/);
    assert.ok(sw.includes(`const CACHE_NAME = '${version.release}';`), 'the cache name must equal the deployed release');
    assert.ok(telemetry.includes(`const RELEASE = '${version.release}';`), 'the running release must equal the deployed one');
});

test('a change inside a partial alone moves the release, so the shell is never cached under an old id', () => {
    const dir = makeBuildDir();
    build(dir);
    const before = JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8')).release;

    // index.html is generated from src/partials and is not an asset folder entry,
    // so before this guard an HTML-only change kept the same release id: the
    // service worker kept the old cached shell and the update check saw no news.
    fs.appendFileSync(path.join(dir, 'src', 'partials', 'main-tabs.html'), '\n<!-- partial-only change -->\n');
    build(dir);

    const after = JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8')).release;
    assert.notEqual(after, before, 'an HTML-only change must move the release id');
    const sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
    assert.ok(sw.includes(`const CACHE_NAME = '${after}';`), 'the shell cache must take the new release id');
});

test('a stale version.json fails the build check', () => {
    const dir = makeBuildDir();
    build(dir);
    fs.writeFileSync(path.join(dir, 'version.json'), '{\n    "release": "manzil-0000000000"\n}\n');
    assert.throws(
        () => execFileSync(process.execPath, [path.join(dir, 'scripts', 'build-index.mjs'), '--check'], { cwd: dir, stdio: 'pipe' }),
        /version\.json out of date/
    );
});

// الشعار هو أكبر عنصر بيترسم في شاشة الدخول على الموبايل، والـpreload بيخليه
// يبدأ التحميل مع الـHTML بدل ما يستنى الـparser يوصله. الـpreload لازم يشاور
// على نفس النسخة اللي الـ<img> بيطلبها، وإلا بيبقى تحميل مكرر مش تسريع.
test('the shell preloads the login logo with the same ?v= the img asks for', () => {
    const template = fs.readFileSync(path.join(root, 'src', 'index.template.html'), 'utf8');
    assert.match(template, /<link rel="preload" href="icons\/manzil-brand\.svg" as="image" type="image\/svg\+xml"/);

    const dir = makeBuildDir();
    build(dir);
    const index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    const preload = index.match(/rel="preload" href="icons\/manzil-brand\.svg\?v=([0-9a-z]+)"/);
    const image = index.match(/<img src="icons\/manzil-brand\.svg\?v=([0-9a-z]+)"/);
    assert.ok(preload, 'the built index must preload the logo with a ?v= token');
    assert.ok(image, 'the login logo img must carry a ?v= token');
    assert.equal(preload[1], image[1], 'the preload and the img must ask for the same version');
});
