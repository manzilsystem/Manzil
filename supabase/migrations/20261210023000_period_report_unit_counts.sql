-- Period report: the per-month flat counters and the month-by-purpose split.
--
-- The report screen showed «شقق دفعت» و«شقق ما دفعتش» as zero for every month, and the
-- month-by-purpose block never appeared at all, while the same page computed the real
-- numbers from getCollectionStatsForMonths (December 2026: 19 due, 11 paid, 8 unpaid).
-- Cause: the screen renders the RPC payload, and private.get_period_report never carried
-- those fields. This migration widens the payload; it changes no stored row.
--   1. month_rows gains due_units, paid_units, partial_units and unpaid_units, counted per
--      resident-month with expected_cents > 0 and the same split as
--      getCollectionStatsForMonths: paid = nothing outstanding, partial = something paid
--      but not all, unpaid = nothing paid. Zero units in a month is a real zero.
--   2. month_json publishes those counters plus purposeCents, the month's income grouped by
--      purpose code, which is what the month-by-purpose block reads.
-- Both are additive: a client that ignores them sees exactly the same report as before.
--
-- A field the source does not carry stays absent, so the client hides the column instead of
-- printing a zero: undefined is not 0. The counters are always present here, so from this
-- migration on the two columns are always shown and a zero prints as ٠.
--
-- One transaction. The function body is rewritten with pg_get_functiondef plus exact,
-- fail-closed replacements: each one must match exactly once (or already be applied),
-- otherwise the migration stops with 'refusing an unsafe rewrite' and nothing changes.
-- Counts before: the function body has no due_units / paid_units / unpaid_units / purposeCents
-- and month_json has no 'dueUnits' key. After: month_rows has four *_units columns and
-- month_json has 'dueUnits', 'paidUnits', 'partialUnits', 'unpaidUnits' and 'purposeCents'.
-- Re-running is inert: every replacement is skipped once its result is present.
--
-- Rollback: capture the previous definition with
--   SELECT pg_get_functiondef('private.get_period_report(uuid,date,date,text,text,uuid)'::regprocedure);
-- before applying, and restore it with CREATE OR REPLACE FUNCTION ... AS <captured text>
-- if the widening has to be undone. No data changes, so nothing else needs reversing.

DO $migration$
DECLARE
    v_report regprocedure := 'private.get_period_report(uuid,date,date,text,text,uuid)'::regprocedure;
    v_definition text;
    v_olds text[];
    v_news text[];
    v_index integer;
    v_matches integer;

    -- month_rows: four flat counters next to the amounts they describe.
    v_units_old text := $p$            CASE WHEN v_purpose IS NULL OR v_purpose = 'subscription' THEN COALESCE((SELECT SUM(dues.prior_balance_cents) FROM dues WHERE dues.month_key = month_list.month_key), 0) ELSE 0 END AS prior_balance_cents
        FROM month_list$p$;
    v_units_new text := $p$            CASE WHEN v_purpose IS NULL OR v_purpose = 'subscription' THEN COALESCE((SELECT SUM(dues.prior_balance_cents) FROM dues WHERE dues.month_key = month_list.month_key), 0) ELSE 0 END AS prior_balance_cents,
            -- عدّاد الشقق: صف لكل شقة في الشهر ليها مستحق > 0. المسدد = مفيش عليه باقي،
            -- والجزئي = دفع بعضه، والمش مدفوع = لسه ما دفعش. نفس تقسيم getCollectionStatsForMonths.
            CASE WHEN v_purpose IS NULL OR v_purpose = 'subscription' THEN (SELECT COUNT(*) FROM dues WHERE dues.month_key = month_list.month_key AND dues.expected_cents > 0) ELSE 0 END AS due_units,
            CASE WHEN v_purpose IS NULL OR v_purpose = 'subscription' THEN (SELECT COUNT(*) FROM dues WHERE dues.month_key = month_list.month_key AND dues.expected_cents > 0 AND dues.outstanding_cents <= 0) ELSE 0 END AS paid_units,
            CASE WHEN v_purpose IS NULL OR v_purpose = 'subscription' THEN (SELECT COUNT(*) FROM dues WHERE dues.month_key = month_list.month_key AND dues.expected_cents > 0 AND dues.outstanding_cents > 0 AND dues.outstanding_cents < dues.expected_cents) ELSE 0 END AS partial_units,
            CASE WHEN v_purpose IS NULL OR v_purpose = 'subscription' THEN (SELECT COUNT(*) FROM dues WHERE dues.month_key = month_list.month_key AND dues.expected_cents > 0 AND dues.outstanding_cents >= dues.expected_cents) ELSE 0 END AS unpaid_units
        FROM month_list$p$;

    -- month_json: publish the counters, and the month's income split by purpose code.
    v_json_old text := $p$            'priorBalanceCents', month_rows.prior_balance_cents,$p$;
    v_json_new text := $p$            'priorBalanceCents', month_rows.prior_balance_cents,
            'dueUnits', month_rows.due_units,
            'paidUnits', month_rows.paid_units,
            'partialUnits', month_rows.partial_units,
            'unpaidUnits', month_rows.unpaid_units,
            'purposeCents', COALESCE((SELECT jsonb_object_agg(purpose.code, purpose.cents) FROM (SELECT COALESCE(NULLIF(btrim(filtered_income.purpose_code), ''), 'subscription') AS code, round(SUM(filtered_income.amount) * 100)::bigint AS cents FROM filtered_income WHERE filtered_income.month_key = month_rows.month_key GROUP BY COALESCE(NULLIF(btrim(filtered_income.purpose_code), ''), 'subscription')) purpose), '{}'::jsonb),$p$;
BEGIN
    SELECT pg_get_functiondef(v_report) INTO v_definition;
    IF v_definition IS NULL THEN
        RAISE EXCEPTION 'private.get_period_report not found; refusing an unsafe rewrite';
    END IF;
    v_olds := ARRAY[v_units_old, v_json_old];
    v_news := ARRAY[v_units_new, v_json_new];
    FOR v_index IN 1..array_length(v_olds, 1) LOOP
        IF position(v_news[v_index] IN v_definition) > 0 THEN
            CONTINUE;
        END IF;
        v_matches := (length(v_definition) - length(replace(v_definition, v_olds[v_index], ''))) / length(v_olds[v_index]);
        IF v_matches <> 1 THEN
            RAISE EXCEPTION 'unexpected definition for private.get_period_report; refusing an unsafe rewrite';
        END IF;
        v_definition := replace(v_definition, v_olds[v_index], v_news[v_index]);
    END LOOP;
    EXECUTE v_definition;
END;
$migration$;
