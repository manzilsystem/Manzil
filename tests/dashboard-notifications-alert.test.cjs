const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const access = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');

function loadHandler() {
    const closed = [];
    const menu = { classList: { contains: () => false } };
    const control = { contains: target => target === 'inside-bell' };
    const document = {
        getElementById: id => (id === 'managerNotificationsMenu' ? menu : id === 'managerNotificationsControl' ? control : null)
    };
    const start = access.indexOf('function handleManagerNotificationsOutsideClick(event)');
    const end = access.indexOf('\n}', start) + 2;
    const sandbox = { document, closeManagerNotifications: () => closed.push(true) };
    vm.runInNewContext(`${access.slice(start, end)}\nthis.handle = handleManagerNotificationsOutsideClick;`, sandbox);
    return { handle: sandbox.handle, closed };
}

const target = closestResult => ({ closest: selector => (selector.includes('dashboardNotificationsAlert') ? closestResult : null) });

test('tapping «افتح» on the dashboard alert leaves the notifications menu open', () => {
    const { handle, closed } = loadHandler();
    handle({ target: target('button') });
    assert.equal(closed.length, 0, 'the alert button is not an outside click: the menu used to close in the same tap');
});

test('a click anywhere else still closes the menu', () => {
    const { handle, closed } = loadHandler();
    handle({ target: target(null) });
    assert.equal(closed.length, 1);
});

test('the alert button and the bell open the same menu', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const alert = html.slice(html.indexOf('id="dashboardNotificationsAlert"'), html.indexOf('id="dashboardNotificationsAlert"') + 600);
    assert.match(alert, /data-action="toggleManagerNotifications"/, 'the alert row opens the notifications menu itself');
});
