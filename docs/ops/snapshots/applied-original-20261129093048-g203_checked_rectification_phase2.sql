SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s';
DO $guard$
BEGIN
 IF current_user<>'postgres'
 OR md5(pg_get_functiondef('public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)'::regprocedure))<>'cc0b52d0771550dc62b31fb87592046d'
 OR md5(pg_get_functiondef('public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)'::regprocedure))<>'1bfada621fe4bf91311baa9ed8884c80'
 OR NOT has_function_privilege('authenticated','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('anon','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected baseline'; END IF;
 PERFORM set_config('qa.rectify_leases',(SELECT md5(coalesce(string_agg(md5(to_jsonb(l)::text),',' ORDER BY l.id),'')) FROM public.leases l),true);
END $guard$;
-- Phase 2 only after the checked UI is deployed and verified.
-- Old cached clients fail closed instead of bypassing the snapshot check.
REVOKE EXECUTE ON FUNCTION public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)
 FROM PUBLIC,anon,authenticated;
DO $verify$
BEGIN
 IF has_function_privilege('authenticated','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)','EXECUTE')
 OR has_function_privilege('anon','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected checked correction ACL'; END IF;
END $verify$;

DO $guard$
BEGIN
 IF current_setting('qa.rectify_leases') IS DISTINCT FROM (SELECT md5(coalesce(string_agg(md5(to_jsonb(l)::text),',' ORDER BY l.id),'')) FROM public.leases l)
 OR md5(pg_get_functiondef('public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)'::regprocedure))<>'cc0b52d0771550dc62b31fb87592046d'
 OR md5(pg_get_functiondef('public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)'::regprocedure))<>'1bfada621fe4bf91311baa9ed8884c80'
 THEN RAISE EXCEPTION 'Existing contract data or RPC changed'; END IF;
END $guard$;
NOTIFY pgrst, 'reload schema';