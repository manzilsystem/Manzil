const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

test('light theme maps dark-theme indigo and emerald utilities to semantic tokens', () => {
    assert.match(css, /\[data-theme="light"\] \.text-indigo-300,\[data-theme="light"\] \.text-indigo-400 \{ color:var\(--indigo-bright\); \}/);
    assert.match(css, /\[data-theme="light"\] \.text-emerald-300,\[data-theme="light"\] \.text-emerald-400 \{ color:var\(--state-success\); \}/);
    assert.match(css, /\[data-theme="light"\] \.bg-emerald-600 \{ background-color:var\(--state-success\)/);
});

test('notice modal header is deepened on dark-family themes and its cancel button has a light variant', () => {
    assert.match(css, /\[data-theme="dark"\] \.settings-modal-header \{ background:color-mix\(in srgb, var\(--accent-color\) 52%, #0b1020\); \}/);
    assert.match(css, /\[data-theme="light"\] #noticeModal \.bg-slate-800 \{/);
});

// WCAG 2.1 relative luminance and contrast ratio, so the numbers in this test are the real ones.
function luminance(hex) {
    const value = hex.replace('#', '');
    const channels = [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16) / 255)
        .map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrast(a, b) {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
}

test('the login shell re-points the accent ink to the light one in every theme', () => {
    const login = fs.readFileSync(path.join(__dirname, '..', 'css', 'login.css'), 'utf8');
    assert.match(login, /--c-primary-ink: #8fb0ff;/, 'the dark sign-in shell uses the light primary ink');
    assert.match(login, /html\[data-theme="light"\] #pinLockModal \{[\s\S]*?--c-primary-ink: #1d4ed8;/,
        'the light sign-in shell deepens it for the pale surface');
    assert.match(css, /#managerSignupModal \{ --c-primary-ink: #8FB0FF; \}/,
        'the sign-up dialog keeps its own accent ink');
});

test('the key icon keeps a light amber inside the dark login shell', () => {
    const login = fs.readFileSync(path.join(__dirname, '..', 'css', 'login.css'), 'utf8');
    assert.match(login, /#pinLockModal \.text-amber-300 \{ color: #f3d08a; \}/);
    assert.match(login, /html\[data-theme="light"\] #pinLockModal \.text-amber-300 \{ color: #8a5a12; \}/);
    assert.match(css, /#managerSignupModal \.text-amber-300 \{ color: #F3D08A; \}/,
        'the sign-up dialog keeps its own amber');
});

test('the light ink clears 4.5:1 on the login shell while the light-theme ink did not', () => {
    assert.ok(contrast('#F3D08A', '#071e28') >= 4.5, 'the key icon amber must clear 4.5:1: ' + contrast('#F3D08A', '#071e28').toFixed(2));
    const shell = '#07141d';
    assert.ok(contrast('#0B3FB8', shell) < 3, 'the light theme ink was the problem: ' + contrast('#0B3FB8', shell).toFixed(2));
    assert.ok(contrast('#8FB0FF', shell) >= 4.5, 'the login ink must clear 4.5:1: ' + contrast('#8FB0FF', shell).toFixed(2));
});
