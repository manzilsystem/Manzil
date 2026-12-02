-- One-time backfill: an apartment saved without a billing start bills from the month it was created in,
-- which is the month the app already assumes at read time (getResidentBillingStartKey falls back to
-- createdAt). So no number changes here: the stored value is made to say what the app already calculates.
--
-- Run once per environment. Idempotent: only rows with a null billing_start_month are touched.
-- The month is the building's local month (Africa/Cairo), not the UTC month of created_at, because the
-- app builds every month key from the local date.
--
-- Check before:
--   SELECT count(*) FILTER (WHERE billing_start_month IS NULL) AS missing, count(*) AS total FROM public.residents;
-- Check after:
--   SELECT count(*) FILTER (WHERE billing_start_month IS NULL) AS missing, count(*) AS total FROM public.residents;

UPDATE public.residents
SET billing_start_month = date_trunc('month', (created_at AT TIME ZONE 'Africa/Cairo'))::date
WHERE billing_start_month IS NULL
  AND created_at IS NOT NULL;
