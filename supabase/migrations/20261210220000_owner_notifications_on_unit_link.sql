-- إشعارات المالك على كل شقق الحساب: تعويض الدفعات القديمة عند ربط الشقة
--
-- ١) الدفعات اللي اتسجلت قبل ما الشقة تتربط بحساب مالهاش إشعار، لأن تريجر
--    الدفعة بيقف لو الشقة من غير user_id. الفانكشن دي بتشتغل لما user_id
--    بيتحدد للشقة، وبتعيد بناء إشعارات كل دفعاتها من نفس فانكشن التزامن
--    (نفس النص، نفس dedupe_key)، فمفيش إشعار بيتكرر.
-- ٢) الإشعارات المعوّضة تاريخية: بتتسجل مقروءة عشان تظهر في «إشعارات سابقة»
--    ومتبعتش بوش لدفعة قديمة. عشان كده البوش بقى بيتخطى أي إشعار مقروء.
-- ٣) إشعارات الدفع القديمة اللي اتسجلت قبل هجرة اسم الشقة بتاخد اسمها هنا.

CREATE OR REPLACE FUNCTION private.notify_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_secret text;
begin
    if new.read_at is not null then
        return new;
    end if;
    if new.read_at is not null then
        return new;
    end if;
  begin
    select decrypted_secret into v_secret
    from vault.decrypted_secrets
    where name = 'push_webhook_secret'
    limit 1;

    if v_secret is null or v_secret = '' then
      return new;
    end if;

    perform net.http_post(
      url := 'https://musvcrkljccubwbcrtjs.supabase.co/functions/v1/send-push',
      body := jsonb_build_object(
        'type', 'INSERT',
        'table', 'notifications',
        'record', jsonb_build_object(
          'id', new.id,
          'building_id', new.building_id,
          'target_user_id', new.target_user_id,
          'title', new.title,
          'body', new.body,
          'action_path', new.action_path
        )
      ),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
      timeout_milliseconds := 3000
    );
  exception when others then
    null;
  end;
  return new;
end;
$function$;

create or replace function private.backfill_owner_notifications_on_unit_link()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_payment record;
    v_reference text;
    v_dedupe_key text;
begin
    if new.user_id is null then
        return new;
    end if;

    for v_payment in
        select payment.id, payment.notes
        from public.income payment
        where payment.building_id = new.building_id
          and payment.resident_id = new.id
        order by payment.paid_at, payment.id
    loop
        -- فانكشن التزامن نفسها اللي بيستخدمها مسار الإدخال، فالاسم والنص متطابقين.
        perform sync_owner_income_notification(
            new.building_id,
            new.id,
            v_payment.id,
            v_payment.notes,
            true
        );

        v_reference := substring(
            coalesce(v_payment.notes, '')
            from '^دفعة موزعة ([A-F0-9]{12}) [(][0-9]+/[0-9]+[)]'
        );
        v_dedupe_key := case
            when v_reference is not null then 'income-batch:' || v_reference
            else 'income:' || v_payment.id::text
        end;

        update public.notifications
        set read_at = coalesce(read_at, now())
        where building_id = new.building_id
          and target_resident_id = new.id
          and dedupe_key = v_dedupe_key;
    end loop;

    return new;
exception
    -- تعويض الإشعارات مايوقفش ربط الشقة: لو حصل خطأ هنا، الربط بيكمل والإشعارات تتعوّض بعدين.
    when others then
        raise warning 'owner notification backfill skipped for resident %: %', new.id, sqlerrm;
        return new;
end;
$function$;

revoke all on function private.backfill_owner_notifications_on_unit_link()
    from public, anon, authenticated, service_role;

drop trigger if exists residents_backfill_owner_notifications on public.residents;
create trigger residents_backfill_owner_notifications
    after update of user_id on public.residents
    for each row
    when (new.user_id is not null and new.user_id is distinct from old.user_id)
    execute function private.backfill_owner_notifications_on_unit_link();

do $do$
declare
    v_rows integer;
begin
    alter table public.notifications disable trigger protect_notification_fields;

    update public.notifications notification
    set body = regexp_replace(
            notification.body,
            '\.$',
            ' · شقة ' || resident.apartment_number || '.'
        ),
        updated_at = now()
    from public.residents resident
    where notification.kind = 'payment'
      and notification.target_resident_id = resident.id
      and notification.body not like '%شقة%'
      and resident.apartment_number is not null
      and notification.body like '%.';

    get diagnostics v_rows = row_count;

    alter table public.notifications enable trigger protect_notification_fields;

    raise notice 'labeled % owner payment notifications', v_rows;
end;
$do$;
