-- Audit F9 (2026-12-04): freeze what a receipt said when it was issued.
-- A receipt reprinted after the resident is renamed, moved to another apartment
-- or the payment is edited must still show what the resident received.
-- Additive: the column is nullable and old receipts keep working from live data.

ALTER TABLE public.receipts ADD COLUMN IF NOT EXISTS payload jsonb;

COMMENT ON COLUMN public.receipts.payload IS
    'Snapshot of the receipt as issued: resident name, apartment, building, months, amount, paid_at, purpose and payment method. Never updated after insert.';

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

    INSERT INTO public.receipts (building_id, receipt_no, group_key, payload)
    SELECT p_building_id,
           v_next + ROW_NUMBER() OVER (ORDER BY groups.first_paid, groups.group_key),
           groups.group_key,
           groups.payload
    FROM (
        SELECT COALESCE((regexp_match(i.notes, '^دفعة موزعة\s+([A-Za-z0-9]+)\s+\(\d+/\d+\)'))[1], i.id::text) AS group_key,
               MIN(i.paid_at) AS first_paid,
               jsonb_build_object(
                   'resident_name', (array_agg(r.name ORDER BY i.paid_at))[1],
                   'apartment_number', (array_agg(r.apartment_number ORDER BY i.paid_at))[1],
                   'building_name', (array_agg(b.name ORDER BY i.paid_at))[1],
                   'months', to_jsonb(array_agg(DISTINCT i.month)),
                   'lines', jsonb_agg(jsonb_build_object(
                       'month', i.month,
                       'amount', i.amount,
                       'purpose', i.purpose_code,
                       'cash', i.cash_account_code
                   ) ORDER BY i.paid_at),
                   'amount', SUM(i.amount),
                   'paid_at', MIN(i.paid_at),
                   'purpose', (array_agg(i.purpose_code ORDER BY i.paid_at))[1],
                   'payment_method', (array_agg(i.payment_method ORDER BY i.paid_at))[1]
               ) AS payload
        FROM public.income i
        JOIN public.residents r ON r.id = i.resident_id
        JOIN public.buildings b ON b.id = i.building_id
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

-- Backfill the payload of receipts issued before this migration without touching
-- their numbers: only the payload column of rows that still have none.
DO $payload_backfill$
DECLARE
    v_building record;
BEGIN
    FOR v_building IN SELECT id FROM public.buildings LOOP
        BEGIN
            UPDATE public.receipts target
            SET payload = snapshot.payload
            FROM (
                SELECT COALESCE((regexp_match(i.notes, '^دفعة موزعة\s+([A-Za-z0-9]+)\s+\(\d+/\d+\)'))[1], i.id::text) AS group_key,
                       jsonb_build_object(
                           'resident_name', (array_agg(r.name ORDER BY i.paid_at))[1],
                           'apartment_number', (array_agg(r.apartment_number ORDER BY i.paid_at))[1],
                           'building_name', (array_agg(b.name ORDER BY i.paid_at))[1],
                           'months', to_jsonb(array_agg(DISTINCT i.month)),
                           'lines', jsonb_agg(jsonb_build_object(
                               'month', i.month,
                               'amount', i.amount,
                               'purpose', i.purpose_code,
                               'cash', i.cash_account_code
                           ) ORDER BY i.paid_at),
                           'amount', SUM(i.amount),
                           'paid_at', MIN(i.paid_at),
                           'purpose', (array_agg(i.purpose_code ORDER BY i.paid_at))[1],
                           'payment_method', (array_agg(i.payment_method ORDER BY i.paid_at))[1]
                       ) AS payload
                FROM public.income i
                JOIN public.residents r ON r.id = i.resident_id
                JOIN public.buildings b ON b.id = i.building_id
                WHERE i.building_id = v_building.id
                GROUP BY 1
            ) snapshot
            WHERE target.building_id = v_building.id
              AND target.payload IS NULL
              AND target.group_key = snapshot.group_key;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'receipt payload backfill skipped for building %: %', v_building.id, SQLERRM;
        END;
    END LOOP;
END
$payload_backfill$;
