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
