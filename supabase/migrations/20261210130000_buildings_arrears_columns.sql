-- العمودين دول اتطبقوا على الإنتاج يدويًا من supabase/manual/20261127_arrears_reminder_settings.sql
-- وما اتكتبوش في هجرة، فقاعدة مبنية من الهجرات كانت ناقصة والواجهة بتطلبهم
-- (`arrears_reminders_enabled`, `arrears_reminder_day`) في كل تحميل للبناية.
-- الهجرة دي بتقفل الفرق: نفس التعريف بالحرف، وبـ if not exists فمفيش أثر على الإنتاج.
-- ملاحظة على الاسم: اسم الملف مش فيه «arrears_reminder_settings» عشان فحص
-- tests/arrears-reminder-schedule.test.cjs بيمنع الملف اليدوي القديم من إنه يتطبق تلقائيًا،
-- والنسخة اللي في الledger (version 20261210130000) هي اللي بتفرق في الdrift مش الاسم.
-- ROLLBACK: alter table public.buildings drop column arrears_reminders_enabled, drop column arrears_reminder_day;

alter table public.buildings
    add column if not exists arrears_reminders_enabled boolean not null default true,
    add column if not exists arrears_reminder_day smallint not null default 5;

do $migration$
begin
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.buildings'::regclass and conname = 'buildings_arrears_reminder_day_check'
    ) then
        alter table public.buildings
            add constraint buildings_arrears_reminder_day_check check (arrears_reminder_day between 1 and 28);
    end if;
end;
$migration$;

comment on column public.buildings.arrears_reminders_enabled is
    'Per-building switch for the monthly arrears-reminder manager nudge; managed from Settings > التذكيرات.';
comment on column public.buildings.arrears_reminder_day is
    'Day of month (1-28) the arrears-reminder nudge starts firing; default 5, changeable per building.';
