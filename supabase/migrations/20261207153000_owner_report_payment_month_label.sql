-- إصلاح عرض الشهر في إشعار المدير عند بلاغ دفعة جديد.
-- المشكلة: الرسالة كانت بتطبع الشهر المخزّن YYYY-MM زي ما هو («2026-12»).
-- الحل: نفس تنسيق باقي التطبيق — اسم الشهر بالعربي + السنة («ديسمبر 2026»).
-- مفيش أي تغيير في السلوك أو الأعمدة: الدالة نفسها بإعادة تعريف (CREATE OR REPLACE) فقط.
--
-- ROLLBACK: إعادة تعريف الدالة بالنسخة السابقة (نفس التوقيع، والسطر القديم):
--   || coalesce(' عن ' || nullif(trim(p_month), ''), '') || '. راجع البلاغ واقبله أو ارفضه.',
--   بدون المتغيّر v_month_label وبدون بلوك تحويل الشهر.

CREATE OR REPLACE FUNCTION public.owner_report_payment(p_building_id uuid, p_resident_id uuid, p_amount numeric, p_month text, p_method text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_photo_path text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_resident public.residents;
  v_key text;
  v_id uuid;
  v_pending int;
  v_month_label text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_resident
  from public.residents
  where id = p_resident_id and building_id = p_building_id;

  if v_resident.id is null or v_resident.user_id is distinct from v_uid then
    raise exception 'not_owner' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;

  -- المبلغ منزلتين عشريتين بالظبط: الجنيه مش بيقبل كسور تالتة.
  if round(p_amount, 2) <> p_amount then
    raise exception 'invalid_amount_precision' using errcode = '22023';
  end if;

  -- صورة البلاغ لازم تكون تحت مسار العمارة نفسها.
  if p_photo_path is not null and trim(p_photo_path) <> ''
     and trim(p_photo_path) not like (p_building_id::text || '/%') then
    raise exception 'invalid_photo_path' using errcode = '22023';
  end if;

  -- الشهر اختياري، لكن لو جه لازم يكون YYYY-MM.
  if p_month is not null and trim(p_month) <> '' and trim(p_month) !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'invalid_month' using errcode = '22023';
  end if;

  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'note_too_long' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.building_members
    where building_id = p_building_id and role = 'manager'
  ) then
    raise exception 'no_manager' using errcode = '42501';
  end if;

  -- قفل على الشقة: يمنع TOCTOU بين العدّ والكتابة لو مالك ضغط مرتين بسرعة.
  perform pg_advisory_xact_lock(hashtext('owner_payment_reports:' || p_resident_id::text));

  v_key := 'owner_payment:' || p_resident_id::text || ':' || coalesce(nullif(trim(p_month), ''), '') || ':'
           || to_char(p_amount, 'FM999999990.00') || ':'
           || to_char((now() at time zone 'Africa/Cairo'), 'YYYY-MM-DD');

  -- الكاب على المعلّق (٣) بيتحسب **بعد** معرفة إن ده بلاغ جديد مش تكرار:
  -- مالك عنده ٣ معلّقة وبيبلّغ عن واحد منهم تاني لازم يتحدّث صفه، مش يترفض.
  select count(*) into v_pending
  from public.owner_payment_reports
  where resident_id = p_resident_id and status = 'pending' and dedupe_key <> v_key;
  if v_pending >= 3 then
    raise exception 'too_many_pending' using errcode = '22023';
  end if;

  insert into public.owner_payment_reports
    (building_id, resident_id, month, amount, method, note, photo_path, dedupe_key, reported_by)
  values
    (p_building_id, p_resident_id, nullif(trim(p_month), ''), p_amount, p_method, p_note, p_photo_path, v_key, v_uid)
  on conflict (building_id, dedupe_key) where status = 'pending'
    -- بلاغ معلّق مكرر: بنحدّث الملاحظة/الصورة لو اتغيّرت، فالمدير يشوف آخر حاجة المالك كتبها.
    do update set updated_at = now(),
                  note = coalesce(excluded.note, public.owner_payment_reports.note),
                  photo_path = coalesce(excluded.photo_path, public.owner_payment_reports.photo_path)
  returning id into v_id;

  -- الشهر مخزّن YYYY-MM؛ إشعار المدير يقول «ديسمبر 2026» زي باقي التطبيق.
  v_month_label := nullif(trim(coalesce(p_month, '')), '');
  if v_month_label ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    v_month_label := (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])
      [substring(v_month_label from 6 for 2)::int] || ' ' || substring(v_month_label from 1 for 4);
  end if;

  -- إشعار **لكل** مديري العمارة، ومفتاحه فيه معرّف البلاغ فبلاغ جديد = إشعار جديد.
  -- target_scope عمود مُولَّد (COALESCE(target_user_id, zeros)) فمينفعش يتكتب.
  insert into public.notifications
    (building_id, target_user_id, target_resident_id, kind, dedupe_key, title, body, severity, action_path, created_by)
  select
    p_building_id,
    bm.user_id,
    p_resident_id,
    'payment',
    v_key || ':' || v_id::text,
    'بلاغ دفعة من مالك',
    'شقة ' || coalesce(v_resident.apartment_number, '—') || ' — ' || coalesce(v_resident.name, '')
      || ' أبلغ عن دفعة ' || to_char(p_amount, 'FM999999990.00') || ' ج.م'
      || coalesce(' عن ' || v_month_label, '') || '. راجع البلاغ واقبله أو ارفضه.',
    'info',
    '/?tab=reports&report=arrears',
    v_uid
  from public.building_members bm
  where bm.building_id = p_building_id and bm.role = 'manager'
  on conflict (building_id, target_scope, dedupe_key) do update set updated_at = now();

  return v_id;
end;
$function$
