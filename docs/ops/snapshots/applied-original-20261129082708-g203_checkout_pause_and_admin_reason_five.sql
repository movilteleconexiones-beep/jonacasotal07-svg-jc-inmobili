SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
IF (SELECT production_enabled AND activation_mode='VERIFIED_PAYMENT' FROM public.billing_activation_settings WHERE id=true) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Unexpected payment settings'; END IF;
IF EXISTS(SELECT 1 FROM public.payment_orders WHERE environment='production' AND (status='PENDING' OR (status='APPROVED' AND fulfillment_status IS DISTINCT FROM 'APPLIED'))) THEN RAISE EXCEPTION 'Payment in flight'; END IF;
IF md5(pg_get_functiondef('public.billing_create_order(uuid,uuid,text,uuid)'::regprocedure))<>'4d3fb02679cb22768ffddb0e7b80510a' OR md5(pg_get_functiondef('public.billing_admin_action(uuid,text,text,uuid)'::regprocedure))<>'5cc08114955567f7f3c6cc61cb851f0e' OR md5(pg_get_functiondef('public.process_verified_payment_event(text,text,bigint,text,text,text,text,text)'::regprocedure))<>'2511bb5c37559d4d10ebdb02cff57e88' THEN RAISE EXCEPTION 'Unexpected baseline'; END IF;
PERFORM set_config('qa.release_acl',(SELECT md5(string_agg(oid::text||':'||coalesce(proacl::text,'')||':'||coalesce(proconfig::text,''),',' ORDER BY oid)) FROM pg_proc WHERE oid IN ('public.billing_create_order(uuid,uuid,text,uuid)'::regprocedure,'public.billing_admin_action(uuid,text,text,uuid)'::regprocedure)),true);
PERFORM set_config('qa.release_orders',(SELECT md5(coalesce(string_agg(md5(to_jsonb(p)::text),',' ORDER BY p.id),'')) FROM public.payment_orders p),true);
PERFORM set_config('qa.release_subscriptions',(SELECT md5(coalesce(string_agg(md5(to_jsonb(s)::text),',' ORDER BY s.id),'')) FROM public.subscriptions s),true);
END $pre$;
-- G203: separate emergency checkout pause from verified-event fulfillment.
-- Default false preserves current behavior. No grants or payment data changes.
ALTER TABLE public.billing_activation_settings
  ADD COLUMN production_checkout_paused boolean NOT NULL DEFAULT false;
DO $patch$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.billing_create_order(uuid,uuid,text,uuid)'::regprocedure) INTO d;
  IF strpos(d,$old$SELECT * INTO settings FROM public.billing_activation_settings WHERE id=true;$old$)=0
    OR strpos(d,$guard$    THEN RAISE EXCEPTION 'Payments unavailable for this environment'; END IF;$guard$)=0
  THEN RAISE EXCEPTION 'Unexpected checkout function'; END IF;
  d:=replace(d,$old$SELECT * INTO settings FROM public.billing_activation_settings WHERE id=true;$old$,$new$SELECT * INTO settings FROM public.billing_activation_settings WHERE id=true FOR SHARE;$new$);
  d:=replace(d,$guard$    THEN RAISE EXCEPTION 'Payments unavailable for this environment'; END IF;$guard$,$new$    THEN RAISE EXCEPTION 'Payments unavailable for this environment'; END IF;
  IF target_environment='production' AND settings.production_checkout_paused
    THEN RAISE EXCEPTION 'Production checkout temporarily paused' USING ERRCODE='PT503'; END IF;$new$);
  EXECUTE d;
END $patch$;

-- Five-character minimum for ordinary manual authorization only.
DO $patch$
DECLARE d text; original constant text:=$old$length(trim(reason))<10$old$;
BEGIN
 SELECT pg_get_functiondef('public.billing_admin_action(uuid,text,text,uuid)'::regprocedure) INTO STRICT d;
 IF (length(d)-length(replace(d,original,'')))/length(original)<>1 THEN
   RAISE EXCEPTION 'Unexpected administrative reason validation';
 END IF;
 EXECUTE replace(d,original,$new$length(trim(reason)) < (CASE WHEN action='APPROVE' THEN 5 ELSE 10 END)$new$);
END $patch$;

DO $post$
BEGIN
IF (SELECT production_enabled AND activation_mode='VERIFIED_PAYMENT' AND NOT production_checkout_paused FROM public.billing_activation_settings WHERE id=true) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Payment configuration changed'; END IF;
IF md5(pg_get_functiondef('public.billing_create_order(uuid,uuid,text,uuid)'::regprocedure))<>'2f1f55515c9f80b088d9e221459d9bbb' OR md5(pg_get_functiondef('public.billing_admin_action(uuid,text,text,uuid)'::regprocedure))<>'e4537cac6869bbf24acef429cb5a46e0' OR md5(pg_get_functiondef('public.process_verified_payment_event(text,text,bigint,text,text,text,text,text)'::regprocedure))<>'2511bb5c37559d4d10ebdb02cff57e88' THEN RAISE EXCEPTION 'Candidate hash mismatch'; END IF;
IF has_column_privilege('authenticated','public.billing_activation_settings','production_checkout_paused','UPDATE') OR has_column_privilege('anon','public.billing_activation_settings','production_checkout_paused','UPDATE') THEN RAISE EXCEPTION 'Pause ACL unsafe'; END IF;
IF current_setting('qa.release_acl') IS DISTINCT FROM (SELECT md5(string_agg(oid::text||':'||coalesce(proacl::text,'')||':'||coalesce(proconfig::text,''),',' ORDER BY oid)) FROM pg_proc WHERE oid IN ('public.billing_create_order(uuid,uuid,text,uuid)'::regprocedure,'public.billing_admin_action(uuid,text,text,uuid)'::regprocedure)) OR current_setting('qa.release_orders') IS DISTINCT FROM (SELECT md5(coalesce(string_agg(md5(to_jsonb(p)::text),',' ORDER BY p.id),'')) FROM public.payment_orders p) OR current_setting('qa.release_subscriptions') IS DISTINCT FROM (SELECT md5(coalesce(string_agg(md5(to_jsonb(s)::text),',' ORDER BY s.id),'')) FROM public.subscriptions s) THEN RAISE EXCEPTION 'ACL or financial snapshot changed'; END IF;
END $post$;