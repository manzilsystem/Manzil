-- Apartment suspension («معلّقة») without a return date: an open suspension.
--
-- Before this, every suspension had to name a review month, and the apartment came back to billing by
-- itself in that month. A manager who does not know when the flat comes back had to invent a date, and
-- the only manual path (bringing it back early) deleted the row, which billed every suspended month
-- again retroactively.
--
-- Now a suspension is a period: resident + since_month, with review_month NULL while it is open. The
-- apartment stays out of billing until somebody brings it back. Returning closes the period at the
-- return month (review_month = that month), so every month before it stays free forever and nothing is
-- back-charged; the row stays behind as history. A flat can be suspended more than once over its life,
-- so the key is (resident_id, since_month) and periods may not overlap.
--
-- Depends on 20261202000000_resident_billing_status.sql. Safe to run twice.

-- ---------------------------------------------------------------------------------------------
-- 1) Periods instead of one row per apartment, and a return month that may be absent.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE public.resident_billing_status
    DROP CONSTRAINT IF EXISTS resident_billing_status_months_check;
ALTER TABLE public.resident_billing_status
    DROP CONSTRAINT IF EXISTS resident_billing_status_pkey;
ALTER TABLE public.resident_billing_status
    ALTER COLUMN review_month DROP NOT NULL;
ALTER TABLE public.resident_billing_status
    ADD CONSTRAINT resident_billing_status_pkey PRIMARY KEY (resident_id, since_month);

ALTER TABLE public.resident_billing_status
    DROP CONSTRAINT IF EXISTS resident_billing_status_months_check;
ALTER TABLE public.resident_billing_status
    ADD CONSTRAINT resident_billing_status_months_check
    CHECK (
        since_month = date_trunc('month', since_month)::date
        AND (
            review_month IS NULL
            OR (
                review_month = date_trunc('month', review_month)::date
                AND review_month > since_month
            )
        )
    );

-- An apartment is either paused or not: never two open periods at the same time.
CREATE UNIQUE INDEX IF NOT EXISTS resident_billing_status_one_open_idx
    ON public.resident_billing_status (resident_id)
    WHERE review_month IS NULL;

-- ---------------------------------------------------------------------------------------------
-- 2) Reason and note follow their period (the table is manager-only and owners never read it).
-- ---------------------------------------------------------------------------------------------
ALTER TABLE public.resident_billing_status_details
    ADD COLUMN IF NOT EXISTS since_month date;

DELETE FROM public.resident_billing_status_details detail
WHERE NOT EXISTS (
    SELECT 1 FROM public.resident_billing_status period
    WHERE period.resident_id = detail.resident_id
);

UPDATE public.resident_billing_status_details detail
SET since_month = period.since_month
FROM public.resident_billing_status period
WHERE period.resident_id = detail.resident_id
  AND detail.since_month IS NULL;

ALTER TABLE public.resident_billing_status_details
    ALTER COLUMN since_month SET NOT NULL;

ALTER TABLE public.resident_billing_status_details
    DROP CONSTRAINT IF EXISTS resident_billing_status_details_pkey;
ALTER TABLE public.resident_billing_status_details
    ADD CONSTRAINT resident_billing_status_details_pkey PRIMARY KEY (resident_id, since_month);
ALTER TABLE public.resident_billing_status_details
    DROP CONSTRAINT IF EXISTS resident_billing_status_details_period_fkey;
ALTER TABLE public.resident_billing_status_details
    ADD CONSTRAINT resident_billing_status_details_period_fkey
    FOREIGN KEY (resident_id, since_month)
    REFERENCES public.resident_billing_status (resident_id, since_month)
    ON DELETE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- 3) The write path: suspend with or without a return month, and bring back by closing the period.
-- ---------------------------------------------------------------------------------------------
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
    v_close_month date;
BEGIN
    IF v_actor IS NULL OR p_building_id IS NULL OR p_resident_id IS NULL
       OR COALESCE(p_status, '') NOT IN ('active', 'suspended', 'remove') THEN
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

    IF p_status = 'remove' THEN
        -- Removing a period puts its months back into billing. It exists for the cases where the record
        -- itself is wrong: a backup restore that has to match the file exactly, or a suspension saved on
        -- the wrong month. Ordinary returns use 'active', which never re-bills a suspended month.
        IF p_since_month IS NULL OR p_since_month <> date_trunc('month', p_since_month)::date THEN
            RAISE EXCEPTION 'invalid_resident_billing_status' USING ERRCODE = '22023';
        END IF;

        DELETE FROM public.resident_billing_status
        WHERE resident_id = p_resident_id
          AND building_id = p_building_id
          AND since_month = p_since_month;
    ELSIF p_status = 'active' THEN
        -- Bringing the apartment back closes every period that is still open (or has not started yet)
        -- at the return month. Months before it stay free, so nothing is billed retroactively; a period
        -- that ends up with no free month at all is dropped.
        v_close_month := date_trunc('month', COALESCE(
            p_review_month,
            (now() at time zone 'Africa/Cairo')::date
        ))::date;
        IF p_review_month IS NOT NULL AND p_review_month <> v_close_month THEN
            RAISE EXCEPTION 'invalid_resident_billing_status' USING ERRCODE = '22023';
        END IF;

        UPDATE public.resident_billing_status
        SET review_month = v_close_month, updated_by = v_actor, updated_at = now()
        WHERE resident_id = p_resident_id
          AND building_id = p_building_id
          AND (review_month IS NULL OR review_month > v_close_month);

        DELETE FROM public.resident_billing_status
        WHERE resident_id = p_resident_id
          AND building_id = p_building_id
          AND review_month <= since_month;
    ELSE
        IF p_since_month IS NULL
           OR p_since_month <> date_trunc('month', p_since_month)::date
           OR (p_review_month IS NOT NULL AND (
                p_review_month <> date_trunc('month', p_review_month)::date
                OR p_review_month <= p_since_month
           ))
           OR COALESCE(p_reason, '') NOT IN ('vacant', 'dispute', 'temporary_waiver', 'other')
           OR (v_note IS NOT NULL AND length(v_note) > 500) THEN
            RAISE EXCEPTION 'invalid_resident_billing_status' USING ERRCODE = '22023';
        END IF;

        -- Two periods covering the same month would free it twice: refuse instead of guessing.
        IF EXISTS (
            SELECT 1 FROM public.resident_billing_status period
            WHERE period.resident_id = p_resident_id
              AND period.building_id = p_building_id
              AND period.since_month <> p_since_month
              AND period.since_month < COALESCE(p_review_month, 'infinity'::date)
              AND p_since_month < COALESCE(period.review_month, 'infinity'::date)
        ) THEN
            RAISE EXCEPTION 'resident_suspension_overlap' USING ERRCODE = '23P01';
        END IF;

        INSERT INTO public.resident_billing_status AS current_status
            (resident_id, building_id, status, since_month, review_month, updated_by, updated_at)
        VALUES (p_resident_id, p_building_id, 'suspended', p_since_month, p_review_month, v_actor, now())
        ON CONFLICT (resident_id, since_month) DO UPDATE SET
            status = EXCLUDED.status,
            review_month = EXCLUDED.review_month,
            updated_by = EXCLUDED.updated_by,
            updated_at = now();

        INSERT INTO public.resident_billing_status_details
            (resident_id, building_id, since_month, reason, note)
        VALUES (p_resident_id, p_building_id, p_since_month, p_reason, v_note)
        ON CONFLICT (resident_id, since_month) DO UPDATE SET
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

-- The public wrapper keeps its signature: the client sends one period at a time.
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

-- ---------------------------------------------------------------------------------------------
-- 4) Everything that reads a suspension now treats a missing return month as "still paused".
--    (Three readers: arrears check, arrears nudge, subscription-due reminder.)
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.building_month_has_arrears(p_building uuid, p_month_start date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
    select exists (
        select 1
        from public.residents r
        where r.building_id = p_building
          and r.monthly_amount > 0
          and (r.billing_start_month is null or r.billing_start_month <= p_month_start)
          and not exists (
              select 1
              from public.resident_billing_status suspended
              where suspended.resident_id = r.id
                and suspended.building_id = p_building
                and suspended.since_month <= p_month_start
                and (suspended.review_month is null or p_month_start < suspended.review_month)
          )
          and (
              coalesce((
                  select settlement.amount
                  from public.resident_adjustments settlement
                  where settlement.building_id = p_building
                    and settlement.resident_id = r.id
                    and settlement.effective_month = p_month_start
                    and settlement.kind = 'settlement'
                  limit 1
              ), r.monthly_amount)
              - coalesce((
                  select sum(sub_payment.amount)
                  from public.income sub_payment
                  where sub_payment.building_id = p_building
                    and sub_payment.resident_id = r.id
                    and sub_payment.month = (
                        (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])[extract(month from p_month_start)::int]
                        || ' ' || extract(year from p_month_start)::int
                    )
                    and sub_payment.purpose_code = 'subscription'
              ), 0)
              - coalesce((
                  select sum(linked_payment.amount)
                  from public.income linked_payment
                  join public.resident_adjustments settlement_link
                    on settlement_link.id = linked_payment.settlement_adjustment_id
                   and settlement_link.building_id = p_building
                   and settlement_link.resident_id = r.id
                   and settlement_link.effective_month = p_month_start
                   and settlement_link.kind = 'settlement'
                  where linked_payment.building_id = p_building
                    and linked_payment.resident_id = r.id
              ), 0)
              - coalesce((
                  select sum(adjustment.amount)
                  from public.resident_adjustments adjustment
                  where adjustment.building_id = p_building
                    and adjustment.resident_id = r.id
                    and adjustment.effective_month = p_month_start
                    and adjustment.kind = any (array['waiver', 'discount', 'prior_balance'])
              ), 0)
              > 0
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.notify_subscription_due_if_needed(p_days_before integer DEFAULT 3)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
    v_today date := (now() at time zone 'Africa/Cairo')::date;
    v_month_start date := date_trunc('month', (now() at time zone 'Africa/Cairo'))::date;
    v_month_names text[] := array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    v_label text;
    v_days integer := greatest(coalesce(p_days_before, 3), 1);
    v_dedupe_key text := 'subscription-due:' || to_char(date_trunc('month', (now() at time zone 'Africa/Cairo'))::date, 'YYYY-MM');
    v_building record;
    v_due_date date;
    v_left integer;
    v_unpaid integer;
    v_days_label text;
    v_units_label text;
    v_rows integer;
    v_inserted integer := 0;
begin
    v_label := v_month_names[extract(month from v_month_start)::int] || ' ' || extract(year from v_month_start)::int;

    for v_building in
        select b.id, greatest(least(b.subscription_due_day, 28), 1) as due_day
          from public.buildings b
         where auth.uid() is null or private.is_building_manager(b.id)
    loop
        v_due_date := v_month_start + (v_building.due_day - 1);
        v_left := v_due_date - v_today;

        -- نافذة الأيام اللي قبل الميعاد بس. بعد الميعاد التذكير القديم بيتولّى الأمر.
        continue when v_left < 1 or v_left > v_days;

        select count(*)
          into v_unpaid
          from public.residents r
         where r.building_id = v_building.id
           and r.monthly_amount > 0
           and (r.billing_start_month is null or r.billing_start_month <= v_month_start)
           and not exists (
             select 1
             from public.resident_billing_status suspended
             where suspended.resident_id = r.id
               and suspended.building_id = v_building.id
               and suspended.since_month <= v_month_start
               and (suspended.review_month is null or v_month_start < suspended.review_month)
           )
           and (
             coalesce((
               select settlement.amount
               from public.resident_adjustments settlement
               where settlement.building_id = v_building.id
                 and settlement.resident_id = r.id
                 and settlement.effective_month = v_month_start
                 and settlement.kind = 'settlement'
               limit 1
             ), r.monthly_amount)
             - coalesce((
               select sum(sub_payment.amount)
               from public.income sub_payment
               where sub_payment.building_id = v_building.id
                 and sub_payment.resident_id = r.id
                 and sub_payment.month = v_label
                 and sub_payment.purpose_code = 'subscription'
             ), 0)
             - coalesce((
               select sum(linked_payment.amount)
               from public.income linked_payment
               join public.resident_adjustments settlement_link
                 on settlement_link.id = linked_payment.settlement_adjustment_id
                and settlement_link.building_id = v_building.id
                and settlement_link.resident_id = r.id
                and settlement_link.effective_month = v_month_start
                and settlement_link.kind = 'settlement'
               where linked_payment.building_id = v_building.id
                 and linked_payment.resident_id = r.id
             ), 0)
             - coalesce((
               select sum(adjustment.amount)
               from public.resident_adjustments adjustment
               where adjustment.building_id = v_building.id
                 and adjustment.resident_id = r.id
                 and adjustment.effective_month = v_month_start
                 and adjustment.kind = any (array['waiver', 'discount', 'prior_balance'])
             ), 0)
             > 0
           );

        -- مفيش شقق مستحقة؟ مفيش إشعار. الشهر المسدد أو المقفول ما بيولّدش كلام.
        continue when v_unpaid = 0;

        v_days_label := case v_left
            when 1 then 'يوم واحد'
            when 2 then 'يومين'
            else v_left || ' أيام'
        end;
        v_units_label := case
            when v_unpaid = 1 then 'شقة واحدة'
            when v_unpaid = 2 then 'شقتين'
            when v_unpaid <= 10 then v_unpaid || ' شقق'
            else v_unpaid || ' شقة'
        end;

        insert into public.notifications (
            building_id, target_user_id, target_resident_id, kind, dedupe_key,
            title, body, severity, action_path, created_by
        )
        select
            v_building.id, null, null, 'collection_due', v_dedupe_key,
            'اشتراك الشهر قرّب',
            format('فاضل %s على اشتراك %s — %s لسه ما سددتش.', v_days_label, v_label, v_units_label),
            'warning', '#arrears-reminders', null
        where not exists (
            select 1 from public.notifications n
            where n.building_id = v_building.id
              and n.dedupe_key = v_dedupe_key
        )
        on conflict (building_id, target_scope, dedupe_key) do nothing;
        get diagnostics v_rows = row_count;
        v_inserted := v_inserted + v_rows;
    end loop;

    return v_inserted;
end;
$function$;

-- The arrears nudge is installed by hand on purpose (see supabase/manual/20261127). Replace it only
-- where it already exists; this block never creates it.
do $install$
begin
  if to_regprocedure('private.queue_arrears_reminder_nudges()') is null then
    raise notice 'arrears nudge is not installed here: nothing to change.';
    return;
  end if;

  execute $nudge$
CREATE OR REPLACE FUNCTION private.queue_arrears_reminder_nudges()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_month_start date := date_trunc('month', (now() at time zone 'Africa/Cairo'))::date;
  v_month_names text[] := array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  v_label text;
  v_dedupe_key text := 'arrears-nudge:' || to_char(date_trunc('month', (now() at time zone 'Africa/Cairo'))::date, 'YYYY-MM');
  v_inserted integer := 0;
  v_rows integer;
  v_building record;
begin
  v_label := v_month_names[extract(month from v_month_start)::int] || ' ' || extract(year from v_month_start)::int;

  for v_building in
    select b.id, b.subscription_due_day, b.subscription_grace_days,
           b.arrears_reminders_enabled, b.arrears_reminder_day
    from public.buildings b
  loop
    -- Per-building kill switch from Settings > التذكيرات.
    if not v_building.arrears_reminders_enabled then
      continue;
    end if;

    -- Fire on the manager's chosen day of the month (default 5), and never before the
    -- subscription due day plus grace days have actually passed.
    if v_today < greatest(
      v_month_start + (v_building.arrears_reminder_day - 1),
      v_month_start + v_building.subscription_due_day + v_building.subscription_grace_days
    ) then
      continue;
    end if;

    -- Nudge only when at least one apartment still owes money for the month:
    -- remaining outstanding = due - subscription income - settlement-linked income
    -- - waiver/discount/prior_balance adjustments, all for this month.
    if not exists (
      select 1
      from public.residents r
      where r.building_id = v_building.id
        and r.monthly_amount > 0
        and (r.billing_start_month is null or r.billing_start_month <= v_month_start)
        and not exists (
          select 1
          from public.resident_billing_status suspended
          where suspended.resident_id = r.id
            and suspended.building_id = v_building.id
            and suspended.since_month <= v_month_start
            and (suspended.review_month is null or v_month_start < suspended.review_month)
        )
        and (
          coalesce((
            select settlement.amount
            from public.resident_adjustments settlement
            where settlement.building_id = v_building.id
              and settlement.resident_id = r.id
              and settlement.effective_month = v_month_start
              and settlement.kind = 'settlement'
            limit 1
          ), r.monthly_amount)
          - coalesce((
            select sum(sub_payment.amount)
            from public.income sub_payment
            where sub_payment.building_id = v_building.id
              and sub_payment.resident_id = r.id
              and sub_payment.month = v_label
              and sub_payment.purpose_code = 'subscription'
          ), 0)
          - coalesce((
            select sum(linked_payment.amount)
            from public.income linked_payment
            join public.resident_adjustments settlement_link
              on settlement_link.id = linked_payment.settlement_adjustment_id
             and settlement_link.building_id = v_building.id
             and settlement_link.resident_id = r.id
             and settlement_link.effective_month = v_month_start
             and settlement_link.kind = 'settlement'
            where linked_payment.building_id = v_building.id
              and linked_payment.resident_id = r.id
          ), 0)
          - coalesce((
            select sum(adjustment.amount)
            from public.resident_adjustments adjustment
            where adjustment.building_id = v_building.id
              and adjustment.resident_id = r.id
              and adjustment.effective_month = v_month_start
              and adjustment.kind = any (array['waiver', 'discount', 'prior_balance'])
          ), 0)
          > 0
        )
    ) then
      continue;
    end if;

    -- Gate on the dedupe key itself: target_scope can be NULL on some rows, so ON CONFLICT alone is not enough.
    insert into public.notifications (
      building_id, target_user_id, target_resident_id, kind, dedupe_key,
      title, body, severity, action_path, created_by
    )
    select
      v_building.id, null, null, 'collection_due', v_dedupe_key,
      'وقت تذكيرات المتأخرات',
      format('عدّى ميعاد اشتراك %s، وفيه شقق ممكن تكون لسه ما دفعتش. افتح التذكيرات وراجع القايمة قبل ما تبعت.', v_label),
      'warning', '#arrears-reminders', null
    where not exists (
      select 1 from public.notifications n
      where n.building_id = v_building.id
        and n.dedupe_key = v_dedupe_key
    )
    on conflict (building_id, target_scope, dedupe_key) do nothing;
    get diagnostics v_rows = row_count;
    v_inserted := v_inserted + v_rows;
  end loop;

  return v_inserted;
end;
$function$
$nudge$;

  revoke all on function private.queue_arrears_reminder_nudges() from public, anon, authenticated, service_role;
end
$install$;
