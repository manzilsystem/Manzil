-- Owner PIN credentials kept server-side (audit M5, staging-only until approved).
-- The owner PIN is verified against this hash inside the owner-login and
-- complete-owner-pin-change edge functions, which apply the per-phone limiter.
-- The Auth password of a migrated owner becomes a server-derived secret, so the
-- public Auth password endpoint cannot be used to guess the PIN around the limiter.
-- A row's existence means the hash is authoritative for that owner; owners without
-- a row keep the current behavior (Auth password = PIN) until their next login.
CREATE TABLE IF NOT EXISTS private.owner_pin_credentials (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    pin_hash text NOT NULL,
    salt text NOT NULL,
    iterations integer NOT NULL CHECK (iterations >= 100000),
    version bigint NOT NULL DEFAULT 1,
    updated_at timestamptz NOT NULL DEFAULT now()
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

-- p_mode: 'create' inserts only if no row exists, 'cas' replaces only when the
-- stored version equals p_expected_version, 'force' always replaces (manager reset).
-- Returns true when the row was written.
CREATE OR REPLACE FUNCTION public.owner_pin_credential_put(
    p_user_id uuid,
    p_pin_hash text,
    p_salt text,
    p_iterations integer,
    p_mode text,
    p_expected_version bigint DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $function$
DECLARE
    v_rows integer;
BEGIN
    IF p_user_id IS NULL OR p_pin_hash IS NULL OR p_salt IS NULL OR p_iterations IS NULL
       OR p_mode IS NULL OR p_mode NOT IN ('create', 'cas', 'force') THEN
        RAISE EXCEPTION 'invalid_owner_pin_credential_request' USING ERRCODE = '22023';
    END IF;

    IF p_mode = 'create' THEN
        INSERT INTO private.owner_pin_credentials (user_id, pin_hash, salt, iterations)
        VALUES (p_user_id, p_pin_hash, p_salt, p_iterations)
        ON CONFLICT (user_id) DO NOTHING;
    ELSIF p_mode = 'cas' THEN
        UPDATE private.owner_pin_credentials
        SET pin_hash = p_pin_hash, salt = p_salt, iterations = p_iterations,
            version = version + 1, updated_at = now()
        WHERE user_id = p_user_id AND version = p_expected_version;
    ELSE
        INSERT INTO private.owner_pin_credentials (user_id, pin_hash, salt, iterations)
        VALUES (p_user_id, p_pin_hash, p_salt, p_iterations)
        ON CONFLICT (user_id) DO UPDATE
        SET pin_hash = excluded.pin_hash, salt = excluded.salt, iterations = excluded.iterations,
            version = private.owner_pin_credentials.version + 1, updated_at = now();
    END IF;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN v_rows = 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.owner_pin_credential_get(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_pin_credential_put(uuid, text, text, integer, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_pin_credential_get(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_pin_credential_put(uuid, text, text, integer, text, bigint) TO service_role;
