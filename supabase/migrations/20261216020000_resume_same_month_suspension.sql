-- إصلاح الإرجاع في نفس شهر التعليق.
--
-- «تفعيل الشقة الآن» على شقة اتعلقت الشهر ده كان بيفشل: فرع active كان بيكتب review_month = شهر الرجوع
-- على الصف المفتوح، والقيد resident_billing_status_months_check بيرفض لأن review_month لازم يكون بعد
-- since_month. النتيجة خطأ 23514 بدل ما الشقة ترجع.
--
-- الإصلاح: الـUPDATE بيقفل بس الفترات اللي بتبدأ قبل شهر الرجوع (since_month < v_close_month)، والـDELETE
-- بيشيل أي فترة ما فيهاش ولا شهر معفى — اتقفلت على شهر قبل بدايتها، أو بدايتها في شهر الرجوع نفسه أو بعده
-- (مفتوحة كانت أو مقفولة). الشهور المعلّقة القديمة ما بتتلمسش، فمفيش أي أثر رجعي.
--
-- Depends on 20261216010000_open_resident_suspension.sql. Safe to run twice.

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

        -- Only periods that actually start before the return month are closed at it. A period that starts
        -- in the return month itself would break the check constraint (review_month > since_month); it is
        -- dropped below instead, because it never freed a single month.
        UPDATE public.resident_billing_status
        SET review_month = v_close_month, updated_by = v_actor, updated_at = now()
        WHERE resident_id = p_resident_id
          AND building_id = p_building_id
          AND (review_month IS NULL OR review_month > v_close_month)
          AND since_month < v_close_month;

        -- A period left with no free month at all goes: either it was closed on a month that never came
        -- after its start, or it is still open and starts on/after the return month.
        DELETE FROM public.resident_billing_status
        WHERE resident_id = p_resident_id
          AND building_id = p_building_id
          AND (review_month <= since_month OR since_month >= v_close_month);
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
