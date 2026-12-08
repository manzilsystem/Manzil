const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const assistant = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');
const modals = fs.readFileSync(path.join(root, 'src', 'partials', 'modals.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');

test('the first-open intro is shown once and says it will not repeat', () => {
    const greeting = assistant.slice(assistant.indexOf('function buildAssistantGreetingHtml'));
    const firstOpen = greeting.slice(0, greeting.indexOf('return full\n'));
    assert.match(firstOpen, /assistantMarkIntroSeen\(\)/);
    assert.match(firstOpen, /buildAssistantIntroCapabilitiesHtml/);
    assert.match(firstOpen, /buildAssistantIntroNoticeHtml/);
    assert.match(assistant, /أول مرة بس<\/b> ومش هيتكرر/);
});

test('the intro topics match the «عم عبده» page in settings', () => {
    const panel = modals.slice(modals.indexOf('id="settings-panel-abdo"'));
    const manager = assistant.slice(assistant.indexOf('ASSISTANT_INTRO_CAPABILITIES_MANAGER = ['), assistant.indexOf('ASSISTANT_INTRO_CAPABILITIES_OWNER'));
    for (const title of ['التحصيلات', 'المتأخرات']) {
        assert.ok(manager.includes(`title: '${title}'`), title);
        assert.ok(panel.includes(`<b>${title}</b>`), title);
    }
    assert.ok(panel.includes('إعادة المقدمة'));
});

test('the button from the intro to settings is wired', () => {
    assert.match(app, /'openAbdoSettingsFromAssistant'/);
    assert.match(fs.readFileSync(path.join(root, 'js', 'settings.js'), 'utf8'), /function openAbdoSettingsFromAssistant/);
});
