const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

// Tailwind's `space-y-*` utilities put `margin-block-end` on every child except the last
// (`:where(.space-y-3 > :not(:last-child))`). The `:where()` wrapper carries zero specificity
// and the rule does not look at rendering, so a child hidden with `.hidden` still counts as
// "not the last child": the margin lands on the last *visible* element and the container keeps
// a strip of dead space with nothing under it. Flex column plus `gap-*` spaces only rendered
// children, so that is what these containers use instead. This test keeps the pattern out.

const root = path.join(__dirname, '..');
const partialsDir = path.join(root, 'src', 'partials');

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const SPACE_Y = /^space-y(?:-|$)/;

const lineStarts = text => {
    const starts = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
    return starts;
};
const lineAt = (starts, index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= index) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
};

// Blank out comments without moving any character, so line numbers stay true.
const stripComments = html => html.replace(/<!--[\s\S]*?-->/g, match => match.replace(/[^\n]/g, ' '));

const classList = attrs => {
    const match = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attrs);
    if (!match) return [];
    return (match[1] ?? match[2] ?? '').split(/\s+/).filter(Boolean);
};

const parse = html => {
    const text = stripComments(html);
    const starts = lineStarts(text);
    const nodes = [];
    const stack = [];
    const tagRe = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
    let match;
    while ((match = tagRe.exec(text))) {
        const [, closing, rawTag, attrs, selfClosing] = match;
        const tag = rawTag.toLowerCase();
        if (closing) {
            for (let i = stack.length - 1; i >= 0; i--) {
                if (stack[i].tag === tag) {
                    stack.length = i;
                    break;
                }
            }
            continue;
        }
        const node = { tag, classes: classList(attrs), children: [], line: lineAt(starts, match.index) };
        if (stack.length) stack[stack.length - 1].children.push(node);
        nodes.push(node);
        if (!selfClosing && !VOID.has(tag)) stack.push(node);
    }
    return nodes;
};

const violations = html => parse(html)
    .filter(node => node.classes.some(name => SPACE_Y.test(name)))
    .filter(node => {
        const last = node.children[node.children.length - 1];
        return Boolean(last) && last.classes.includes('hidden');
    })
    .map(node => {
        const last = node.children[node.children.length - 1];
        const space = node.classes.find(name => SPACE_Y.test(name));
        return `${node.tag}.${space} at line ${node.line} ends with hidden <${last.tag}>`;
    });

test('no space-y container ends with a hidden child', () => {
    const files = fs.readdirSync(partialsDir).filter(name => name.endsWith('.html'));
    assert.ok(files.length > 0, 'no partials found');
    const found = [];
    for (const file of files) {
        const html = fs.readFileSync(path.join(partialsDir, file), 'utf8');
        for (const violation of violations(html)) found.push(`${file}: ${violation}`);
    }
    assert.deepEqual(found, [], `hidden last child leaves dead space; use flex flex-col + gap-* instead:\n${found.join('\n')}`);
});
