const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const dir = 'fonts/fontawesome';

test('Font Awesome 6.4.0 is served from the app origin and never from a CDN', () => {
    const html = read('index.html');
    const css = read(`${dir}/all.min.css`);
    assert.match(html, /<link rel="stylesheet" href="fonts\/fontawesome\/all\.min\.css\?v=[0-9a-f]+">/);
    assert.ok(!html.includes('cdnjs.cloudflare.com'), 'index.html must not reference cdnjs');
    assert.match(css, /Font Awesome Free 6\.4\.0/);
    assert.ok(!/https?:\/\//.test(css.replace(/\/\*[\s\S]*?\*\//, '')), 'the stylesheet must not load remote files');
});

test('every Font Awesome font file is woff2, hashed in the stylesheet and pre-cached', () => {
    const css = read(`${dir}/all.min.css`);
    const sw = read('sw.js');
    const files = fs.readdirSync(path.join(root, dir)).filter(name => name.endsWith('.woff2'));
    assert.ok(files.length >= 4);
    assert.ok(sw.includes(`./${dir}/all.min.css?v=`), 'stylesheet must be in the service worker shell');
    for (const file of files) {
        const bytes = fs.readFileSync(path.join(root, dir, file));
        assert.equal(bytes.subarray(0, 4).toString(), 'wOF2', `${file} must be woff2`);
        const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 10);
        assert.ok(css.includes(`./${file}?v=${hash}`), `${file} url must carry its content hash`);
        assert.ok(sw.includes(`./${dir}/${file}?v=${hash}`), `${file} must be in the service worker shell`);
    }
    for (const match of css.matchAll(/url\(\.\/([^)?]+)/g)) {
        assert.ok(fs.existsSync(path.join(root, dir, match[1])), `${match[1]} is referenced but missing`);
    }
});
