-- جهّز بيانات صفحة الحسابات في لوحة صاحب المنصة للحقول اللي لسه مش معروضة:
-- الإيميل والحالة (موجودين أصلاً في public.profiles) وآخر دخول (مش موجود في أي
-- مكان مقروء من الـAPI: بيتسجل في auth.users.last_sign_in_at).
--
-- الرؤية لصاحب المنصة بس: الدالة security definer وبتتحقق من is_platform_admin()
-- جوه الاستعلام نفسه، فمفيش صف واحد بيرجع لحد تاني حتى لو نادى الدالة.
-- الواجهة بتقرا القيم دي وتخزّنها على صف الحساب، ومش بتعرضها لحد ما محمد يوافق.

create or replace function public.platform_account_last_sign_in()
returns table (user_id uuid, last_sign_in_at timestamptz)
language sql
stable
security definer
set search_path = pg_catalog, auth, public
as $$
    select u.id, u.last_sign_in_at
    from auth.users u
    where public.is_platform_admin()
$$;

revoke all on function public.platform_account_last_sign_in() from public, anon;
grant execute on function public.platform_account_last_sign_in() to authenticated;

-- توثيق الفرق بين السجلين، عشان أي حد يقرا الجدولين يعرف مين فيهم الموثوق.
comment on table public.audit_logs is
'سجل نشاط بشري القراءة: النص العربي (action + details) بيتكوّن في المتصفح وبيوصل جوه payload الـmutation، والداتابيز بتخزنه من private.persist_building_snapshot. ده اللي بيتعرض في «سجل النشاط» جوه التطبيق. نصه جاي من العميل، فمش دليل جنائي — للحقيقة استخدم public.security_audit.';

comment on table public.security_audit is
'سجل تدقيق موثوق: بيتكتب بـtriggers على الجداول الحساسة (residents, receipts, buildings, profiles, building_members, building_mutations, cash_transfers, owner_payment_reports, platform_admins) وفيه before/after وIP وuser-agent وsession. هو المصدر لأي سؤال «مين عمل إيه ومن فين».';
