-- One-time backfill: an apartment saved without a billing start bills from the month it was created in,
-- which is the month the app already assumes at read time (getResidentBillingStartKey falls back to
-- createdAt). No amount changes here: the stored value is made to say what the app already calculates.
--
-- Run once per environment. Idempotent: only rows with a null billing_start_month are touched.
-- The month is the building's local month (Africa/Cairo), not the UTC month of created_at, because the
-- app builds every month key from the local date.
--
-- Everything runs in one transaction. The before-state is copied to a temp table so the same session can
-- verify and, if needed, undo before COMMIT. Keep an export of the before-state outside the database too:
--   SELECT id, billing_start_month FROM public.residents WHERE billing_start_month IS NULL;
--
-- Undo after COMMIT (from the export):
--   UPDATE public.residents r SET billing_start_month = b.billing_start_month
--   FROM (VALUES ('<resident-id>', NULL::date), ...) AS b(id, billing_start_month)
--   WHERE r.id = b.id::uuid;

BEGIN;

CREATE TEMP TABLE residents_billing_start_before ON COMMIT DROP AS
SELECT id, billing_start_month
FROM public.residents
WHERE billing_start_month IS NULL;

UPDATE public.residents
SET billing_start_month = date_trunc('month', (created_at AT TIME ZONE 'Africa/Cairo'))::date
WHERE billing_start_month IS NULL
  AND created_at IS NOT NULL;

-- Verify inside the transaction before COMMIT: this must be 0, and the second count must match the
-- number of rows in residents_billing_start_before.
SELECT
    (SELECT count(*) FROM public.residents WHERE billing_start_month IS NULL) AS still_null,
    (SELECT count(*) FROM residents_billing_start_before) AS snapshot_rows,
    (SELECT count(*) FROM public.residents r
       JOIN residents_billing_start_before b ON b.id = r.id
      WHERE r.billing_start_month IS DISTINCT FROM date_trunc('month', (r.created_at AT TIME ZONE 'Africa/Cairo'))::date) AS mismatched;

COMMIT;
