-- تفضيلات الإشعارات لكل عمارة: المدير يقدر يقفل نوع إشعار أو يفتحه.
--
-- القفل بيحصل قبل الإدراج نفسه (BEFORE INSERT على notifications) مش في الواجهة،
-- عشان النوع المقفول ما يتكتبش صف أصلاً، وبالتالي ما يطلعش push وما يعدّش في العدّاد.
-- الافتراضي مفتوح دايمًا لو مفيش صف: سلوك الملاك الحالي ما بيتغيرش غير لما المدير يختار.

create table if not exists public.notification_preferences (
    building_id uuid not null references public.buildings(id) on delete cascade,
    kind text not null,
    enabled boolean not null default true,
    updated_at timestamptz not null default now(),
    updated_by uuid,
    primary key (building_id, kind)
);

comment on table public.notification_preferences is
    'تفضيلات الإشعارات: صف لكل (عمارة، نوع). غياب الصف = النوع مفتوح.';

alter table public.notification_preferences enable row level security;

drop policy if exists notification_preferences_manager_read on public.notification_preferences;
create policy notification_preferences_manager_read on public.notification_preferences
    for select to authenticated
    using (private.is_building_manager(building_id));

drop policy if exists notification_preferences_manager_write on public.notification_preferences;
create policy notification_preferences_manager_write on public.notification_preferences
    for insert to authenticated
    with check (private.is_building_manager(building_id));

drop policy if exists notification_preferences_manager_update on public.notification_preferences;
create policy notification_preferences_manager_update on public.notification_preferences
    for update to authenticated
    using (private.is_building_manager(building_id))
    with check (private.is_building_manager(building_id));

revoke all on public.notification_preferences from public, anon;
grant select, insert, update on public.notification_preferences to authenticated;

-- النوع مفتوح إلا لو فيه صف مقفول.
create or replace function private.notification_enabled(p_building_id uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $function$
    select coalesce(
        (select pref.enabled
           from public.notification_preferences pref
          where pref.building_id = p_building_id
            and pref.kind = p_kind),
        true
    );
$function$;

revoke all on function private.notification_enabled(uuid, text) from public, anon;
grant execute on function private.notification_enabled(uuid, text) to authenticated, service_role;

-- BEFORE INSERT: إرجاع NULL بيمنع الصف بهدوء، ومفيش push ولا عدّاد بيتأثر.
create or replace function private.notifications_respect_preferences()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
    if not private.notification_enabled(new.building_id, new.kind) then
        return null;
    end if;
    return new;
end;
$function$;

revoke all on function private.notifications_respect_preferences() from public, anon;

drop trigger if exists notifications_respect_preferences on public.notifications;
create trigger notifications_respect_preferences
    before insert on public.notifications
    for each row execute function private.notifications_respect_preferences();
