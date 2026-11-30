-- Snapshot save load test. STAGING ONLY. Needs a staging building id and one of its manager user ids
-- (replace b and uid below). Every statement runs inside one DO block that ends with RAISE EXCEPTION,
-- so nothing is kept: the timings are returned in the error text. Run through the Management API
-- database/query endpoint or the SQL editor of the staging project.
DO $$
DECLARE
  b uuid := 'e47ff9dd-a2c9-4463-a437-2c1a05d3aba4';
  uid text := 'e1a62cfd-0f15-4667-8730-dd89221c880b';
  months text[] := ARRAY['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  v bigint; res jsonb; payload jsonb; t0 timestamptz; out text := '';
  cfg record; ids uuid[]; r_ids uuid[]; nres int; nmonths int; i int;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',uid,'role','authenticated')::text, true);
  SELECT state_version INTO v FROM buildings WHERE id=b;
  FOR cfg IN SELECT * FROM (VALUES (60,12),(60,60),(120,60),(240,60)) AS c(nres,nmonths) LOOP
    nres := cfg.nres; nmonths := cfg.nmonths;
    DELETE FROM receipts WHERE building_id=b; DELETE FROM income WHERE building_id=b; DELETE FROM expenses WHERE building_id=b; DELETE FROM resident_adjustments WHERE building_id=b; DELETE FROM resident_subscription_rates WHERE building_id=b; DELETE FROM residents WHERE building_id=b;
    SELECT array_agg(gen_random_uuid()) INTO r_ids FROM generate_series(1,nres);
    payload := jsonb_build_object(
      'building', jsonb_build_object('name','LT','manager_name','LT','default_subscription',150,'starting_balance',0,'current_theme','dark','subscription_due_day',1,'subscription_grace_days',5,'payment_allocation_policy','oldest_first'),
      'residents', (SELECT jsonb_agg(jsonb_build_object('id',r_ids[g],'name','ساكن '||g,'apartment_number',g::text,'monthly_amount',150,'created_at','2021-01-01T00:00:00Z')) FROM generate_series(1,nres) g),
      'income', (SELECT jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'resident_id',r_ids[g],'amount',150,'month',months[1+((m-1)%12)]||' '||(2021+((m-1)/12)),'payment_method','cash','cash_account_code','main','purpose_code','subscription','paid_at',(timestamp '2021-01-05' + (m||' month')::interval)::text||'+00')) FROM generate_series(1,nres) g, generate_series(1,nmonths) m),
      'expenses', (SELECT jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'title','مصروف '||m,'amount',200,'category','نظافة','month',months[1+((m-1)%12)]||' '||(2021+((m-1)/12)),'cash_account_code','main','spent_at',(timestamp '2021-01-10' + (m||' month')::interval)::text||'+00')) FROM generate_series(1,nmonths) m),
      'notices','[]'::jsonb, 'audit_logs','[]'::jsonb, 'subscription_rates','[]'::jsonb, 'resident_adjustments','[]'::jsonb);
    t0 := clock_timestamp();
    res := public.persist_building_snapshot(b, v, gen_random_uuid(), payload);
    out := out || format('%s apts x %s months: income=%s payload=%s KiB first_save=%s ms ok=%s | ', nres, nmonths, nres*nmonths, round(octet_length(payload::text)/1024.0), round(extract(epoch from clock_timestamp()-t0)*1000), res->>'ok');
    IF COALESCE((res->>'ok')::boolean,false) IS NOT TRUE THEN RAISE EXCEPTION 'first save not ok: %', res; END IF;
    v := (res->>'version')::bigint;
    -- second save, identical payload (steady-state resave)
    t0 := clock_timestamp();
    res := public.persist_building_snapshot(b, v, gen_random_uuid(), payload);
    out := out || format('resave=%s ms ok=%s%s', round(extract(epoch from clock_timestamp()-t0)*1000), res->>'ok', E'\n');
    IF COALESCE((res->>'ok')::boolean,false) IS NOT TRUE THEN RAISE EXCEPTION 'resave not ok: %', res; END IF;
    v := (res->>'version')::bigint;
  END LOOP;
  RAISE EXCEPTION 'LOADTEST_RESULT:%', E'\n'||out;
END $$;
