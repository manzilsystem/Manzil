-- إنشاء عقار من لوحة المنصة (مسار صاحب المنصة).
--
-- ليه دالة واحدة بدل ما الواجهة تكتب الخطوتين بنفسها:
-- public.buildings.primary_manager_id مربوط بـpublic.building_members بقيد
-- buildings_primary_manager_fk (DEFERRABLE INITIALLY DEFERRED)، يعني مبنى من غير
-- عضوية مدير أساسي مرفوض من قاعدة البيانات نفسها. لو العميل كتب المبنى وبعده
-- العضوية في طلبين، وفشل التاني، القاعدة بتفضل بمبنى يتيم لحد ما حد يصلّحه بالإيد.
-- التجميع هنا بيحصل جوه استدعاء واحد = ترانزاكشن واحد.
--
-- الصلاحية: صاحب المنصة بس (public.platform_admins عن طريق public.is_platform_admin()).
-- أي حد تاني بيترفض قبل أي كتابة.
--
-- اللي مش بيتحدد هنا: بداية المحاسبة والرصيد الافتتاحي. بيفضلوا فاضيين
-- (residents.billing_start_month = null، buildings.starting_balance = 0) لحد ما
-- صاحب المبنى يحددهم من شاشة التجهيز. كمان مفيش اشتراك افتراضي (default_subscription = 0)
-- عشان مبنى لسه ما اتظبطش ما يطلّعش مستحقات ولا تذكيرات.
--
-- الشقق بتتولد مرة واحدة من التوزيع: عدد الأدوار × عدد الشقق في الدور، بترقيم متسلسل
-- (1..N) والدور محسوب من الرقم — نفس القاعدة اللي التطبيق بيفرضها لما يضيف شقة بإيده
-- ((الدور - 1) × شقق الدور + 1). اسم المالك بيفضل فاضي لحد ما يتحط.
--
-- ROLLBACK:
--   drop function if exists public.create_building_with_manager(text, text, uuid, integer, integer);
--   alter table public.buildings drop column if exists opening_balance_confirmed_at;

create or replace function public.create_building_with_manager(
    p_name text,
    p_city text,
    p_manager_user_id uuid,
    p_floor_count integer default 0,
    p_apartments_per_floor integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_actor uuid := auth.uid();
    v_name text := btrim(coalesce(p_name, ''));
    v_city text := btrim(coalesce(p_city, ''));
    v_floor_count integer := coalesce(p_floor_count, 0);
    v_apartments_per_floor integer := coalesce(p_apartments_per_floor, 0);
    v_manager public.profiles%rowtype;
    v_building_id uuid;
    v_apartments integer := 0;
begin
    if v_actor is null or not public.is_platform_admin() then
        raise exception 'platform_admin_only' using errcode = '42501';
    end if;

    if char_length(v_name) < 2 or char_length(v_name) > 120 then
        raise exception 'invalid_building_name' using errcode = '22023';
    end if;

    if char_length(v_city) > 80 then
        raise exception 'invalid_building_city' using errcode = '22023';
    end if;

    -- نفس شكل قيد buildings_floor_layout_check: إما بدون توزيع، أو الاتنين مع بعض.
    if not (
        (v_floor_count = 0 and v_apartments_per_floor = 0)
        or (v_floor_count between 1 and 100 and v_apartments_per_floor between 1 and 100)
    ) then
        raise exception 'invalid_building_apartment_layout' using errcode = '22023';
    end if;

    if p_manager_user_id is null then
        raise exception 'manager_account_required' using errcode = '22023';
    end if;

    select * into v_manager from public.profiles where id = p_manager_user_id;
    if not found then
        raise exception 'manager_account_not_found' using errcode = 'P0002';
    end if;
    if v_manager.status <> 'active' then
        raise exception 'manager_account_inactive' using errcode = '42501';
    end if;

    -- primary_manager_role عمود مولّد ثابت ('manager')، فمش بيتكتب هنا؛
    -- القيد buildings_primary_manager_fk بيطابقه على عضوية المدير الأساسي.
    insert into public.buildings (
        name,
        city,
        manager_name,
        manager_phone,
        floor_count,
        apartments_per_floor,
        primary_manager_id
    ) values (
        v_name,
        v_city,
        btrim(coalesce(v_manager.full_name, '')),
        nullif(btrim(coalesce(v_manager.phone, '')), ''),
        v_floor_count,
        v_apartments_per_floor,
        v_manager.id
    )
    returning id into v_building_id;

    insert into public.building_members (building_id, user_id, role)
    values (v_building_id, v_manager.id, 'manager');

    if v_floor_count > 0 then
        insert into public.residents (building_id, name, apartment_number, floor, monthly_amount)
        select v_building_id,
               '',
               n::text,
               (((n - 1) / v_apartments_per_floor) + 1)::text,
               0
        from generate_series(1, v_floor_count * v_apartments_per_floor) as n;
        get diagnostics v_apartments = row_count;
    end if;

    insert into public.audit_logs (building_id, action, details, actor_id)
    values (
        v_building_id,
        'إنشاء عقار',
        format('مبنى «%s» اتعمل من لوحة المنصة بعدد %s شقة', v_name, v_apartments),
        v_actor
    );

    return jsonb_build_object(
        'ok', true,
        'building_id', v_building_id,
        'name', v_name,
        'apartments_created', v_apartments,
        'primary_manager_id', v_manager.id
    );
end;
$$;

revoke all on function public.create_building_with_manager(text, text, uuid, integer, integer) from public, anon;
grant execute on function public.create_building_with_manager(text, text, uuid, integer, integer) to authenticated;

-- «تم المرور على الرصيد الافتتاحي»: صفر مش معناه إن الرصيد اتحدد. العلامة دي بتتكتب
-- لما المدير يحفظ الإعدادات (اللي فيها خانة الرصيد)، فبند التجهيز في المنصة بيفرّق بين
-- «صفر متعمّد» و«لسه ما اتحددش». أي حد يقدر يعرف من العمود ده لو المبنى اتظبط.
alter table public.buildings
    add column if not exists opening_balance_confirmed_at timestamptz;

comment on column public.buildings.opening_balance_confirmed_at is
'لما المدير يحفظ الإعدادات (فيها خانة الرصيد الافتتاحي) بنسجّل الوقت هنا. null = لسه ما اتحددش، والقيمة نفسها مش شرط تكون أكبر من صفر.';

-- سجل التدقيق الموثوق كان بيغطي تعديل المبنى بس (AFTER UPDATE)، فمبنى بيتعمل لأول مرة
-- كان بيوصل لسجل audit_logs (اللي نصه بيتكوّن في المتصفح) من غير أي صف في
-- public.security_audit. إنشاء عقار حدث زي تعديله بالظبط، فالتريجر بقى يغطي INSERT كمان.
--
-- ROLLBACK (لهذا الجزء):
--   drop trigger if exists security_audit_buildings on public.buildings;
--   create trigger security_audit_buildings after update on public.buildings
--   for each row execute function private.log_security_audit();

drop trigger if exists security_audit_buildings on public.buildings;
create trigger security_audit_buildings
after insert or update on public.buildings
for each row execute function private.log_security_audit();
