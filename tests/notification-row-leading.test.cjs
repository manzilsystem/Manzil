const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const css = fs.readFileSync('css/style.css', 'utf8');
const access = fs.readFileSync('js/access.js', 'utf8');

const LINES = ['manager-notification-title', 'manager-notification-body', 'manager-notification-date'];

test('every line of a manager notification row carries its own class', () => {
    assert.match(access, /class="manager-notification-title text-xs font-bold"/);
    assert.match(access, /class="manager-notification-body block text-xs mt-1 whitespace-pre-line"/);
    assert.match(access, /class="manager-notification-date block text-xs mt-1"/);
});

test('notification colours come from design tokens, not fixed utility colours', () => {
    for (const cls of ['manager-notification-body', 'manager-notification-date']) {
        const rule = css.match(
            new RegExp(`\\.manager-notification-row \\.${cls}[^{]*\\{[^}]*color: var\\(--ds-text-\\d\\)`)
        );
        assert.ok(rule, `.manager-notification-row .${cls} must take its colour from a --ds-text-* token`);
    }
    assert.match(css, /\.manager-notifications-group-label[^{]*\{[^}]*color: var\(--ds-text-\d\)/);
    assert.match(css, /\.manager-notifications-mark-all[^{]*\{[^}]*color: var\(--ds-primary-ink\)/);
    assert.match(access, /class="ds-badge ds-badge--primary shrink-0">جديد</);
});

test('notification leading is at least 1.6x the font size, so Arabic lines cannot collide', () => {
    // Tailwind's text-xs is 12px/16px = 1.33, which let the wrapped body lines overlap
    // at 390 and 1440. The fix must use the token scale, not a magic number.
    const token = css.match(/--leading-175:\s*([\d.]+);/);
    assert.ok(token, '--leading-175 must exist in the leading scale');
    assert.ok(Number(token[1]) >= 1.6, `notification leading must be at least 1.6, got ${token[1]}`);
    for (const cls of LINES) {
        const rule = css.match(
            new RegExp(`\\.manager-notification-row \\.${cls}[^{]*\\{[^}]*line-height: var\\(--leading-175\\)`)
        );
        assert.ok(rule, `.manager-notification-row .${cls} must take its line-height from --leading-175`);
    }
});
