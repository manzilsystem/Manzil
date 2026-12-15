const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const backupSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'backup.js'), 'utf8');

function createImportHarness(fileContent, options = {}) {
    const calls = { saves: 0, layoutUpdates: 0, layoutArgs: [], renders: 0, closes: 0, toasts: [], themes: [], billingWrites: [] };
    const sandbox = {
        state: {
            buildingName: 'Current building',
            residents: [],
            income: [],
            expenses: [],
            notices: [],
            auditLogs: [],
            adjustments: options.adjustments || []
        },
        normalizeBillingStartMonth: value => {
            const match = String(value || '').trim().match(/^(\d{4})-(0[1-9]|1[0-2])(?:-01)?$/);
            return match ? `${match[1]}-${match[2]}-01` : null;
        },
        requireManager: () => true,
        activeBuildingId: 'building-id',
        supabaseClient: {
            rpc: async (name, args) => {
                calls.layoutUpdates += 1;
                calls.layoutArgs.push({ name, args });
                return { data: { ok: true }, error: null };
            }
        },
        // Same shape as the app's own helpers: a suspension normalizes to month keys, and the write goes
        // through the RPC that owns the billing status table.
        normalizeBillingStatus: value => {
            if (!value || typeof value !== 'object' || value.status !== 'suspended') return null;
            const month = raw => {
                const match = String(raw || '').trim().match(/^(\d{4})-(0[1-9]|1[0-2])(?:-01)?$/);
                return match ? `${match[1]}-${match[2]}-01` : null;
            };
            const sinceMonth = month(value.sinceMonth);
            if (!sinceMonth) return null;
            const hasReview = !(value.reviewMonth === undefined || value.reviewMonth === null || value.reviewMonth === '');
            const reviewMonth = hasReview ? month(value.reviewMonth) : null;
            if (hasReview && (!reviewMonth || reviewMonth <= sinceMonth)) return null;
            return { status: 'suspended', sinceMonth, reviewMonth, reason: value.reason || 'other', note: String(value.note || '').trim() };
        },
        // Same shape as the app's period helpers: a flat can be paused more than once, and an open period
        // (reviewMonth null) is a valid suspension.
        getResidentBillingPeriods: resident => {
            const list = Array.isArray(resident && resident.billingPeriods) ? resident.billingPeriods : [];
            const normalized = list.map(period => sandbox.normalizeBillingStatus(period)).filter(Boolean)
                .sort((a, b) => a.sinceMonth.localeCompare(b.sinceMonth));
            if (normalized.length) return normalized;
            const single = sandbox.normalizeBillingStatus(resident && resident.billingStatus);
            return single ? [single] : [];
        },
        getResidentBillingPeriod: resident => {
            const periods = sandbox.getResidentBillingPeriods(resident);
            return periods.length ? periods[periods.length - 1] : null;
        },
        setResidentBillingStatusRemote: async (id, status, writeOptions) => {
            calls.billingWrites.push({ id, status, options: writeOptions || null });
            if (options.billingWriteFails) throw new Error('billing_status_not_saved');
        },
        confirm: () => options.confirm ?? true,
        cloneStateSnapshot: () => JSON.parse(JSON.stringify(sandbox.state)),
        saveWithRollback: async previous => {
            calls.saves += 1;
            if (options.saveResult === false) {
                sandbox.state = previous;
                return false;
            }
            return true;
        },
        toast: (message, type) => calls.toasts.push({ message, type }),
        renderAll: () => { calls.renders += 1; },
        applyThemeToDocument: theme => { calls.themes.push(theme); },
        closeModal: () => { calls.closes += 1; },
        console,
        document: {
            body: { setAttribute() {} },
            querySelector: () => ({ setAttribute() {} })
        },
        FileReader: class {
            constructor() { sandbox.reader = this; }
            readAsText() { this.result = fileContent; this.done = this.onload(); }
        }
    };
    const api = vm.runInNewContext(`${backupSource}\n({ importJSON })`, sandbox, {
        filename: 'js/backup.js'
    });
    const event = { target: { files: [{ size: Buffer.byteLength(fileContent) }], value: 'selected' } };
    return { api, sandbox, event, calls };
}

test('invalid JSON backup is rejected without mutating current state or saving', async () => {
    const harness = createImportHarness(JSON.stringify({ residents: [] }));
    const before = JSON.stringify(harness.sandbox.state);

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.equal(JSON.stringify(harness.sandbox.state), before);
    assert.equal(harness.calls.saves, 0);
    assert.equal(harness.calls.renders, 0);
    assert.equal(harness.calls.closes, 0);
    assert.equal(harness.event.target.value, '');
    assert.equal(harness.calls.toasts.at(-1).type, 'error');
});

test('cancelled JSON import leaves current state untouched', async () => {
    const valid = {
        buildingName: 'Imported building',
        residents: [],
        income: [],
        expenses: [],
        notices: []
    };
    const harness = createImportHarness(JSON.stringify(valid), { confirm: false });
    const before = JSON.stringify(harness.sandbox.state);

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.equal(JSON.stringify(harness.sandbox.state), before);
    assert.equal(harness.calls.saves, 0);
    assert.equal(harness.calls.renders, 0);
    assert.equal(harness.calls.closes, 0);
});

test('failed persistence rolls JSON import back to the previous state', async () => {
    const valid = {
        buildingName: 'Imported building',
        residents: [],
        income: [],
        expenses: [],
        notices: []
    };
    const harness = createImportHarness(JSON.stringify(valid), { saveResult: false });
    const before = JSON.stringify(harness.sandbox.state);

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.equal(JSON.stringify(harness.sandbox.state), before);
    assert.equal(harness.calls.saves, 1);
    assert.equal(harness.calls.renders, 0);
    assert.equal(harness.calls.closes, 0);
    assert.equal(harness.event.target.value, '');
    assert.equal(harness.calls.toasts.at(-1).type, 'error');
});

test('importing a file without adjustments clears the current settlement ledger', async () => {
    const valid = {
        buildingName: 'Imported building',
        residents: [],
        income: [],
        expenses: [],
        notices: []
    };
    const harness = createImportHarness(JSON.stringify(valid), {
        adjustments: [{ id: 'adjustment-old', residentId: 'resident-old', effectiveMonth: '2026-01-01', kind: 'waiver', amount: 50, reason: 'قديم' }]
    });

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.deepEqual(JSON.parse(JSON.stringify(harness.sandbox.state.adjustments)), []);
    assert.equal(harness.calls.saves, 1);
});

test('imported adjustments are normalized before they are persisted', async () => {
    const valid = {
        buildingName: 'Imported building',
        residents: [{ id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100 }],
        income: [],
        expenses: [],
        notices: [],
        adjustments: [{
            id: 'adjustment-1',
            residentId: 'resident-1',
            effectiveMonth: '2026-10',
            kind: 'discount',
            amount: '25.005',
            reason: '  تخفيض تعاوني  '
        }]
    };
    const harness = createImportHarness(JSON.stringify(valid));

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    const [adjustment] = harness.sandbox.state.adjustments;
    assert.equal(adjustment.effectiveMonth, '2026-10-01');
    assert.equal(adjustment.amount, 25.01);
    assert.equal(adjustment.reason, 'تخفيض تعاوني');
    assert.equal(typeof adjustment.createdAt, 'string');
    assert.equal(harness.calls.saves, 1);
    assert.equal(harness.calls.toasts.at(-1).type, 'success');
});

test('successful JSON import validates, persists, renders and closes the backup dialog', async () => {
    const valid = {
        buildingName: 'Imported building',
        residents: [],
        income: [],
        expenses: [],
        notices: []
    };
    const harness = createImportHarness(JSON.stringify(valid));

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.equal(harness.sandbox.state.buildingName, 'Imported building');
    assert.equal(harness.calls.saves, 1);
    assert.equal(harness.calls.renders, 1);
    assert.equal(harness.calls.closes, 1);
    assert.equal(harness.calls.toasts.at(-1).type, 'success');
});

test('a successful import applies the imported theme through the canonical applier', async () => {
    const valid = {
        buildingName: 'Imported building',
        currentTheme: 'emerald',
        residents: [],
        income: [],
        expenses: [],
        notices: []
    };
    const harness = createImportHarness(JSON.stringify(valid));

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.deepEqual(harness.calls.themes, ['dark'],
        'the retired emerald palette must restore as dark');
});

test('backups written before the palette cleanup still restore and land on dark', async () => {
    // Regression guard: emerald/ocean/sand/turquoise were live themes once, so
    // real backup files still carry them. None of them may make an import fail.
    for (const legacy of ['ocean', 'sand', 'turquoise']) {
        const harness = createImportHarness(JSON.stringify({
            buildingName: `Imported from ${legacy}`,
            currentTheme: legacy,
            residents: [],
            income: [],
            expenses: [],
            notices: []
        }));

        harness.api.importJSON(harness.event);
        await harness.sandbox.reader.done;

        assert.equal(harness.calls.saves, 1, `a ${legacy} backup must still be saved`);
        assert.equal(harness.sandbox.state.buildingName, `Imported from ${legacy}`,
            `a ${legacy} backup must restore its data`);
        assert.equal(harness.calls.toasts.at(-1).type, 'success',
            `a ${legacy} backup must not be rejected`);
        assert.deepEqual(harness.calls.themes, ['dark'],
            `the retired ${legacy} palette must restore as dark`);
    }
});

test('the theme colour palette is declared once and reused on import', () => {
    assert.doesNotMatch(backupSource, /dark:\s*'#0b1020'/,
        'backup.js must not redeclare the theme colour palette');
    assert.match(backupSource, /applyThemeToDocument\(/,
        'backup.js must apply the imported theme through the canonical applier');
});

const suspendedStatus = { status: 'suspended', sinceMonth: '2026-02-01', reviewMonth: '2026-08-01', reason: 'vacant', note: '' };

function importFileWithResident(resident) {
    return JSON.stringify({
        buildingName: 'Imported building',
        residents: [resident],
        income: [],
        expenses: [],
        notices: []
    });
}

test('an imported suspension is written through its own RPC, not lost with the snapshot', async () => {
    const resident = { id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100, billingStatus: suspendedStatus };
    const harness = createImportHarness(importFileWithResident(resident));

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.equal(harness.calls.billingWrites.length, 1);
    assert.equal(harness.calls.billingWrites[0].id, 'resident-1');
    assert.equal(harness.calls.billingWrites[0].status.status, 'suspended');
    assert.equal(harness.calls.billingWrites[0].status.sinceMonth, '2026-02-01');
    assert.equal(harness.calls.toasts.at(-1).type, 'success');
});

test('an unchanged suspension is not written again', async () => {
    const resident = { id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100, billingStatus: suspendedStatus };
    const harness = createImportHarness(importFileWithResident(resident));
    harness.sandbox.state.residents = [{ ...resident, billingStatus: { ...suspendedStatus } }];

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.equal(harness.calls.billingWrites.length, 0);
});

test('an apartment that was suspended before the import is released when the file says active', async () => {
    const resident = { id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100 };
    const harness = createImportHarness(importFileWithResident(resident));
    harness.sandbox.state.residents = [{ ...resident, billingStatus: suspendedStatus }];

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.equal(harness.calls.billingWrites.length, 1);
    assert.equal(harness.calls.billingWrites[0].status, null);
    assert.equal(harness.sandbox.state.residents[0].billingStatus, null);
});

test('a failed suspension write is reported and the screen keeps what the server holds', async () => {
    const resident = { id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100, billingStatus: suspendedStatus };
    const harness = createImportHarness(importFileWithResident(resident), { billingWriteFails: true });

    harness.api.importJSON(harness.event);
    await harness.sandbox.reader.done;

    assert.equal(harness.calls.billingWrites.length, 1);
    assert.equal(harness.calls.toasts.at(-1).type, 'error');
    assert.match(harness.calls.toasts.at(-1).message, /ساكن - شقة 1/);
    assert.equal(harness.sandbox.state.residents[0].billingStatus, null);
    assert.equal(harness.calls.renders, 1, 'the import itself still completes');
});
