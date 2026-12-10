-- إشعارات المالك بقت بتقول الشقة: مالك عنده أكتر من شقة بقى حقيقة، والإشعار الواحد
-- بيفضل لشقة واحدة (target_resident_id)، بس النص اللي بيظهر على الموبايل كان بيقول
-- «تم تسجيل تحصيل بقيمة … عن شهر …» من غير شقة — فمش عارف على أنهي شقة.
--
-- التغيير نصي بحت: نفس التريجر ونفس الصف ونفس الـdedupe_key ونفس action_path.
-- الرقم المخزّن في النص لاتيني (زي المبلغ) والواجهة بتحوّله لأرقام عربية زي باقي النصوص.

create or replace function private.sync_owner_income_notification(
    p_building_id uuid,
    p_resident_id uuid,
    p_income_id uuid,
    p_notes text,
    p_create boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_reference text;
    v_dedupe_key text;
    v_user_id uuid;
    v_apartment text;
    v_total_amount numeric(12,2);
    v_months text;
    v_allocation_count integer;
    v_title text;
    v_body text;
begin
    v_reference := substring(
        coalesce(p_notes, '')
        from '^دفعة موزعة ([A-F0-9]{12}) [(][0-9]+/[0-9]+[)]'
    );

    if v_reference is not null then
        v_dedupe_key := 'income-batch:' || v_reference;
        select coalesce(sum(payment.amount), 0),
               string_agg(distinct payment.month, '، ' order by payment.month),
               count(*)::integer
        into v_total_amount, v_months, v_allocation_count
        from public.income payment
        where payment.building_id = p_building_id
          and payment.resident_id = p_resident_id
          and payment.notes like 'دفعة موزعة ' || v_reference || ' (%';
    else
        v_dedupe_key := 'income:' || p_income_id::text;
        select payment.amount, payment.month, 1
        into v_total_amount, v_months, v_allocation_count
        from public.income payment
        where payment.id = p_income_id
          and payment.building_id = p_building_id
          and payment.resident_id = p_resident_id;
    end if;

    if coalesce(v_allocation_count, 0) = 0 then
        delete from public.notifications
        where building_id = p_building_id
          and target_resident_id = p_resident_id
          and dedupe_key = v_dedupe_key;
        return;
    end if;

    select resident.user_id, resident.apartment_number
    into v_user_id, v_apartment
    from public.residents resident
    where resident.id = p_resident_id
      and resident.building_id = p_building_id;

    if v_user_id is null then
        delete from public.notifications
        where building_id = p_building_id
          and target_resident_id = p_resident_id
          and dedupe_key = v_dedupe_key;
        return;
    end if;

    v_title := case when v_allocation_count > 1
        then 'تم تسجيل دفعة مقدمة' else 'تم تسجيل تحصيل' end;
    v_body := case
        when v_allocation_count > 1
            then format('تم تسجيل دفعة بقيمة %s ج.م وتوزيعها على الفترات: %s · شقة %s.', v_total_amount, v_months, coalesce(v_apartment, '—'))
        else format('تم تسجيل تحصيل بقيمة %s ج.م عن شهر %s · شقة %s.', v_total_amount, v_months, coalesce(v_apartment, '—'))
    end;

    if p_create then
        insert into public.notifications (
            building_id, target_user_id, target_resident_id, kind, dedupe_key,
            title, body, severity, action_path, created_by
        )
        values (
            p_building_id, v_user_id, p_resident_id, 'payment', v_dedupe_key,
            v_title, v_body, 'success', '#ownerPaymentHistoryTitle', auth.uid()
        )
        on conflict (building_id, target_scope, dedupe_key)
        do update set
            title = excluded.title,
            body = excluded.body,
            severity = excluded.severity,
            updated_at = now();
    else
        -- تحديث بس. مفيش INSERT هنا: التعديل مايعلنش دفعة.
        update public.notifications
        set title = v_title,
            body = v_body,
            severity = 'success',
            updated_at = now()
        where building_id = p_building_id
          and target_resident_id = p_resident_id
          and dedupe_key = v_dedupe_key;
    end if;
end;
$function$;

revoke all on function private.sync_owner_income_notification(uuid, uuid, uuid, text, boolean)
    from public, anon, authenticated, service_role;
