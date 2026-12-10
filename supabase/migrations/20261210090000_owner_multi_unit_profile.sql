-- مالك واحد بأكتر من شقة: بروفايل واحد (رقم واحد = دخول واحد)، وأكتر من صف في residents.
--
-- القيد اللي كان بيرفض تسجيل نفس الرقم على شقة تانية: residents.user_id كان UNIQUE،
-- فالحساب الواحد ما يقدرش يتربط غير بشقة واحدة. القيد ده بيتشال هنا.
--
-- اللي **مش** بيتشال: profiles_phone_unique_idx (رقم واحد = بروفايل واحد). ده اللي
-- بيضمن إن المالك بيدخل مرة واحدة برقمه، ولو اتشال بقى الرقم الواحد يفتح أكتر من حساب.
--
-- الحسابات بتفضل منفصلة تمامًا: كل شقة صف مستقل في residents، والاشتراك والمستحقات
-- والإيصالات والمتأخرات وبلاغات الدفع كلها مربوطة بـ resident_id مش بحساب المالك.
-- فمفيش أي دمج في الأرصدة أو التقارير أو الكشوف.
--
-- الـRLS والـRPCs كلها بتسأل على مستوى الصف (user_id = auth.uid() أو owns_resident)،
-- فمفيش سياسة محتاجة تعديل: المالك بيشوف صفوف شققه بس، وأي حساب تاني مش بيشوف حاجة.

do $multi_unit$
declare
    v_constraint text;
    v_index text;
begin
    -- أي قيد UNIQUE على residents(user_id) لوحده، مهما كان اسمه.
    for v_constraint in
        select con.conname
        from pg_constraint con
        join pg_class rel on rel.oid = con.conrelid
        join pg_namespace ns on ns.oid = rel.relnamespace
        where ns.nspname = 'public'
          and rel.relname = 'residents'
          and con.contype = 'u'
          and (
              select array_agg(att.attname::text order by att.attname)
              from pg_attribute att
              where att.attrelid = rel.oid
                and att.attnum = any (con.conkey)
          ) = array['user_id']::text[]
    loop
        execute format('alter table public.residents drop constraint %I', v_constraint);
        raise notice 'residents: dropped unique constraint %', v_constraint;
    end loop;

    -- ونفس المعنى لو كان فهرس UNIQUE من غير قيد.
    for v_index in
        select idx.indexrelid::regclass::text
        from pg_index idx
        where idx.indrelid = 'public.residents'::regclass
          and idx.indisunique
          and not idx.indisprimary
          and idx.indpred is null
          and idx.indexprs is null
          and (
              select array_agg(att.attname::text order by att.attname)
              from pg_attribute att
              where att.attrelid = idx.indrelid
                and att.attnum = any (idx.indkey)
          ) = array['user_id']::text[]
    loop
        execute format('drop index %s', v_index);
        raise notice 'residents: dropped unique index %', v_index;
    end loop;
end
$multi_unit$;

comment on column public.residents.user_id is
    'حساب المالك المرتبط بالشقة. مش unique: مالك واحد (بروفايل واحد) يقدر يملك أكتر من شقة، وكل شقة حسابها المالي مستقل.';

-- المالك بيقرأ شققه بـ user_id = auth.uid(): الفهرس القديم residents_user_idx كفاية،
-- وبنضيف البحث المركّب اللي بوابة المالك بتستخدمه (شقق الحساب داخل المبنى الحالي).
create index if not exists residents_user_building_idx
    on public.residents (user_id, building_id)
    where user_id is not null;
