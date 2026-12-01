\set ON_ERROR_STOP on

-- Owner PIN credential RPCs (audit M5): create / reset / change / repair lease, constraints,
-- privileges. Runs after the migration chain in table-grants.integration.sql.
\ir ../supabase/migrations/20261201040000_owner_pin_credentials.sql

DO $owner_pin$
DECLARE
    u uuid := '10000000-0000-4000-8000-0000000000a1';
    u2 uuid := '10000000-0000-4000-8000-0000000000a2';
    h text := repeat('a', 64);
    h2 text := repeat('b', 64);
    s text := repeat('c', 32);
    v bigint;
    v_gate boolean;
BEGIN
    INSERT INTO auth.users (id) VALUES (u), (u2) ON CONFLICT DO NOTHING;
    INSERT INTO public.profiles (id, must_change_pin) VALUES (u, false), (u2, false) ON CONFLICT (id) DO UPDATE SET must_change_pin = false;

    -- create: first wins, second gets NULL
    v := public.owner_pin_credential_create(u, h, s, 150000);
    IF v IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'create should return version 1, got %', v; END IF;
    IF public.owner_pin_credential_create(u, h2, s, 150000) IS NOT NULL THEN RAISE EXCEPTION 'second create must return NULL'; END IF;
    IF (public.owner_pin_credential_get(u) ->> 'pin_hash') <> h THEN RAISE EXCEPTION 'losing create must not overwrite'; END IF;

    -- reset: version + 1 and gate closed, atomically
    v := public.owner_pin_credential_reset(u, h2, s, 150000);
    IF v IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'reset should return version 2, got %', v; END IF;
    SELECT must_change_pin INTO v_gate FROM public.profiles WHERE id = u;
    IF v_gate IS NOT TRUE THEN RAISE EXCEPTION 'reset must close the gate'; END IF;

    -- change with a stale version loses and leaves hash and gate alone
    IF public.owner_pin_credential_change(u, h, s, 150000, 1) IS NOT NULL THEN RAISE EXCEPTION 'stale change must return NULL'; END IF;
    SELECT must_change_pin INTO v_gate FROM public.profiles WHERE id = u;
    IF v_gate IS NOT TRUE THEN RAISE EXCEPTION 'losing change must keep the gate closed'; END IF;
    IF (public.owner_pin_credential_get(u) ->> 'pin_hash') <> h2 THEN RAISE EXCEPTION 'losing change must not write'; END IF;

    -- change with the current version wins, opens the gate, bumps the version
    v := public.owner_pin_credential_change(u, h, s, 150000, 2);
    IF v IS DISTINCT FROM 3 THEN RAISE EXCEPTION 'change should return version 3, got %', v; END IF;
    SELECT must_change_pin INTO v_gate FROM public.profiles WHERE id = u;
    IF v_gate IS NOT FALSE THEN RAISE EXCEPTION 'change must open the gate'; END IF;

    -- legacy change (expected NULL) inserts only when absent
    IF public.owner_pin_credential_change(u, h, s, 150000, NULL) IS NOT NULL THEN RAISE EXCEPTION 'legacy change over an existing row must return NULL'; END IF;
    UPDATE public.profiles SET must_change_pin = true WHERE id = u2;
    v := public.owner_pin_credential_change(u2, h, s, 150000, NULL);
    IF v IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'legacy change should create version 1, got %', v; END IF;
    SELECT must_change_pin INTO v_gate FROM public.profiles WHERE id = u2;
    IF v_gate IS NOT FALSE THEN RAISE EXCEPTION 'legacy change must open the gate'; END IF;

    -- repair lease: one holder per version, never for a stale version
    IF public.owner_pin_repair_acquire(u, 2) THEN RAISE EXCEPTION 'lease for a stale version must be refused'; END IF;
    IF NOT public.owner_pin_repair_acquire(u, 3) THEN RAISE EXCEPTION 'first lease must be granted'; END IF;
    IF public.owner_pin_repair_acquire(u, 3) THEN RAISE EXCEPTION 'second lease must be refused while held'; END IF;
    PERFORM public.owner_pin_repair_release(u, 3);
    IF NOT public.owner_pin_repair_acquire(u, 3) THEN RAISE EXCEPTION 'a released lease must be reusable'; END IF;
    UPDATE private.owner_pin_credentials SET repair_lease_until = now() - interval '1 second' WHERE user_id = u;
    IF NOT public.owner_pin_repair_acquire(u, 3) THEN RAISE EXCEPTION 'expired lease must be reusable'; END IF;

    -- a missing profile row aborts reset and change (no orphan hash)
    BEGIN
        INSERT INTO auth.users (id) VALUES ('10000000-0000-4000-8000-0000000000a3');
        PERFORM public.owner_pin_credential_reset('10000000-0000-4000-8000-0000000000a3', h, s, 150000);
        RAISE EXCEPTION 'reset without a profile must raise';
    EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL;
    END;
    IF public.owner_pin_credential_get('10000000-0000-4000-8000-0000000000a3') IS NOT NULL THEN
        RAISE EXCEPTION 'failed reset must leave no row';
    END IF;

    -- constraints reject out-of-bounds values
    BEGIN
        PERFORM public.owner_pin_credential_create('10000000-0000-4000-8000-0000000000a3', h, s, 99999);
        RAISE EXCEPTION 'iterations below the floor must be rejected';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        PERFORM public.owner_pin_credential_create('10000000-0000-4000-8000-0000000000a3', 'zz', s, 150000);
        RAISE EXCEPTION 'a malformed hash must be rejected';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        PERFORM public.owner_pin_credential_create('10000000-0000-4000-8000-0000000000a3', h, 'abc', 150000);
        RAISE EXCEPTION 'a malformed salt must be rejected';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END
$owner_pin$;

-- Privileges: only service_role may call the RPCs; the table is closed to everyone.
DO $owner_pin_privs$
DECLARE
    r text;
BEGIN
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF has_function_privilege(r, 'public.owner_pin_credential_get(uuid)', 'EXECUTE')
           OR has_function_privilege(r, 'public.owner_pin_credential_create(uuid,text,text,integer)', 'EXECUTE')
           OR has_function_privilege(r, 'public.owner_pin_credential_reset(uuid,text,text,integer)', 'EXECUTE')
           OR has_function_privilege(r, 'public.owner_pin_credential_change(uuid,text,text,integer,bigint)', 'EXECUTE')
           OR has_function_privilege(r, 'public.owner_pin_repair_acquire(uuid,bigint)', 'EXECUTE')
           OR has_function_privilege(r, 'public.owner_pin_repair_release(uuid,bigint)', 'EXECUTE') THEN
            RAISE EXCEPTION '% must not execute owner PIN credential functions', r;
        END IF;
        IF has_table_privilege(r, 'private.owner_pin_credentials', 'SELECT') THEN
            RAISE EXCEPTION '% must not read the credential table', r;
        END IF;
    END LOOP;
    IF NOT has_function_privilege('service_role', 'public.owner_pin_credential_reset(uuid,text,text,integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'service_role must execute the credential functions';
    END IF;
    IF has_table_privilege('service_role', 'private.owner_pin_credentials', 'SELECT') THEN
        RAISE EXCEPTION 'service_role reaches the table only through the functions';
    END IF;
END
$owner_pin_privs$;

SELECT 'owner PIN credential RPC tests passed' AS result;
