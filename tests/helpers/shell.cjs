// الصفحة المبنية = src/index.template.html + الـpartials اللي بتتضمنها (build-index.mjs بيعمل نفس الحكاية).
// الاختبارات اللي بتسأل «الصفحة بتحمّل الملف ده؟» لازم تشوف الناتج الكامل، مش القالب لوحده.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const includePattern = /^[ \t]*<!-- @include ([^ ]+) -->$/;

function readShell() {
    const template = fs.readFileSync(path.join(root, 'src', 'index.template.html'), 'utf8');
    return template.split('\n').flatMap(line => {
        const match = line.match(includePattern);
        if (!match) return [line];
        const partial = fs.readFileSync(path.join(root, 'src', 'partials', match[1]), 'utf8');
        return partial.replace(/\n$/, '').split('\n');
    }).join('\n');
}

module.exports = { readShell };
