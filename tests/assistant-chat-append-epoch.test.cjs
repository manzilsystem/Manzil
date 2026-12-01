const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const supabaseSource = fs.readFileSync(path.join(root, 'js', 'supabase.js'), 'utf8');

// A client stub good enough for the assistant chat store: the conversation row carries the epoch, and each
// insert can move it, which is how a clear on another device lands between the epoch read and the write.
function createClientStub(options = {}) {
    const state = {
        epoch: options.epoch === undefined ? 'epoch-1' : options.epoch,
        inserted: [],
        clearsAfterInsert: [...(options.clearsAfterInsert || [])]
    };
    const context = () => (state.epoch ? { chat_epoch: state.epoch } : {});
    const conversations = () => ({
        upsert: () => ({
            select: () => ({
                single: async () => ({ data: { id: 'conversation-1', context: context() }, error: null })
            })
        }),
        select: () => ({
            eq: () => ({
                maybeSingle: async () => ({ data: { id: 'conversation-1', context: context() }, error: null })
            })
        })
    });
    const messages = () => ({
        insert: async row => {
            state.inserted.push(row);
            if (state.clearsAfterInsert.length) state.epoch = state.clearsAfterInsert.shift();
            return { error: null };
        }
    });
    return {
        state,
        from(table) {
            return table === 'assistant_conversations' ? conversations() : messages();
        }
    };
}

function createHarness(options = {}) {
    const client = createClientStub(options);
    const sandbox = {
        console,
        Date,
        Math,
        JSON,
        Promise,
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        navigator: { onLine: true, userAgent: 'node', serviceWorker: { ready: Promise.resolve(), addEventListener() {} } },
        location: { href: 'http://localhost/', origin: 'http://localhost', reload() {} },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        document: {
            getElementById: () => null,
            querySelector: () => null,
            addEventListener() {},
            createElement: () => ({ style: {}, classList: { add() {} }, setAttribute() {}, appendChild() {} }),
            body: { classList: { add() {}, remove() {}, toggle() {} } }
        },
        crypto: { randomUUID: () => 'uuid-1' },
        fetch: async () => ({ ok: true, json: async () => ({}) }),
        requestAnimationFrame: callback => callback()
    };
    sandbox.window = sandbox;
    sandbox.window.supabase = { createClient: () => client };
    const context = vm.createContext(sandbox);
    vm.runInContext(supabaseSource, context, { filename: 'js/supabase.js' });
    vm.runInContext(`
        activeSession = { user: { id: 'user-1' } };
        activeBuildingId = 'building-1';
        currentUserRole = 'manager';
        currentResidentId = null;
    `, context);
    const append = vm.runInContext('appendAssistantChatMessage', context);
    return { client, append };
}

test('a message written while another device clears stays in the chat', async () => {
    // The clear lands right after the insert: the row was stamped with the epoch the append read, which is
    // no longer the conversation's epoch.
    const { client, append } = createHarness({ epoch: 'epoch-1', clearsAfterInsert: ['epoch-2'] });
    assert.equal(await append('user', 'دفعت النهاردة', { source: 'local' }), true);
    assert.equal(client.state.inserted.length, 2, 'the message is stamped again into the new epoch');
    assert.equal(client.state.inserted[0].metadata.chat_epoch, 'epoch-1');
    assert.equal(client.state.inserted[1].metadata.chat_epoch, 'epoch-2');
    assert.equal(client.state.inserted[1].body, 'دفعت النهاردة', 'the words are kept');
    assert.equal(client.state.inserted[1].metadata.source, 'local', 'the caller metadata survives');
    assert.equal(client.state.inserted[1].sender_type, 'user');
});

test('an append with no clear writes once and keeps the current epoch', async () => {
    const { client, append } = createHarness({ epoch: 'epoch-1' });
    assert.equal(await append('assistant', '<p>تم</p>'), true);
    assert.equal(client.state.inserted.length, 1);
    assert.equal(client.state.inserted[0].metadata.chat_epoch, 'epoch-1');
    assert.equal(client.state.inserted[0].sender_type, 'assistant');
    assert.equal(client.state.inserted[0].sender_id, null);
});

test('a conversation without an epoch still records the message', async () => {
    const { client, append } = createHarness({ epoch: null });
    assert.equal(await append('user', 'سؤال'), true);
    assert.equal(client.state.inserted.length, 1);
    assert.equal('chat_epoch' in client.state.inserted[0].metadata, false, 'no epoch means no epoch field');
});

test('two clears in a row are re-stamped, and the loop is bounded', async () => {
    const { client, append } = createHarness({ epoch: 'epoch-1', clearsAfterInsert: ['epoch-2', 'epoch-3'] });
    assert.equal(await append('user', 'سؤال'), true);
    assert.equal(client.state.inserted.length, 3);
    assert.deepEqual(client.state.inserted.map(row => row.metadata.chat_epoch), ['epoch-1', 'epoch-2', 'epoch-3']);
    assert.equal(client.state.inserted[2].metadata.chat_epoch, client.state.epoch, 'the last write carries the live epoch');
});
