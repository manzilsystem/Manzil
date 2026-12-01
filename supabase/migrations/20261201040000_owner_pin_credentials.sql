-- Owner PIN credentials kept server-side (audit M5, staging-only until approved).
-- The PIN is verified against this hash inside the owner-login and
-- complete-owner-pin-change edge functions, which apply the per-phone limiter.
-- The Auth password of a migrated owner becomes HMAC(pepper, user_id:version), a
-- secret nobody types, so the public Auth endpoint cannot be used to guess the PIN
-- around the limiter. A row's existence means the hash is authoritative for that
-- owner; owners without a row keep Auth password = PIN until their next login.
--
-- Threat model, stated plainly: hashing does not add entropy to a 6-digit PIN. It
-- moves guessing behind the per-phone limiter. Rolling this back is not reversible
-- for migrated owners (their Auth password is no longer the PIN): they need a
-- manager-issued temporary PIN. Losing this table means the manager re-issues PINs.
-- Unmigrated owners stay directly guessable until their next login.
-- Deploy order: this migration, then the OWNER_AUTH_PEPPER secret, then the functions.
CREATE TABLE IF NOT EXISTS private.owner_pin_credentials (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    pin_hash text NOT NULL CHECK (pin_hash ~ '^[0-9a-f]{64}$'),
    salt text NOT NULL CHECK (salt ~ '^[0-9a-f]{32}$'),
    iterations integer NOT NULL CHECK (iterations BETWEEN 100000 AND 600000),
    version bigint NOT NULL DEFAULT 1 CHECK (version >= 1),
    updated_at timestamptz NOT NULL DEFAULT now(),
    repair_lease_until timestamptz
);
ALTER TABLE private.owner_pin_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.owner_pin_credentials FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.owner_pin_credential_get(p_user_id uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $function$
    SELECT jsonb_build_object('pin_hash', pin_hash, 'salt', salt, 'iterations', iterations, 'version', version)
    FROM private.owner_pin_credentials
    WHERE user_id = p_user_id;
$function$;

-- Insert if absent. Returns the new version, or NULL when a row already exists.
CREATE OR REPLACE FUNCTION public.owner_pin_credential_create(
    p_user_id uuid, p_pin_hash text, p_salt text, p_iterations integer
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $function$
DECLARE
    v_version bigint;
BEGIN
    INSERT INTO private.owner_pin_credentials (user_id, pin_hash, salt, iterations)
    VALUES (p_user_id, p_pin_hash, p_salt, p_iterations)
    ON CONFLICT (user_id) DO NOTHING
    RETURNING version INTO v_version;
    RETURN v_version;
END;
$function$;

-- Manager reset: upsert with version + 1 and close the first-login gate, atomically.
CREATE OR REPLACE FUNCTION public.owner_pin_credential_reset(
    p_user_id uuid, p_pin_hash text, p_salt text, p_iterations integer
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $function$
DECLARE
    v_version bigint;
BEGIN
    INSERT INTO private.owner_pin_credentials AS c (user_id, pin_hash, salt, iterations)
    VALUES (p_user_id, p_pin_hash, p_salt, p_iterations)
    ON CONFLICT (user_id) DO UPDATE
    SET pin_hash = excluded.pin_hash, salt = excluded.salt, iterations = excluded.iterations,
        version = c.version + 1, updated_at = now()
    RETURNING version INTO v_version;
    UPDATE public.profiles SET must_change_pin = true WHERE id = p_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'owner_profile_missing' USING ERRCODE = 'P0002';
    END IF;
    RETURN v_version;
END;
$function$;

-- First-login change: compare-and-set on the version (NULL = insert if absent) and
-- open the gate (must_change_pin = false) in the same transaction. NULL when it lost.
CREATE OR REPLACE FUNCTION public.owner_pin_credential_change(
    p_user_id uuid, p_pin_hash text, p_salt text, p_iterations integer, p_expected_version bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $function$
DECLARE
    v_version bigint;
BEGIN
    IF p_expected_version IS NULL THEN
        INSERT INTO private.owner_pin_credentials (user_id, pin_hash, salt, iterations)
        VALUES (p_user_id, p_pin_hash, p_salt, p_iterations)
        ON CONFLICT (user_id) DO NOTHING
        RETURNING version INTO v_version;
    ELSE
        UPDATE private.owner_pin_credentials
        SET pin_hash = p_pin_hash, salt = p_salt, iterations = p_iterations,
            version = version + 1, updated_at = now()
        WHERE user_id = p_user_id AND version = p_expected_version
        RETURNING version INTO v_version;
    END IF;
    IF v_version IS NULL THEN
        RETURN NULL;
    END IF;
    UPDATE public.profiles SET must_change_pin = false WHERE id = p_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'owner_profile_missing' USING ERRCODE = 'P0002';
    END IF;
    RETURN v_version;
END;
$function$;

-- Repair lease: an Auth password PUT revokes that user's refresh tokens, so two logins
-- healing the same owner at once would revoke each other's fresh session. Only the
-- caller that wins this short lease (for the given version) may PUT; others wait and
-- sign in. A crashed holder's lease simply expires.
CREATE OR REPLACE FUNCTION public.owner_pin_repair_acquire(p_user_id uuid, p_version bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $function$
DECLARE
    v_rows integer;
BEGIN
    UPDATE private.owner_pin_credentials
    SET repair_lease_until = now() + interval '10 seconds'
    WHERE user_id = p_user_id AND version = p_version
      AND (repair_lease_until IS NULL OR repair_lease_until < now());
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN v_rows = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.owner_pin_repair_release(p_user_id uuid, p_version bigint)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $function$
    UPDATE private.owner_pin_credentials SET repair_lease_until = NULL
    WHERE user_id = p_user_id AND version = p_version;
$function$;

REVOKE ALL ON FUNCTION public.owner_pin_credential_get(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_pin_credential_create(uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_pin_credential_reset(uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_pin_credential_change(uuid, text, text, integer, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_pin_repair_acquire(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_pin_repair_acquire(uuid, bigint) TO service_role;
REVOKE ALL ON FUNCTION public.owner_pin_repair_release(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_pin_repair_release(uuid, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_pin_credential_get(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_pin_credential_create(uuid, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_pin_credential_reset(uuid, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_pin_credential_change(uuid, text, text, integer, bigint) TO service_role;
