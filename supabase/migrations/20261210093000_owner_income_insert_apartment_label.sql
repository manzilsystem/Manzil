-- إشعار التحصيل اللي بيتكتب وقت تسجيل الدفعة كان لسه من غير رقم الشقة.
--
-- 20261210091000 عدّلت private.sync_owner_income_notification — وده مسار التعديل بس.
-- مسار الإدخال (اللي بيشتغل لما المدير يسجّل تحصيل، وده اللي بيوصل للمالك أول مرة)
-- بيمشي على تريجر private.notify_owner_on_income_insert، ونصه فضل زي ما هو:
-- «تم تسجيل تحصيل بقيمة … ج.م عن شهر …». يعني مالك عنده أكتر من شقة كان بياخد
-- إشعار من غير ما يعرف على أنهي شقة، ومسار التعديل كان بيقول الشقة — تناقض.
--
-- التغيير هنا نصي بحت في نفس الدالة: نفس الصف، نفس الـdedupe_key، نفس العنوان،
-- ونفس صيغة مسار التعديل بالحرف: ' · شقة <رقم>.' قبل النقطة.
-- ROLLBACK: supabase/migrations/20261103110732_fix_owner_payment_notification_generated_scope.sql

CREATE OR REPLACE FUNCTION private.notify_owner_on_income_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $function$
DECLARE
    v_user_id uuid;
    v_apartment text;
    v_payment_reference text;
    v_dedupe_key text;
    v_title text;
    v_body text;
    v_total_amount numeric(12,2);
    v_months text;
    v_allocation_count integer;
BEGIN
    IF auth.uid() IS NULL OR NOT private.is_building_manager(NEW.building_id) THEN
        RETURN NEW;
    END IF;

    SELECT resident.user_id, resident.apartment_number
    INTO v_user_id, v_apartment
    FROM public.residents resident
    WHERE resident.id = NEW.resident_id
      AND resident.building_id = NEW.building_id;

    IF v_user_id IS NULL THEN
        RETURN NEW;
    END IF;

    v_payment_reference := substring(
        COALESCE(NEW.notes, '')
        FROM '^دفعة موزعة ([A-F0-9]{12}) [(][0-9]+/[0-9]+[)]'
    );

    IF v_payment_reference IS NOT NULL THEN
        SELECT
            COALESCE(sum(payment.amount), 0),
            string_agg(DISTINCT payment.month, '، ' ORDER BY payment.month),
            count(*)::integer
        INTO v_total_amount, v_months, v_allocation_count
        FROM public.income payment
        WHERE payment.resident_id = NEW.resident_id
          AND payment.notes LIKE 'دفعة موزعة ' || v_payment_reference || ' (%';

        v_dedupe_key := 'income-batch:' || v_payment_reference;
        v_title := CASE WHEN v_allocation_count > 1 THEN 'تم تسجيل دفعة مقدمة' ELSE 'تم تسجيل تحصيل' END;
        v_body := CASE
            WHEN v_allocation_count > 1
                THEN format('تم تسجيل دفعة بقيمة %s ج.م وتوزيعها على الفترات: %s · شقة %s.', v_total_amount, v_months, coalesce(v_apartment, '—'))
            ELSE format('تم تسجيل تحصيل بقيمة %s ج.م عن شهر %s · شقة %s.', v_total_amount, v_months, coalesce(v_apartment, '—'))
        END;
    ELSE
        v_dedupe_key := 'income:' || NEW.id::text;
        v_title := 'تم تسجيل تحصيل';
        v_total_amount := NEW.amount;
        v_months := NEW.month;
        v_body := format('تم تسجيل تحصيل بقيمة %s ج.م عن شهر %s · شقة %s.', v_total_amount, v_months, coalesce(v_apartment, '—'));
    END IF;

    INSERT INTO public.notifications (
        building_id, target_user_id, target_resident_id,
        kind, dedupe_key, title, body, severity, action_path, created_by
    )
    VALUES (
        NEW.building_id, v_user_id, NEW.resident_id,
        'payment', v_dedupe_key, v_title, v_body, 'success',
        '#ownerPaymentHistoryTitle', auth.uid()
    )
    ON CONFLICT (building_id, target_scope, dedupe_key)
    DO UPDATE SET
        title = EXCLUDED.title,
        body = EXCLUDED.body,
        severity = EXCLUDED.severity,
        read_at = NULL,
        updated_at = now();

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.notify_owner_on_income_insert()
FROM PUBLIC, anon, authenticated, service_role;
