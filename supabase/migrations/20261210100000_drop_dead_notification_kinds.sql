-- نوعين في قيد notifications مفيش أي منتج بيكتبهم: unpaid و partial.
--
-- المتأخرات بيغطيها collection_due (تذكير واحد مجمّع بيفتح قايمة التذكيرات)،
-- والمدفوع الجزئي بيتحسب من التحصيلات نفسها ومش إشعار. وجود النوعين في القيد
-- تضليل: أي حد يقرا القيد يفتكر إن فيه إشعارات بتطلع بيهم، وده مش صحيح.
--
-- عدّ الإنتاج قبل الهجرة: صفر صف بالنوعين (payment 9 · expense 4 · announcement 2 ·
-- collection_due 1)، فمفيش أي صف بيتأثر.
-- ROLLBACK: إعادة القيد بالنسخة القديمة:
--   check (kind in ('unpaid','partial','payment','expense','collection_due','backup_stale','announcement','review_needed'))

do $kinds$
declare
    v_constraint text;
begin
    -- أي قيد CHECK على notifications بيمنع unpaid/partial، مهما كان اسمه.
    for v_constraint in
        select con.conname
        from pg_constraint con
        where con.conrelid = 'public.notifications'::regclass
          and con.contype = 'c'
          and pg_get_constraintdef(con.oid) like '%unpaid%'
          and pg_get_constraintdef(con.oid) like '%kind%'
    loop
        execute format('alter table public.notifications drop constraint %I', v_constraint);
        raise notice 'notifications: dropped kind constraint %', v_constraint;
    end loop;
end
$kinds$;

alter table public.notifications
    add constraint notifications_kind_check
    check (kind in ('payment', 'expense', 'collection_due', 'backup_stale', 'announcement', 'review_needed'));
