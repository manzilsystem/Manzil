-- Audit H2 (part A): stored receipt numbers. Additive only.
-- One row per receipt (a distributed payment is one receipt, a single payment is one receipt).
-- Numbers are sequential per building, assigned in the same transaction as the snapshot save,
-- never reused, never changed. A deleted payment leaves a gap on purpose (auditable).
-- group_key: the distributed-payment reference taken from the notes, else the income row id.
CREATE TABLE IF NOT EXISTS public.receipts (
    building_id uuid NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    receipt_no integer NOT NULL CHECK (receipt_no > 0),
    group_key text NOT NULL CHECK (char_length(group_key) BETWEEN 1 AND 64),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (building_id, receipt_no),
    UNIQUE (building_id, group_key)
);

ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.receipts TO authenticated;

DROP POLICY IF EXISTS receipts_select ON public.receipts;
CREATE POLICY receipts_select ON public.receipts
FOR SELECT TO authenticated
USING (
    private.is_building_manager(building_id)
    OR EXISTS (
        SELECT 1 FROM public.income i
        WHERE i.building_id = receipts.building_id
          AND private.owns_resident(i.resident_id)
          AND private.owner_pin_change_complete()
          AND (i.id::text = receipts.group_key
               OR i.notes LIKE 'دفعة موزعة ' || receipts.group_key || ' (%')
    )
);

CREATE OR REPLACE FUNCTION private.assign_receipt_numbers(p_building_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_next integer;
    v_added integer;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('receipts:' || p_building_id::text, 0));
    SELECT COALESCE(MAX(receipt_no), 0) INTO v_next FROM public.receipts WHERE building_id = p_building_id;

    INSERT INTO public.receipts (building_id, receipt_no, group_key)
    SELECT p_building_id, v_next + ROW_NUMBER() OVER (ORDER BY first_paid, group_key), group_key
    FROM (
        SELECT COALESCE((regexp_match(i.notes, '^دفعة موزعة\s+([A-Za-z0-9]+)\s+\(\d+/\d+\)'))[1], i.id::text) AS group_key,
               MIN(i.paid_at) AS first_paid
        FROM public.income i
        WHERE i.building_id = p_building_id
        GROUP BY 1
    ) groups
    WHERE char_length(groups.group_key) <= 64
      AND NOT EXISTS (
        SELECT 1 FROM public.receipts r
        WHERE r.building_id = p_building_id AND r.group_key = groups.group_key
    )
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_added = ROW_COUNT;
    RETURN v_added;
END;
$function$;

REVOKE ALL ON FUNCTION private.assign_receipt_numbers(uuid) FROM PUBLIC, anon, authenticated;

-- Backfill: number every existing receipt per building, oldest first. Only the new table is written.
-- A failure here must never abort the apply: receipts are an extra, the app falls back to the reference.
DO $backfill$
DECLARE
    v_building record;
BEGIN
    FOR v_building IN SELECT id FROM public.buildings LOOP
        BEGIN
            PERFORM private.assign_receipt_numbers(v_building.id);
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'receipt backfill skipped for building %: %', v_building.id, SQLERRM;
        END;
    END LOOP;
END
$backfill$;

-- The wrapper is the existing one plus the receipts step (same transaction as the save).
CREATE OR REPLACE FUNCTION public.persist_building_snapshot(p_building_id uuid, p_expected_version bigint, p_request_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_result jsonb;
BEGIN
    v_result := private.persist_building_snapshot(
        p_building_id,
        p_expected_version,
        p_request_id,
        p_payload
    );

    IF COALESCE((v_result->>'ok')::boolean, false)
       AND NOT COALESCE((v_result->>'duplicate')::boolean, false) THEN
        INSERT INTO public.resident_lease_details AS current_detail (
            building_id,
            resident_id,
            is_rented,
            tenant_name,
            tenant_phone,
            lease_start,
            lease_end,
            rent_amount,
            deposit_amount,
            updated_at
        )
        SELECT
            p_building_id,
            (resident_payload.value->>'id')::uuid,
            (resident_payload.value->>'is_rented')::boolean,
            NULLIF(btrim(resident_payload.value->>'tenant_name'), ''),
            NULLIF(btrim(resident_payload.value->>'tenant_phone'), ''),
            NULLIF(resident_payload.value->>'lease_start', '')::date,
            NULLIF(resident_payload.value->>'lease_end', '')::date,
            NULLIF(resident_payload.value->>'rent_amount', '')::numeric,
            NULLIF(resident_payload.value->>'deposit_amount', '')::numeric,
            now()
        FROM jsonb_array_elements(p_payload->'residents') AS resident_payload(value)
        WHERE resident_payload.value ? 'is_rented'
        ON CONFLICT (resident_id) DO UPDATE SET
            building_id = EXCLUDED.building_id,
            is_rented = EXCLUDED.is_rented,
            tenant_name = EXCLUDED.tenant_name,
            tenant_phone = EXCLUDED.tenant_phone,
            lease_start = EXCLUDED.lease_start,
            lease_end = EXCLUDED.lease_end,
            rent_amount = EXCLUDED.rent_amount,
            deposit_amount = EXCLUDED.deposit_amount,
            updated_at = now()
        WHERE current_detail.building_id = EXCLUDED.building_id;
    END IF;

    IF COALESCE((v_result->>'ok')::boolean, false)
       AND NOT COALESCE((v_result->>'duplicate')::boolean, false) THEN
        -- A receipt-number problem must never block a snapshot save.
        BEGIN
            PERFORM private.assign_receipt_numbers(p_building_id);
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'assign_receipt_numbers failed for building %: %', p_building_id, SQLERRM;
        END;
    END IF;

    RETURN v_result;
END;
$function$;
