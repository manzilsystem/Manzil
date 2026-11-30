-- Prior balance: a resident's balance from before the app, recorded as paid without cash.
--
-- Additive only. It adds a fourth adjustment kind, 'prior_balance', one row per
-- resident and month, which counts as paid toward the month's due but never enters
-- the cashbox. Nothing reads or writes the kind yet, so no existing result changes.
--   1. resident_adjustments_kind_check also allows 'prior_balance';
--   2. one prior_balance row per building, resident and month;
--   3. private.persist_building_snapshot accepts the kind and refuses a month where
--      prior balance + subscription income + linked settlement income exceeds the due
--      (prior_balance_exceeds_due);
--   4. private.get_period_report counts it as non-cash paid in outstandingCents and
--      reports it as priorBalanceCents, never in collectedCents.
-- Function bodies are rewritten with pg_get_functiondef plus exact, fail-closed
-- replacements: each one must match exactly once (or be applied already), otherwise
-- the migration stops with 'refusing an unsafe rewrite'.
-- Rollback: see the pull request. Remove prior_balance rows first, then restore the
-- three-kind check and drop the index; the function edits are inert without such rows.

ALTER TABLE public.resident_adjustments
    DROP CONSTRAINT IF EXISTS resident_adjustments_kind_check;
ALTER TABLE public.resident_adjustments
    ADD CONSTRAINT resident_adjustments_kind_check
    CHECK (kind IN ('waiver', 'discount', 'settlement', 'prior_balance'));

CREATE UNIQUE INDEX IF NOT EXISTS resident_adjustments_one_prior_balance_per_month_idx
    ON public.resident_adjustments (building_id, resident_id, effective_month)
    WHERE kind = 'prior_balance';

DO $migration$
DECLARE
    v_snapshot regprocedure := 'private.persist_building_snapshot(uuid,bigint,uuid,jsonb)'::regprocedure;
    v_report regprocedure := 'private.get_period_report(uuid,date,date,text,text,uuid)'::regprocedure;
    v_definition text;
    v_olds text[];
    v_news text[];
    v_index integer;
    v_matches integer;

    v_kind_old text := $p$WHERE COALESCE(adjustment.kind, '') NOT IN ('waiver', 'discount', 'settlement')$p$;
    v_kind_new text := $p$WHERE COALESCE(adjustment.kind, '') NOT IN ('waiver', 'discount', 'settlement', 'prior_balance')$p$;

    v_cap_old text := $p$        RAISE EXCEPTION 'settlement_payment_exceeds_agreement' USING ERRCODE = '22023';
    END IF;$p$;
    v_cap_new text := $p$        RAISE EXCEPTION 'settlement_payment_exceeds_agreement' USING ERRCODE = '22023';
    END IF;

    -- A prior balance counts as paid: prior balance + subscription income + linked
    -- settlement income for the month may not exceed what the month costs.
    IF EXISTS (
        SELECT 1
        FROM public.resident_adjustments prior_balance
        JOIN public.residents resident
          ON resident.id = prior_balance.resident_id
         AND resident.building_id = prior_balance.building_id
        LEFT JOIN public.resident_adjustments settlement
          ON settlement.building_id = prior_balance.building_id
         AND settlement.resident_id = prior_balance.resident_id
         AND settlement.effective_month = prior_balance.effective_month
         AND settlement.kind = 'settlement'
        WHERE prior_balance.building_id = p_building_id
          AND prior_balance.kind = 'prior_balance'
          AND prior_balance.amount
              + COALESCE((
                  SELECT SUM(sub_payment.amount)
                  FROM public.income sub_payment
                  WHERE sub_payment.building_id = p_building_id
                    AND sub_payment.resident_id = prior_balance.resident_id
                    AND sub_payment.purpose_code = 'subscription'
                    AND CASE split_part(btrim(sub_payment.month), ' ', 1)
                        WHEN 'يناير' THEN 1 WHEN 'فبراير' THEN 2 WHEN 'مارس' THEN 3
                        WHEN 'أبريل' THEN 4 WHEN 'مايو' THEN 5 WHEN 'يونيو' THEN 6
                        WHEN 'يوليو' THEN 7 WHEN 'أغسطس' THEN 8 WHEN 'سبتمبر' THEN 9
                        WHEN 'أكتوبر' THEN 10 WHEN 'نوفمبر' THEN 11 WHEN 'ديسمبر' THEN 12
                        ELSE NULL END = EXTRACT(MONTH FROM prior_balance.effective_month)
                    AND split_part(btrim(sub_payment.month), ' ', 2) = EXTRACT(YEAR FROM prior_balance.effective_month)::text
              ), 0)
              + COALESCE((
                  SELECT SUM(linked_payment.amount)
                  FROM public.income linked_payment
                  WHERE linked_payment.building_id = p_building_id
                    AND linked_payment.settlement_adjustment_id = settlement.id
              ), 0)
              > COALESCE(
                  settlement.amount,
                  (SELECT rate.monthly_amount
                   FROM public.resident_subscription_rates rate
                   WHERE rate.building_id = p_building_id
                     AND rate.resident_id = prior_balance.resident_id
                     AND rate.effective_month <= prior_balance.effective_month
                   ORDER BY rate.effective_month DESC LIMIT 1),
                  CASE WHEN EXISTS (
                      SELECT 1 FROM public.resident_subscription_rates any_rate
                      WHERE any_rate.building_id = p_building_id
                        AND any_rate.resident_id = prior_balance.resident_id
                  ) THEN 0 ELSE resident.monthly_amount END
              )
    ) THEN
        RAISE EXCEPTION 'prior_balance_exceeds_due' USING ERRCODE = '22023';
    END IF;$p$;

    v_r1_old text := $p$            round(COALESCE(adjustments.amount, 0) * 100)::bigint AS adjustment_cents
        FROM month_list$p$;
    v_r1_new text := $p$            round(COALESCE(adjustments.amount, 0) * 100)::bigint AS adjustment_cents,
            round(COALESCE(prior_balance.amount, 0) * 100)::bigint AS prior_balance_cents
        FROM month_list$p$;
    v_r2_old text := $p$        ) adjustments ON true
        WHERE building.id = p_building_id$p$;
    v_r2_new text := $p$        ) adjustments ON true
        LEFT JOIN LATERAL (
            SELECT SUM(adjustment.amount) AS amount
            FROM public.resident_adjustments adjustment
            WHERE adjustment.building_id = p_building_id
              AND adjustment.resident_id = resident.id
              AND adjustment.effective_month = month_list.month_key
              AND adjustment.kind = 'prior_balance'
        ) prior_balance ON true
        WHERE building.id = p_building_id$p$;
    v_r3_old text := $p$            ), 0)) AS outstanding_cents
        FROM scoped_resident_months$p$;
    v_r3_new text := $p$            ), 0) - scoped_resident_months.prior_balance_cents) AS outstanding_cents,
            scoped_resident_months.prior_balance_cents AS prior_balance_cents
        FROM scoped_resident_months$p$;
    v_r4_old text := $p$ELSE 0 END AS outstanding_cents
        FROM month_list$p$;
    v_r4_new text := $p$ELSE 0 END AS outstanding_cents,
            CASE WHEN v_purpose IS NULL OR v_purpose = 'subscription' THEN COALESCE((SELECT SUM(dues.prior_balance_cents) FROM dues WHERE dues.month_key = month_list.month_key), 0) ELSE 0 END AS prior_balance_cents
        FROM month_list$p$;
    v_r5_old text := $p$            'outstandingCents', month_rows.outstanding_cents,$p$;
    v_r5_new text := $p$            'outstandingCents', month_rows.outstanding_cents,
            'priorBalanceCents', month_rows.prior_balance_cents,$p$;
BEGIN
    SELECT pg_get_functiondef(v_snapshot) INTO v_definition;
    IF v_definition IS NULL THEN
        RAISE EXCEPTION 'private.persist_building_snapshot not found; refusing an unsafe rewrite';
    END IF;
    v_olds := ARRAY[v_kind_old, v_cap_old];
    v_news := ARRAY[v_kind_new, v_cap_new];
    FOR v_index IN 1..array_length(v_olds, 1) LOOP
        IF position(v_news[v_index] IN v_definition) > 0 THEN
            CONTINUE;
        END IF;
        v_matches := (length(v_definition) - length(replace(v_definition, v_olds[v_index], ''))) / length(v_olds[v_index]);
        IF v_matches <> 1 THEN
            RAISE EXCEPTION 'unexpected definition for private.persist_building_snapshot; refusing an unsafe rewrite';
        END IF;
        v_definition := replace(v_definition, v_olds[v_index], v_news[v_index]);
    END LOOP;
    EXECUTE v_definition;

    SELECT pg_get_functiondef(v_report) INTO v_definition;
    IF v_definition IS NULL THEN
        RAISE EXCEPTION 'private.get_period_report not found; refusing an unsafe rewrite';
    END IF;
    v_olds := ARRAY[v_r1_old, v_r2_old, v_r3_old, v_r4_old, v_r5_old];
    v_news := ARRAY[v_r1_new, v_r2_new, v_r3_new, v_r4_new, v_r5_new];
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
