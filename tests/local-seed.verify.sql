DO $$
DECLARE
    v_building_id uuid := '20000000-0000-4000-8000-000000000001';
    v_manager_id uuid := '10000000-0000-4000-8000-000000000001';
    v_summary jsonb;
    v_monthly jsonb;
BEGIN
    IF (SELECT count(*) FROM auth.users) <> 3
       OR (SELECT count(*) FROM auth.identities) <> 3
       OR (SELECT count(*) FROM public.profiles) <> 3
       OR (SELECT count(*) FROM public.building_members) <> 3
       OR (SELECT count(*) FROM public.residents) <> 4
       OR (SELECT count(*) FROM public.income) <> 4
       OR (SELECT count(*) FROM public.expenses) <> 3
       OR (SELECT count(*) FROM public.cash_transfers) <> 2
       OR (SELECT count(*) FROM public.resident_subscription_rates) <> 5
       OR (SELECT count(*) FROM public.resident_subscription_rate_changes) <> 5 THEN
        RAISE EXCEPTION 'local_seed_fixture_count_mismatch';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM auth.identities
        WHERE user_id = v_manager_id AND identity_data->>'email' = 'manager@manzil.invalid'
    ) OR NOT EXISTS (
        SELECT 1 FROM auth.users
        WHERE id = v_manager_id
          AND encrypted_password = extensions.crypt('Manzil-Local-Only-2026!', encrypted_password)
    ) THEN RAISE EXCEPTION 'local_manager_auth_fixture_invalid'; END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.building_members
        WHERE building_id = v_building_id AND user_id = v_manager_id AND role = 'manager'
    ) THEN RAISE EXCEPTION 'local_manager_membership_missing'; END IF;

    PERFORM set_config('request.jwt.claim.sub', v_manager_id::text, false);
    v_summary := public.get_cashbox_summary(v_building_id);
    v_monthly := public.get_monthly_cashbox_close(v_building_id, DATE '2026-11-01');

    IF (v_summary #>> '{balances,main}')::numeric <> 1120
       OR (v_summary #>> '{balances,development}')::numeric <> 150
       OR (v_summary #>> '{balances,emergency}')::numeric <> 175 THEN
        RAISE EXCEPTION 'local_cashbox_summary_unexpected: %', v_summary;
    END IF;
    IF (v_monthly #>> '{totals,closing_balance}')::numeric <> 1445
       OR (v_monthly #>> '{accounts,main,closing_balance}')::numeric <> 1120
       OR (v_monthly #>> '{accounts,development,closing_balance}')::numeric <> 150
       OR (v_monthly #>> '{accounts,emergency,closing_balance}')::numeric <> 175
       OR COALESCE((v_monthly->>'reconciled')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION 'local_monthly_close_unexpected: %', v_monthly;
    END IF;
END;
$$;

BEGIN;
-- A second, unjoined building proves that membership scope is enforced across buildings.
-- primary_manager_id is NOT NULL and checked by a deferred FK, so the building,
-- its own manager account and that manager's membership are created together.
INSERT INTO auth.users (id, aud, role)
VALUES ('10000000-0000-4000-8000-000000000009', 'authenticated', 'authenticated');
INSERT INTO public.profiles (id, full_name, status)
VALUES ('10000000-0000-4000-8000-000000000009', 'مدير مبنى العزل', 'active')
ON CONFLICT (id) DO UPDATE SET status = 'active';
INSERT INTO public.buildings (id, name, primary_manager_id)
VALUES ('20000000-0000-4000-8000-000000000002', 'مبنى عزل تجريبي', '10000000-0000-4000-8000-000000000009');
INSERT INTO public.building_members (building_id, user_id, role)
VALUES ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000009', 'manager');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
DO $$
DECLARE
    v_rows integer;
BEGIN
    IF (SELECT count(*) FROM public.buildings) <> 1 THEN RAISE EXCEPTION 'manager_rls_building_scope_failed'; END IF;
    IF (SELECT count(*) FROM public.residents) <> 4 THEN RAISE EXCEPTION 'manager_rls_resident_scope_failed'; END IF;
    IF (SELECT count(*) FROM public.building_members) <> 3 THEN RAISE EXCEPTION 'manager_rls_membership_scope_failed'; END IF;
    IF (SELECT count(*) FROM public.expenses) <> 3 THEN RAISE EXCEPTION 'manager_rls_expense_scope_failed'; END IF;
    IF (SELECT count(*) FROM public.audit_logs) <> 3 THEN RAISE EXCEPTION 'manager_rls_audit_scope_failed'; END IF;
    UPDATE public.buildings SET name = name WHERE id = '20000000-0000-4000-8000-000000000002';
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 0 THEN RAISE EXCEPTION 'manager_rls_cross_building_update_allowed'; END IF;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
DO $$
DECLARE
    v_rows integer;
BEGIN
    IF (SELECT count(*) FROM public.buildings) <> 1 THEN RAISE EXCEPTION 'owner_rls_building_scope_failed'; END IF;
    IF (SELECT count(*) FROM public.residents) <> 1 THEN RAISE EXCEPTION 'owner_rls_resident_scope_failed'; END IF;
    IF (SELECT count(*) FROM public.income) <> 1 THEN RAISE EXCEPTION 'owner_rls_income_scope_failed'; END IF;
    IF (SELECT count(*) FROM public.building_members) <> 1 THEN RAISE EXCEPTION 'owner_rls_membership_scope_failed'; END IF;
    IF (SELECT count(*) FROM public.expenses) <> 0 THEN RAISE EXCEPTION 'owner_rls_expense_leak'; END IF;
    IF (SELECT count(*) FROM public.audit_logs) <> 0 THEN RAISE EXCEPTION 'owner_rls_audit_leak'; END IF;
    IF (SELECT count(*) FROM public.notifications) <> 1 THEN RAISE EXCEPTION 'owner_rls_notification_scope_failed'; END IF;
    IF (SELECT count(*) FROM public.resident_internal_notes) <> 0 THEN RAISE EXCEPTION 'owner_rls_internal_notes_leak'; END IF;
    IF (SELECT count(*) FROM public.resident_subscription_rate_changes) <> 0 THEN RAISE EXCEPTION 'owner_rls_rate_history_leak'; END IF;
    IF has_table_privilege('authenticated', 'public.residents', 'INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'owner_rls_direct_resident_write_granted'; END IF;
    UPDATE public.buildings SET name = name WHERE id = '20000000-0000-4000-8000-000000000001';
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 0 THEN RAISE EXCEPTION 'owner_rls_building_write_allowed'; END IF;
END;
$$;
ROLLBACK;

DO $$
DECLARE
    v_phone_hash text := repeat('a', 64);
    v_result jsonb;
    v_failed_attempts integer;
    v_locked_until timestamptz;
    v_index integer;
BEGIN
    PERFORM public.owner_login_rate_limit(v_phone_hash, 'success');

    FOR v_index IN 1..5 LOOP
        v_result := public.owner_login_rate_limit(v_phone_hash, 'attempt');
        IF COALESCE((v_result->>'allowed')::boolean, false) IS NOT TRUE THEN
            RAISE EXCEPTION 'owner_login_rate_limit_blocked_before_fifth_attempt: %', v_result;
        END IF;
    END LOOP;

    v_result := public.owner_login_rate_limit(v_phone_hash, 'attempt');
    IF COALESCE((v_result->>'allowed')::boolean, true) IS NOT FALSE THEN
        RAISE EXCEPTION 'owner_login_rate_limit_did_not_block_sixth_attempt: %', v_result;
    END IF;

    SELECT failed_attempts, locked_until
    INTO v_failed_attempts, v_locked_until
    FROM private.owner_login_attempts
    WHERE phone_hash = v_phone_hash;
    IF v_failed_attempts <> 5 OR v_locked_until IS NULL THEN
        RAISE EXCEPTION 'owner_login_rate_limit_denied_attempt_was_counted: %, %', v_failed_attempts, v_locked_until;
    END IF;

    PERFORM public.owner_login_rate_limit(v_phone_hash, 'release');
    SELECT failed_attempts, locked_until
    INTO v_failed_attempts, v_locked_until
    FROM private.owner_login_attempts
    WHERE phone_hash = v_phone_hash;
    IF v_failed_attempts <> 4 OR v_locked_until IS NOT NULL THEN
        RAISE EXCEPTION 'owner_login_rate_limit_release_failed: %, %', v_failed_attempts, v_locked_until;
    END IF;

    PERFORM public.owner_login_rate_limit(v_phone_hash, 'success');
END;
$$;

-- Item 71: the month columns accept only the canonical Arabic label ('نوفمبر 2026').
DO $month_format$
DECLARE
    v_building uuid;
    v_resident uuid;
    v_actor uuid;
BEGIN
    SELECT id INTO v_building FROM public.buildings ORDER BY created_at LIMIT 1;
    SELECT id INTO v_resident FROM public.residents WHERE building_id = v_building ORDER BY created_at LIMIT 1;
    SELECT id INTO v_actor FROM public.profiles ORDER BY created_at LIMIT 1;

    BEGIN
        INSERT INTO public.income (building_id, resident_id, amount, month, created_by)
        VALUES (v_building, v_resident, 1, '2026-11', v_actor);
        RAISE EXCEPTION 'month_format_constraint_missing_income: an ISO-key month was accepted';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;

    BEGIN
        INSERT INTO public.expenses (building_id, title, amount, category, month, created_by)
        VALUES (v_building, 'month constraint probe', 1, 'أخرى', 'نوفمبر 26', v_actor);
        RAISE EXCEPTION 'month_format_constraint_missing_expenses: a malformed month was accepted';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
END;
$month_format$;
