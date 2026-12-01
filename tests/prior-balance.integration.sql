\set ON_ERROR_STOP on

-- Prior balance (kind 'prior_balance'): counted as paid without cash. Runs after the
-- migration chain in table-grants.integration.sql.
DO $prior_balance$
DECLARE
    v_building uuid := '20000000-0000-4000-8000-000000000014';
    v_resident uuid := '30000000-0000-4000-8000-000000000014';
    v_manager uuid := '10000000-0000-4000-8000-000000000001';
    v_prior uuid := '70000000-0000-4000-8000-000000000014';
    v_payment uuid := '80000000-0000-4000-8000-000000000014';
    v_version bigint;
    v_payload jsonb;
    v_result jsonb;
    v_report jsonb;
BEGIN
    INSERT INTO public.buildings (id, name) VALUES (v_building, 'Prior balance integration')
    ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.building_members (building_id, user_id, role)
    VALUES (v_building, v_manager, 'manager')
    ON CONFLICT (building_id, user_id) DO NOTHING;
    -- Fixed creation date: the period report starts a resident's billing at their creation month,
    -- so the default now() made this test fail from December 2026 onward.
    INSERT INTO public.residents (id, building_id, name, apartment_number, monthly_amount, created_at)
    VALUES (v_resident, v_building, 'Prior Balance Resident', 'P1', 200, '2026-11-01T00:00:00Z')
    ON CONFLICT (id) DO NOTHING;

    PERFORM set_config('request.jwt.claim.sub', v_manager::text, true);
    SELECT state_version INTO v_version FROM public.buildings WHERE id = v_building;

    v_payload := jsonb_build_object(
        'building', jsonb_build_object('name', 'Prior balance integration'),
        'residents', jsonb_build_array(jsonb_build_object(
            'id', v_resident, 'name', 'Prior Balance Resident',
            'apartment_number', 'P1', 'monthly_amount', 200,
            'created_at', '2026-11-01T00:00:00Z'
        )),
        'income', jsonb_build_array(jsonb_build_object(
            'id', v_payment, 'resident_id', v_resident, 'amount', 60,
            'month', 'نوفمبر 2026', 'notes', 'نقدي',
            'payment_method', 'cash', 'purpose_code', 'subscription',
            'paid_at', '2026-11-06T10:00:00Z'
        )),
        'expenses', '[]'::jsonb,
        'notices', '[]'::jsonb,
        'audit_logs', '[]'::jsonb,
        'resident_adjustments', jsonb_build_array(jsonb_build_object(
            'id', v_prior, 'resident_id', v_resident,
            'effective_month', '2026-11-01', 'kind', 'prior_balance',
            'amount', 140, 'reason', 'رصيد قبل التطبيق'
        ))
    );

    -- 140 prior balance + 60 cash = the 200 due: accepted.
    v_result := private.persist_building_snapshot(
        v_building, v_version, '91000000-0000-4000-8000-000000000114', v_payload
    );
    IF v_result->>'ok' IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'prior balance snapshot failed: %', v_result;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.resident_adjustments
        WHERE id = v_prior AND kind = 'prior_balance' AND amount = 140
    ) OR (SELECT SUM(amount) FROM public.income WHERE building_id = v_building) <> 60 THEN
        RAISE EXCEPTION 'prior balance row missing or it entered the income ledger';
    END IF;

    -- The period report counts it as paid without cash.
    v_report := private.get_period_report(v_building, '2026-11-01', '2026-12-01', NULL, NULL, NULL);
    IF (v_report #>> '{months,0,expectedCents}')::bigint <> 20000
       OR (v_report #>> '{months,0,collectedCents}')::bigint <> 6000
       OR (v_report #>> '{months,0,outstandingCents}')::bigint <> 0
       OR (v_report #>> '{months,0,priorBalanceCents}')::bigint <> 14000
       OR (v_report #>> '{months,0,totalIncomeCents}')::bigint <> 6000 THEN
        RAISE EXCEPTION 'period report prior balance accounting is incorrect: %', v_report->'months';
    END IF;

    -- One pound more cash than the due allows is refused and rolled back.
    SELECT state_version INTO v_version FROM public.buildings WHERE id = v_building;
    v_payload := jsonb_set(v_payload, '{income,0,amount}', '61'::jsonb);
    BEGIN
        PERFORM private.persist_building_snapshot(
            v_building, v_version, '91000000-0000-4000-8000-000000000115', v_payload
        );
        RAISE EXCEPTION 'prior balance plus cash above the due was accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN
        IF SQLERRM NOT LIKE '%prior_balance_exceeds_due%' THEN
            RAISE EXCEPTION 'unexpected prior balance rejection: %', SQLERRM;
        END IF;
    END;
    IF (SELECT state_version FROM public.buildings WHERE id = v_building) <> v_version
       OR (SELECT SUM(amount) FROM public.income WHERE building_id = v_building) <> 60 THEN
        RAISE EXCEPTION 'prior balance rejection did not roll back the snapshot';
    END IF;

    -- A balance above the due on its own is refused.
    v_payload := jsonb_set(v_payload, '{income,0,amount}', '60'::jsonb);
    v_payload := jsonb_set(v_payload, '{resident_adjustments,0,amount}', '201'::jsonb);
    v_payload := jsonb_set(v_payload, '{income}', '[]'::jsonb);
    BEGIN
        PERFORM private.persist_building_snapshot(
            v_building, v_version, '91000000-0000-4000-8000-000000000116', v_payload
        );
        RAISE EXCEPTION 'prior balance above the due was accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN
        IF SQLERRM NOT LIKE '%prior_balance_exceeds_due%' THEN
            RAISE EXCEPTION 'unexpected prior balance rejection: %', SQLERRM;
        END IF;
    END;

    -- Unknown kinds are still refused.
    v_payload := jsonb_set(v_payload, '{resident_adjustments,0,kind}', '"bogus"'::jsonb);
    BEGIN
        PERFORM private.persist_building_snapshot(
            v_building, v_version, '91000000-0000-4000-8000-000000000117', v_payload
        );
        RAISE EXCEPTION 'unknown adjustment kind was accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN
        IF SQLERRM NOT LIKE '%invalid_adjustment_kind%' THEN
            RAISE EXCEPTION 'unexpected adjustment kind rejection: %', SQLERRM;
        END IF;
    END;

    -- One prior balance per resident and month.
    BEGIN
        INSERT INTO public.resident_adjustments (
            building_id, resident_id, effective_month, kind, amount, reason, created_by
        ) VALUES (v_building, v_resident, '2026-11-01', 'prior_balance', 1, 'مكرر', v_manager);
        RAISE EXCEPTION 'a second prior balance for the same month was accepted';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
END;
$prior_balance$;

SELECT 'prior balance kind, cap and period report tests passed' AS result;
