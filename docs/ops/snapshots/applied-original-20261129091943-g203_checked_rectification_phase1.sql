SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s';
DO $guard$
BEGIN
 IF current_user<>'postgres'
 OR (SELECT production_enabled AND NOT production_checkout_paused AND activation_mode='VERIFIED_PAYMENT' FROM public.billing_activation_settings WHERE id=true) IS DISTINCT FROM true
 OR md5(pg_get_functiondef('public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)'::regprocedure))<>'cc0b52d0771550dc62b31fb87592046d'
 OR NOT has_function_privilege('authenticated','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)','EXECUTE')
 OR has_function_privilege('anon','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)','EXECUTE')
 OR to_regprocedure('public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)') IS NOT NULL
 THEN RAISE EXCEPTION 'Unexpected production baseline'; END IF;
 PERFORM set_config('qa.rectify_leases',(SELECT md5(coalesce(string_agg(md5(to_jsonb(l)::text),',' ORDER BY l.id),'')) FROM public.leases l),true);
 PERFORM set_config('qa.rectify_acl',(SELECT coalesce(proacl::text,'') FROM pg_proc WHERE oid='public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)'::regprocedure),true);
END $guard$;
-- Candidate, not an automatically replayed migration.
-- Phase 1: install checked overload while the deployed legacy UI still works.
CREATE FUNCTION public.admin_rectify_active_lease(
 target_org uuid,target_lease uuid,corrected_rent numeric,
 corrected_end_date date,corrected_contract_number text,
 supporting_signed_document uuid,correction_reason text,expected_snapshot jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='pg_catalog'
AS $checked$
DECLARE current_lease public.leases%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_rental_lifecycle_admin(target_org)
    OR NOT public.has_org_permission(target_org,'leases.edit')
    OR NOT public.has_org_permission(target_org,'documents.view') THEN
   RAISE EXCEPTION 'Only the authorized administrator may rectify an active contract' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(expected_snapshot) IS DISTINCT FROM 'object'
    OR NOT (expected_snapshot ?& ARRAY['updated_at','monthly_rent','end_date','contract_number','status','property_id'])
    OR expected_snapshot->>'updated_at' IS NULL
    OR expected_snapshot->>'monthly_rent' IS NULL
    OR expected_snapshot->>'status' IS NULL OR expected_snapshot->>'property_id' IS NULL THEN
   RAISE EXCEPTION 'A complete original contract snapshot is required' USING ERRCODE='23514';
 END IF;
 SELECT * INTO current_lease FROM public.leases
 WHERE organization_id=target_org AND id=target_lease FOR UPDATE;
 IF NOT FOUND OR current_lease.status NOT IN ('ACTIVE','RENEWAL')
    OR ROW(current_lease.updated_at,current_lease.monthly_rent,current_lease.end_date,
           current_lease.contract_number,current_lease.status,current_lease.property_id)
       IS DISTINCT FROM
       ROW((expected_snapshot->>'updated_at')::timestamptz,(expected_snapshot->>'monthly_rent')::numeric,
           (expected_snapshot->>'end_date')::date,expected_snapshot->>'contract_number',
           expected_snapshot->>'status',(expected_snapshot->>'property_id')::uuid) THEN
   RAISE EXCEPTION 'El contrato cambió; actualiza la pantalla antes de rectificar' USING ERRCODE='PT409';
 END IF;
 -- Same transaction, same locked row. Original signed evidence, financial guards,
 -- private permit, and audit are preserved.
 RETURN public.admin_rectify_active_lease(target_org,target_lease,corrected_rent,
   corrected_end_date,corrected_contract_number,supporting_signed_document,correction_reason);
END $checked$;
REVOKE ALL ON FUNCTION public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)
 TO authenticated;

DO $guard$
BEGIN
 IF current_setting('qa.rectify_leases') IS DISTINCT FROM (SELECT md5(coalesce(string_agg(md5(to_jsonb(l)::text),',' ORDER BY l.id),'')) FROM public.leases l)
 OR md5(pg_get_functiondef('public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)'::regprocedure))<>'cc0b52d0771550dc62b31fb87592046d'
 OR current_setting('qa.rectify_acl') IS DISTINCT FROM (SELECT coalesce(proacl::text,'') FROM pg_proc WHERE oid='public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)'::regprocedure)
 OR md5(pg_get_functiondef('public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)'::regprocedure))<>'1bfada621fe4bf91311baa9ed8884c80'
 OR NOT has_function_privilege('authenticated','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('anon','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected production postflight'; END IF;
END $guard$;
NOTIFY pgrst, 'reload schema';