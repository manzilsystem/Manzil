const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const cascade = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261206150000_assistant_messages_sender_cascade.sql'),
    'utf8'
);

test('deleting an account also deletes the messages it sent to the assistant', () => {
    // ON DELETE SET NULL violated assistant_messages_sender_consistency, so the Auth
    // admin delete answered 500 for anyone who had ever talked to عم عبده.
    assert.match(cascade, /drop constraint assistant_messages_sender_id_fkey/i);
    assert.match(cascade, /foreign key \(sender_id\) references auth\.users\(id\) on delete cascade/i);
});
