-- Audit H5: per-user hourly limit for the Amm Abdo Groq bridge.
-- Additive only: one private table and one service_role-only function.
-- The edge function fails open (local answers keep working) if this RPC is missing.
CREATE TABLE IF NOT EXISTS private.assistant_usage (
    user_id uuid NOT NULL,
    action text NOT NULL,
    bucket timestamptz NOT NULL,
    hits integer NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, action, bucket)
);

ALTER TABLE private.assistant_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.assistant_usage FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.assistant_usage_hit(
    p_user_id uuid,
    p_action text,
    p_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $function$
DECLARE
    v_bucket timestamptz := date_trunc('hour', clock_timestamp());
    v_hits integer;
BEGIN
    IF p_user_id IS NULL
       OR p_action IS NULL OR p_action NOT IN ('chat', 'speak', 'transcribe')
       OR p_limit IS NULL OR p_limit < 1 OR p_limit > 1000 THEN
        RAISE EXCEPTION 'invalid_assistant_usage_request' USING ERRCODE = '22023';
    END IF;

    DELETE FROM private.assistant_usage WHERE bucket < v_bucket - interval '1 day';

    INSERT INTO private.assistant_usage (user_id, action, bucket, hits)
    VALUES (p_user_id, p_action, v_bucket, 1)
    ON CONFLICT (user_id, action, bucket)
    DO UPDATE SET hits = private.assistant_usage.hits + 1
    RETURNING hits INTO v_hits;

    IF v_hits > p_limit THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'retry_after_seconds',
            GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_bucket + interval '1 hour' - clock_timestamp())))::integer)
        );
    END IF;
    RETURN jsonb_build_object('allowed', true, 'remaining', p_limit - v_hits);
END;
$function$;

REVOKE ALL ON FUNCTION public.assistant_usage_hit(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assistant_usage_hit(uuid, text, integer) TO service_role;
