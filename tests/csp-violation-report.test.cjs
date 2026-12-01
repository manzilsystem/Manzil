const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const telemetrySource = fs.readFileSync(path.join(root, 'js', 'telemetry.js'), 'utf8');

function createHarness() {
    const store = new Map();
    const listeners = {};
    const sandbox = {
        console,
        Date,
        JSON,
        Math,
        Promise,
        fetch: async () => ({ ok: true }),
        location: { hostname: 'localhost', pathname: '/index.html' },
        localStorage: {
            getItem: key => (store.has(key) ? store.get(key) : null),
            setItem: (key, value) => { store.set(key, String(value)); },
            removeItem: key => { store.delete(key); }
        },
        document: {
            addEventListener(type, handler) { listeners[type] = handler; }
        }
    };
    sandbox.window = sandbox;
    sandbox.window.addEventListener = (type, handler) => { listeners[type] = handler; };
    const context = vm.createContext(sandbox);
    vm.runInContext(telemetrySource, context, { filename: 'js/telemetry.js' });
    return { listeners, store };
}

test('a policy violation is recorded through the telemetry path', () => {
    const { listeners, store } = createHarness();
    assert.equal(typeof listeners.securitypolicyviolation, 'function', 'the shell must listen for policy violations');
    listeners.securitypolicyviolation({
        violatedDirective: "script-src-elem",
        blockedURI: 'inline',
        sourceFile: 'https://manzil.example/js/app.js',
        lineNumber: 42
    });
    const log = JSON.parse(store.get('manzil-error-log'));
    assert.equal(log.length, 1);
    // client_errors.kind only accepts error, rejection and manual; the message carries the csp marker.
    assert.equal(log[0].kind, 'error');
    assert.match(log[0].message, /^csp /);
    assert.match(log[0].message, /script-src-elem/);
    assert.match(log[0].message, /inline/);
    assert.equal(log[0].source, 'app.js');
    assert.equal(log[0].line, 42);
    assert.equal(log[0].path, '/index.html');
});

test('a violation without a directive still records something usable', () => {
    const { listeners, store } = createHarness();
    listeners.securitypolicyviolation({});
    const log = JSON.parse(store.get('manzil-error-log'));
    assert.equal(log.length, 1);
    assert.equal(log[0].kind, 'error');
    assert.match(log[0].message, /^csp /);
});
