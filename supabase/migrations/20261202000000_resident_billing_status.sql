-- Apartment billing status: active (no row) or suspended ("معلّقة").
-- A suspended apartment owes nothing from since_month until review_month, the
-- first month it is billed again (it returns to active by itself). Stored beside
-- the apartment, not on it, so the atomic building snapshot is untouched and
-- older clients can never overwrite it. Idempotent.
-- Two tables on purpose: the status and dates are readable by the apartment's
-- owner (so the owner portal bills the same months), while the reason and the
-- free note live in resident_billing_status_details, readable by managers only.

CREATE TABLE IF NOT EXISTS public.resident_billing_status (
    resident_id uuid PRIMARY KEY REFERENCES public.residents(id) ON DELETE CASCADE,
    building_id uuid NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    status text NOT NULL,
    since_month date NOT NULL,
    review_month date NOT NULL,
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.resident_billing_status
    DROP CONSTRAINT IF EXISTS resident_billing_status_status_check;
ALTER TABLE public.resident_billing_status
    ADD CONSTRAINT resident_billing_status_status_check
    CHECK (status = 'suspended');

ALTER TABLE public.resident_billing_status
    DROP CONSTRAINT IF EXISTS resident_billing_status_months_check;
ALTER TABLE public.resident_billing_status
    ADD CONSTRAINT resident_billing_status_months_check
    CHECK (
        since_month = date_trunc('month', since_month)::date
        AND review_month = date_trunc('month', review_month)::date
        AND review_month > since_month
    );

CREATE INDEX IF NOT EXISTS resident_billing_status_building_idx
    ON public.resident_billing_status (building_id);

ALTER TABLE public.resident_billing_status ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.resident_billing_status FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.resident_billing_status TO authenticated;

DROP POLICY IF EXISTS resident_billing_status_member_read ON public.resident_billing_status;
CREATE POLICY resident_billing_status_member_read
ON public.resident_billing_status
FOR SELECT TO authenticated
USING (
    private.is_building_manager(building_id)
    OR (
        private.owns_resident(resident_id)
        AND (SELECT private.owner_pin_change_complete())
    )
);

-- An earlier draft of this migration kept reason and note on resident_billing_status, which owners can read.
-- That draft was only ever applied to throwaway CI databases, never to staging or production. This drop makes
-- sure that even if it had been applied somewhere, the owner-readable table ends up with no reason or note.
-- Safe: those columns hold no data we keep (reason and note are written to the details table below).
ALTER TABLE public.resident_billing_status DROP COLUMN IF EXISTS reason;
ALTER TABLE public.resident_billing_status DROP COLUMN IF EXISTS note;

CREATE TABLE IF NOT EXISTS public.resident_billing_status_details (
    resident_id uuid PRIMARY KEY REFERENCES public.residents(id) ON DELETE CASCADE,
    building_id uuid NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    reason text NOT NULL DEFAULT 'other',
    note text
);

ALTER TABLE public.resident_billing_status_details
    DROP CONSTRAINT IF EXISTS resident_billing_status_details_reason_check;
ALTER TABLE public.resident_billing_status_details
    ADD CONSTRAINT resident_billing_status_details_reason_check
    CHECK (reason IN ('vacant', 'dispute', 'temporary_waiver', 'other'));

ALTER TABLE public.resident_billing_status_details
    DROP CONSTRAINT IF EXISTS resident_billing_status_details_note_check;
ALTER TABLE public.resident_billing_status_details
    ADD CONSTRAINT resident_billing_status_details_note_check
    CHECK (note IS NULL OR length(note) <= 500);

CREATE INDEX IF NOT EXISTS resident_billing_status_details_building_idx
    ON public.resident_billing_status_details (building_id);

ALTER TABLE public.resident_billing_status_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.resident_billing_status_details FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.resident_billing_status_details TO authenticated;

DROP POLICY IF EXISTS resident_billing_status_details_manager_read ON public.resident_billing_status_details;
CREATE POLICY resident_billing_status_details_manager_read
ON public.resident_billing_status_details
FOR SELECT TO authenticated
USING (private.is_building_manager(building_id));

CREATE OR REPLACE FUNCTION private.set_resident_billing_status(
    p_building_id uuid,
    p_resident_id uuid,
    p_status text,
    p_since_month date,
    p_review_month date,
    p_reason text,
    p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_version bigint;
    v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
    IF v_actor IS NULL OR p_building_id IS NULL OR p_resident_id IS NULL
       OR COALESCE(p_status, '') NOT IN ('active', 'suspended') THEN
        RAISE EXCEPTION 'invalid_resident_billing_status' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.building_members bm
        WHERE bm.building_id = p_building_id
          AND bm.user_id = v_actor
          AND bm.role = 'manager'
    ) THEN
        RAISE EXCEPTION 'manager_only' USING ERRCODE = '42501';
    END IF;

    PERFORM 1 FROM public.buildings WHERE id = p_building_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'building_not_found' USING ERRCODE = 'P0002';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.residents r
        WHERE r.id = p_resident_id AND r.building_id = p_building_id
    ) THEN
        RAISE EXCEPTION 'resident_not_in_building' USING ERRCODE = '42501';
    END IF;

    IF p_status = 'active' THEN
        DELETE FROM public.resident_billing_status
        WHERE resident_id = p_resident_id AND building_id = p_building_id;
        DELETE FROM public.resident_billing_status_details
        WHERE resident_id = p_resident_id AND building_id = p_building_id;
    ELSE
        IF p_since_month IS NULL OR p_review_month IS NULL
           OR p_since_month <> date_trunc('month', p_since_month)::date
           OR p_review_month <> date_trunc('month', p_review_month)::date
           OR p_review_month <= p_since_month
           OR COALESCE(p_reason, '') NOT IN ('vacant', 'dispute', 'temporary_waiver', 'other')
           OR (v_note IS NOT NULL AND length(v_note) > 500) THEN
            RAISE EXCEPTION 'invalid_resident_billing_status' USING ERRCODE = '22023';
        END IF;

        INSERT INTO public.resident_billing_status AS current_status
            (resident_id, building_id, status, since_month, review_month, updated_by, updated_at)
        VALUES (p_resident_id, p_building_id, 'suspended', p_since_month, p_review_month, v_actor, now())
        ON CONFLICT (resident_id) DO UPDATE SET
            status = EXCLUDED.status,
            since_month = EXCLUDED.since_month,
            review_month = EXCLUDED.review_month,
            updated_by = EXCLUDED.updated_by,
            updated_at = now();

        INSERT INTO public.resident_billing_status_details (resident_id, building_id, reason, note)
        VALUES (p_resident_id, p_building_id, p_reason, v_note)
        ON CONFLICT (resident_id) DO UPDATE SET
            reason = EXCLUDED.reason,
            note = EXCLUDED.note;
    END IF;

    -- Bump the version so other open sessions see a conflict and reload.
    UPDATE public.buildings
    SET state_version = state_version + 1, updated_at = now()
    WHERE id = p_building_id
    RETURNING state_version INTO v_version;

    RETURN jsonb_build_object('ok', true, 'version', v_version);
END;
$$;

REVOKE ALL ON FUNCTION private.set_resident_billing_status(uuid, uuid, text, date, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.set_resident_billing_status(uuid, uuid, text, date, date, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_resident_billing_status(
    p_building_id uuid,
    p_resident_id uuid,
    p_status text,
    p_since_month date,
    p_review_month date,
    p_reason text,
    p_note text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $fn$
    SELECT private.set_resident_billing_status(
        p_building_id, p_resident_id, p_status, p_since_month, p_review_month, p_reason, p_note);
$fn$;

REVOKE ALL ON FUNCTION public.set_resident_billing_status(uuid, uuid, text, date, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_resident_billing_status(uuid, uuid, text, date, date, text, text) TO authenticated;
