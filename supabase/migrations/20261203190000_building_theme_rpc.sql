-- Manager theme preference without touching the building snapshot.
-- The quick theme button used to save the whole building state, so a device with a stale
-- state_version got the "data changed on another device" dialog and the theme bounced back.
-- This RPC writes only buildings.current_theme and leaves state_version alone.
-- The accepted values match the buildings_current_theme_check constraint, so nothing the
-- function accepts can be rejected by the column. (turquoise exists only on profiles.)
-- The owner portal keeps its own path: set_my_theme writes the caller's profiles row and is
-- scoped by auth.uid(), so a manager who opens the owner portal can only change their own
-- preference, never the owner's account.

create or replace function public.set_building_theme(p_building_id uuid, p_theme text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is null then
        raise exception 'not_authenticated' using errcode = '28000';
    end if;
    if p_theme is null
       or p_theme not in ('dark', 'light', 'emerald', 'ocean', 'sand') then
        raise exception 'invalid_theme' using errcode = '22023';
    end if;
    if not exists (
        select 1 from public.building_members
        where building_id = p_building_id
          and user_id = auth.uid()
          and role = 'manager'
    ) then
        raise exception 'not_allowed' using errcode = '42501';
    end if;
    update public.buildings
       set current_theme = p_theme
     where id = p_building_id;
end;
$$;

revoke all on function public.set_building_theme(uuid, text) from public, anon;
grant execute on function public.set_building_theme(uuid, text) to authenticated;
