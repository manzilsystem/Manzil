-- An edit to an existing income row must never create an owner payment notification.
--
-- «تم تسجيل تحصيل» belongs to the moment the payment is recorded, and that is the
-- AFTER INSERT trigger (private.notify_owner_on_income_insert). Until now the AFTER UPDATE
-- trigger called the same upsert, so editing a payment whose owner had no notification yet
-- (an owner account linked after the payment was recorded, or a payment recorded before the
-- owner existed) created a brand new «تم تسجيل تحصيل» notification at edit time. On production
-- that sent a real owner a «تم تسجيل تحصيل بقيمة 3500.00 ج.م عن شهر نوفمبر 2026» push on
-- 2026-12-02 for a payment recorded on 2026-11-05, triggered by an edit that changed nothing
-- the owner could see.
--
-- After this migration the change trigger only refreshes a notification that already exists:
--   * an existing notification keeps its title/body in sync with the edited amount and month,
--     keeps its created_at and keeps its read_at (it is not re-marked unread),
--   * no notification is ever inserted from an update, so a never-notified payment stays
--     unnotified and the owner reads the current number in his own statement,
--   * deleting the payment (or the resident's owner link) still removes the notification.
--
-- The insert path is untouched: private.notify_owner_on_income_insert still creates the
-- notification for a new payment, and still groups a split advance into one «دفعة مقدمة».

CREATE OR REPLACE FUNCTION private.sync_owner_income_notification(
    p_building_id uuid,
    p_resident_id uuid,
    p_income_id uuid,
    p_notes text,
    p_create boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $function$
DECLARE
    v_reference text;
    v_dedupe_key text;
    v_user_id uuid;
    v_total_amount numeric(12,2);
    v_months text;
    v_allocation_count integer;
    v_title text;
    v_body text;
BEGIN
    v_reference := substring(
        COALESCE(p_notes, '')
        FROM '^دفعة موزعة ([A-F0-9]{12}) [(][0-9]+/[0-9]+[)]'
    );

    IF v_reference IS NOT NULL THEN
        v_dedupe_key := 'income-batch:' || v_reference;
        SELECT COALESCE(sum(payment.amount), 0),
               string_agg(DISTINCT payment.month, '، ' ORDER BY payment.month),
               count(*)::integer
        INTO v_total_amount, v_months, v_allocation_count
        FROM public.income payment
        WHERE payment.building_id = p_building_id
          AND payment.resident_id = p_resident_id
          AND payment.notes LIKE 'دفعة موزعة ' || v_reference || ' (%';
    ELSE
        v_dedupe_key := 'income:' || p_income_id::text;
        SELECT payment.amount, payment.month, 1
        INTO v_total_amount, v_months, v_allocation_count
        FROM public.income payment
        WHERE payment.id = p_income_id
          AND payment.building_id = p_building_id
          AND payment.resident_id = p_resident_id;
    END IF;

    IF COALESCE(v_allocation_count, 0) = 0 THEN
        DELETE FROM public.notifications
        WHERE building_id = p_building_id
          AND target_resident_id = p_resident_id
          AND dedupe_key = v_dedupe_key;
        RETURN;
    END IF;

    SELECT resident.user_id INTO v_user_id
    FROM public.residents resident
    WHERE resident.id = p_resident_id
      AND resident.building_id = p_building_id;

    IF v_user_id IS NULL THEN
        DELETE FROM public.notifications
        WHERE building_id = p_building_id
          AND target_resident_id = p_resident_id
          AND dedupe_key = v_dedupe_key;
        RETURN;
    END IF;

    v_title := CASE WHEN v_allocation_count > 1
        THEN 'تم تسجيل دفعة مقدمة' ELSE 'تم تسجيل تحصيل' END;
    v_body := CASE
        WHEN v_allocation_count > 1
            THEN format('تم تسجيل دفعة بقيمة %s ج.م وتوزيعها على الفترات: %s.', v_total_amount, v_months)
        ELSE format('تم تسجيل تحصيل بقيمة %s ج.م عن شهر %s.', v_total_amount, v_months)
    END;

    IF p_create THEN
        INSERT INTO public.notifications (
            building_id, target_user_id, target_resident_id, kind, dedupe_key,
            title, body, severity, action_path, created_by
        )
        VALUES (
            p_building_id, v_user_id, p_resident_id, 'payment', v_dedupe_key,
            v_title, v_body, 'success', '#ownerPaymentHistoryTitle', auth.uid()
        )
        ON CONFLICT (building_id, target_scope, dedupe_key)
        DO UPDATE SET
            title = EXCLUDED.title,
            body = EXCLUDED.body,
            severity = EXCLUDED.severity,
            updated_at = now();
    ELSE
        -- Refresh only. No INSERT here: an edit never announces a payment.
        UPDATE public.notifications
        SET title = v_title,
            body = v_body,
            severity = 'success',
            updated_at = now()
        WHERE building_id = p_building_id
          AND target_resident_id = p_resident_id
          AND dedupe_key = v_dedupe_key;
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION private.sync_owner_income_notification_after_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $function$
DECLARE
    v_old_reference text;
    v_new_reference text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM private.sync_owner_income_notification(
            OLD.building_id, OLD.resident_id, OLD.id, OLD.notes, false
        );
        RETURN OLD;
    END IF;

    v_old_reference := substring(
        COALESCE(OLD.notes, '')
        FROM '^دفعة موزعة ([A-F0-9]{12}) [(][0-9]+/[0-9]+[)]'
    );
    v_new_reference := substring(
        COALESCE(NEW.notes, '')
        FROM '^دفعة موزعة ([A-F0-9]{12}) [(][0-9]+/[0-9]+[)]'
    );

    IF OLD.building_id IS DISTINCT FROM NEW.building_id
       OR OLD.resident_id IS DISTINCT FROM NEW.resident_id
       OR v_old_reference IS DISTINCT FROM v_new_reference
       OR (v_old_reference IS NULL AND OLD.id IS DISTINCT FROM NEW.id) THEN
        PERFORM private.sync_owner_income_notification(
            OLD.building_id, OLD.resident_id, OLD.id, OLD.notes, false
        );
    END IF;

    PERFORM private.sync_owner_income_notification(
        NEW.building_id, NEW.resident_id, NEW.id, NEW.notes, false
    );
    RETURN NEW;
END;
$function$;

-- Every call site now names its intent, so the four-argument version has no callers left.
DROP FUNCTION IF EXISTS private.sync_owner_income_notification(uuid, uuid, uuid, text);

REVOKE ALL ON FUNCTION private.sync_owner_income_notification(uuid, uuid, uuid, text, boolean)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.sync_owner_income_notification_after_change()
    FROM PUBLIC, anon, authenticated, service_role;
