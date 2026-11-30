const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const migration = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261126010000_settlement_counts_subscription_payments.sql'), 'utf8'
);
const atomic = fs.readFileSync(path.join(root, 'tests/atomic-persistence.integration.sql'), 'utf8');
const tableGrants = fs.readFileSync(path.join(root, 'tests/table-grants.integration.sql'), 'utf8');
const snapshotMigration = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261106203433_partial_settlement_income.sql'), 'utf8'
);
const reportMigration = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261119232103_period_report_rpc.sql'), 'utf8'
);

test('the migration retires the subscription-income ban and redefines the cap', () => {
    // Both rewrites are fail-closed pg_get_functiondef replacements.
    assert.match(migration, /pg_get_functiondef/);
    assert.match(migration, /refusing an unsafe rewrite/);
    assert.match(migration, /private\.persist_building_snapshot\(uuid,bigint,uuid,jsonb\)/);
    assert.match(migration, /private\.get_period_report\(uuid,date,date,text,text,uuid\)/);
    // The ban block is carried verbatim as the replacement target.
    assert.match(migration, /settlement_conflicts_with_subscription_income/);
    // The new cap subtracts the month's subscription payments from the agreement.
    assert.match(migration, /sub_payment\.purpose_code = 'subscription'/);
    assert.match(migration, /SUM\(payment\.amount\) \+ COALESCE/);
    // The report outstanding counts subscription income on settled months too.
    assert.match(migration, /income_rows\.purpose_code = 'subscription'[\s\S]*?income_rows\.settlement_adjustment_id = scoped_resident_months\.settlement_id/);
    // Privileges are restored after the rewrites.
    assert.match(migration, /GRANT EXECUTE ON FUNCTION private\.persist_building_snapshot\(uuid, bigint, uuid, jsonb\)\s+TO authenticated/);
    assert.match(migration, /GRANT EXECUTE ON FUNCTION private\.get_period_report\(uuid, date, date, text, text, uuid\)\s+TO authenticated/);
});

test('replacement targets match the deployed function sources verbatim', () => {
    // Guard against drift: the patterns the migration searches for must exist in the
    // migrations that created the deployed bodies, or the fail-closed guard aborts.
    const conflictPattern = /RAISE EXCEPTION 'settlement_conflicts_with_subscription_income'/;
    const capPattern = /GROUP BY settlement\.id, settlement\.amount\s+HAVING SUM\(payment\.amount\) > settlement\.amount/;
    const outstandingPattern = /scoped_resident_months\.settlement_id IS NULL\s+AND income_rows\.purpose_code = 'subscription'/;
    assert.match(snapshotMigration, conflictPattern);
    assert.match(snapshotMigration, capPattern);
    assert.match(reportMigration, outstandingPattern);
    // The migration embeds those exact blocks.
    assert.match(migration, conflictPattern);
    assert.match(migration, capPattern);
    assert.ok(migration.includes("AND (\n                      (scoped_resident_months.settlement_id IS NOT NULL"));
});

test('integration harnesses replay the migration after its dependencies', () => {
    assert.match(atomic, /20261119232103_period_report_rpc\.sql[\s\S]*?20261120090000_period_report_method_share_fix\.sql[\s\S]*?20261126010000_settlement_counts_subscription_payments\.sql/);
    assert.match(tableGrants, /20261120090000_period_report_method_share_fix\.sql[\s\S]*?20261126010000_settlement_counts_subscription_payments\.sql/);
});

test('the prior balance migration is additive and every rewrite target matches the source exactly once', () => {
    const prior = fs.readFileSync(path.join(root, 'supabase/migrations/20261130150000_prior_balance_adjustment.sql'), 'utf8');
    assert.match(prior, /CHECK \(kind IN \('waiver', 'discount', 'settlement', 'prior_balance'\)\)/);
    assert.match(prior, /DROP CONSTRAINT IF EXISTS resident_adjustments_kind_check/);
    assert.match(prior, /CREATE UNIQUE INDEX IF NOT EXISTS resident_adjustments_one_prior_balance_per_month_idx[\s\S]*?\(building_id, resident_id, effective_month\)\s+WHERE kind = 'prior_balance'/);
    assert.match(prior, /prior_balance_exceeds_due' USING ERRCODE = '22023'/);
    assert.match(prior, /refusing an unsafe rewrite/);
    assert.doesNotMatch(prior, /\b(GRANT|REVOKE|POLICY|DROP TABLE|DELETE FROM|UPDATE public)\b/i);
    const olds = {};
    for (const match of prior.matchAll(/v_(\w+)_old text := \$p\$([\s\S]*?)\$p\$/g)) olds[match[1]] = match[2];
    assert.deepEqual(Object.keys(olds), ['kind', 'cap', 'r1', 'r2', 'r3', 'r4', 'r5']);
    const count = (text, part) => text.split(part).length - 1;
    ['kind', 'cap'].forEach(key => assert.equal(count(snapshotMigration, olds[key]), 1, key));
    ['r1', 'r2', 'r3', 'r4', 'r5'].forEach(key => assert.equal(count(reportMigration, olds[key]), 1, key));
    // Prior balance is never counted as collected cash.
    assert.doesNotMatch(prior, /collected_cents\s*[+=]/);
    assert.match(prior, /'priorBalanceCents'/);
    const order = text => ['20261126010000_settlement', '20261130150000_prior_balance'].map(name => text.indexOf(name));
    [atomic, tableGrants].forEach(text => {
        const [settlement, priorAt] = order(text);
        assert.ok(settlement > 0 && priorAt > settlement);
    });
    assert.match(tableGrants, /\\ir prior-balance\.integration\.sql/);
});
