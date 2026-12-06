-- First login after the PIN migration must change the PIN.
--
-- Until an owner logs in once, their Auth password is still the PIN they type, so
-- the account is only as strong as a 6-digit guess made straight at /auth/v1/token.
-- Migrating that owner now closes the first-login gate (must_change_pin = true) in
-- the same transaction that writes the hash: the owner chooses a new PIN before
-- they can read anything, and the old PIN stops opening the account at all.
--
-- The gate is set only when this call actually created the row. A losing racer (or
-- a manager reset that landed first) returns NULL and keeps whatever gate stands.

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
    IF v_version IS NULL THEN
        RETURN NULL;
    END IF;
    UPDATE public.profiles SET must_change_pin = true WHERE id = p_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'owner_profile_missing' USING ERRCODE = 'P0002';
    END IF;
    RETURN v_version;
END;
$function$;

-- The two owner report tables shipped after the gate and never picked it up, so a
-- session that predates a PIN reset could still read them. Close that here: the
-- owner branch of both policies now requires a completed PIN change.
alter policy owner_payment_reports_owner_select on public.owner_payment_reports
  using (
    exists (
      select 1 from public.residents r
      where r.id = resident_id and r.user_id = (select auth.uid())
    )
    and private.owner_pin_change_complete()
  );

alter policy owner_payment_report_income_read on public.owner_payment_report_income
  using (
    exists (
      select 1 from public.owner_payment_reports r
      where r.id = report_id
        and (
          private.is_building_manager(r.building_id)
          or (
            exists (
              select 1 from public.residents res
              where res.id = r.resident_id and res.user_id = (select auth.uid())
            )
            and private.owner_pin_change_complete()
          )
        )
    )
  );
