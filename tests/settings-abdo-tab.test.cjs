const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('index.html');
const partials = read('src/partials/modals.html');
const settings = read('js/settings.js');
const app = read('js/app.js');
const assistant = read('js/assistant.js');

const SOURCE = partials.includes('settings-panel-abdo') ? partials : html;

test('«عم عبده» is a ninth settings tab wired to nav, card grid and panel', () => {
    assert.match(settings, /SETTINGS_TABS = \[[^\]]*'abdo'\]/);
    assert.match(settings, /abdo:'fa-user-tie'/);
    assert.match(settings, /abdo: 'عم عبده'/);
    assert.match(SOURCE, /id="settings-tab-abdo"/);
    assert.match(SOURCE, /id="settings-panel-abdo"/);
    assert.match(SOURCE, /aria-controls="settings-panel-abdo"/);
    assert.match(SOURCE, /data-settings-nav="abdo"/);
    assert.match(SOURCE, /data-action="switchSettingsTab" data-args='\["abdo"\]'/);
});

test('the tab never offers a save button: it holds no form fields', () => {
    assert.match(
        settings,
        /settingsSaveButton'\)\?\.classList\.toggle\('hidden', tab === 'abdo' \|\| tab === 'account' \|\| tab === 'security' \|\| tab === 'devices'\)/,
        'the save button is hidden on the عم عبده tab'
    );
});

test('the tab keeps the assistant identity: same picture and same name', () => {
    const panel = SOURCE.slice(SOURCE.indexOf('id="settings-panel-abdo"'));
    const end = panel.indexOf('</section>\n                </div>');
    const body = panel.slice(0, end > 0 ? end : 4000);
    assert.match(body, /icons\/assistant-abbah\.webp/);
    assert.match(body, /alt="عم عبده"/);
    assert.match(body, /<b>عم عبده<\/b>/);
    assert.doesNotMatch(body, /أحمد|محمود|عبد الرحمن/);
});

test('the tab lists what the assistant answers and the two chat controls', () => {
    const panel = SOURCE.slice(SOURCE.indexOf('id="settings-panel-abdo"'));
    const body = panel.slice(0, panel.indexOf('</section>\n                </div>') > 0 ? panel.indexOf('</section>\n                </div>') : 4000);
    for (const heading of ['التحصيلات', 'المصروفات', 'الخزنة', 'المتأخرات', 'الشقق', 'التقارير', 'أسئلة عامة']) {
        assert.ok(body.includes('<b>' + heading + '</b>'), 'missing scope item: ' + heading);
    }
    assert.match(body, /data-action="resetAssistantIntroFromSettings"/);
    assert.match(body, /data-action="resetAssistantChatFromSettings"/);
});

test('both chat controls have handlers registered for the CSP-safe data-action dispatch', () => {
    assert.match(settings, /function resetAssistantIntroFromSettings\(\)/);
    assert.match(settings, /function resetAssistantChatFromSettings\(\)/);
    assert.match(settings, /resetAssistantIntro\(\)/);
    assert.match(settings, /resetAssistantChat\(\)/);
    assert.match(app, /'resetAssistantIntroFromSettings',/);
    assert.match(app, /'resetAssistantChatFromSettings',/);
    assert.match(assistant, /function resetAssistantIntro\(\)/);
    assert.match(assistant, /function resetAssistantChat\(\)/);
});

test('the tab styles use the shared settings tokens only', () => {
    const css = read('css/style.css');
    const start = css.indexOf('#settingsModal .settings-abdo-card');
    assert.ok(start > 0, 'abdo card styles exist');
    const block = css.slice(start, css.indexOf('#assistantModal > .assistant-shell', start));
    assert.match(block, /var\(--settings-accent\)/);
    assert.doesNotMatch(block, /#[0-9a-fA-F]{3,6}\b/, 'no raw hex colors in the abdo block');
});
