const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const crudSource = fs.readFileSync(path.join(root, 'js', 'crud.js'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');

// رمز المالك المؤقت بيتعرض مرة واحدة، فالإغلاق بالغلط (ضغطة بره المودال أو Esc)
// لازم يسأل الأول. الرفض بيسيب النافذة والرمز زي ما هما.
function createHarness({ confirmed }) {
    const confirms = [];
    const visibility = [];
    const input = { value: '4821' };
    const modal = { id: 'ownerTempPinModal' };
    const sandbox = {
        console: { error() {} },
        document: { getElementById: id => (id === 'ownerTempPinValue' ? input : id === 'ownerTempPinModal' ? modal : null) },
        setModalVisibility: (node, visible) => visibility.push({ id: node && node.id, visible }),
        appConfirmRecord: async options => { confirms.push(options); return confirmed; },
    };
    const app = vm.runInNewContext(`${crudSource}\n({ confirmCloseOwnerTempPinModal })`, sandbox, { filename: 'js/crud.js' });
    return { app, confirms, visibility, input };
}

test('cancelling the close confirmation keeps the temp-PIN modal open with its PIN', async () => {
    const { app, confirms, visibility, input } = createHarness({ confirmed: false });

    await app.confirmCloseOwnerTempPinModal();

    assert.equal(confirms.length, 1);
    assert.equal(confirms[0].title, 'تأكيد إغلاق نافذة الرمز');
    assert.match(confirms[0].message, /الرمز المؤقت بيظهر مرة واحدة/);
    assert.equal(visibility.length, 0);
    assert.equal(input.value, '4821');
});

test('confirming the close hides the modal and clears the PIN', async () => {
    const { app, confirms, visibility, input } = createHarness({ confirmed: true });

    await app.confirmCloseOwnerTempPinModal();

    assert.equal(confirms.length, 1);
    assert.equal(JSON.stringify(visibility), JSON.stringify([{ id: 'ownerTempPinModal', visible: false }]));
    assert.equal(input.value, '');
});

test('an empty PIN closes without asking', async () => {
    const { app, confirms, visibility, input } = createHarness({ confirmed: false });
    input.value = '   ';

    await app.confirmCloseOwnerTempPinModal();

    assert.equal(confirms.length, 0);
    assert.equal(visibility.length, 1);
});

test('backdrop clicks and Escape on the temp-PIN modal go through the confirmation', () => {
    const backdrop = appSource.slice(appSource.indexOf('function handleModalBackdropClick'), appSource.indexOf('document.addEventListener(\'click\', handleModalBackdropClick)'));
    assert.match(backdrop, /target\.id === 'ownerTempPinModal'[\s\S]*confirmCloseOwnerTempPinModal\(\)/);

    const keyboard = appSource.slice(appSource.indexOf('function handleModalKeyboard'), appSource.indexOf('let pdfLibraryPromise'));
    assert.match(keyboard, /modal\.id === 'ownerTempPinModal'[\s\S]*confirmCloseOwnerTempPinModal\(\)/);
});
