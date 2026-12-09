-- #490: enforce the already deployed self-service entry points.
-- Internal SECURITY DEFINER calls retain owner privileges. Do not grant clients
-- the primitives that omit the verified-email/ledger or owner-declaration checks.
REVOKE EXECUTE ON FUNCTION public.create_organization_with_owner(text,text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_organization_with_owner(text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sign_reviewed_agency_policy(uuid,uuid,text,boolean) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sign_and_publish_agency_policy(uuid,uuid,text,boolean) FROM PUBLIC, anon, authenticated;
DO $acl$
DECLARE f regprocedure;
BEGIN
 FOREACH f IN ARRAY ARRAY[
 'public.create_organization_with_owner(text,text)'::regprocedure,
 'public.create_organization_with_owner(text,text,text)'::regprocedure,
 'public.sign_reviewed_agency_policy(uuid,uuid,text,boolean)'::regprocedure,
 'public.sign_and_publish_agency_policy(uuid,uuid,text,boolean)'::regprocedure
 ] LOOP
  IF has_function_privilege('anon',f,'EXECUTE') OR has_function_privilege('authenticated',f,'EXECUTE') THEN RAISE EXCEPTION 'Legacy client grant remains: %',f; END IF;
 END LOOP;
 FOREACH f IN ARRAY ARRAY[
 'public.register_my_first_agency(text)'::regprocedure,
 'public.adopt_and_publish_own_agency_policy(uuid,text,text,boolean,boolean)'::regprocedure,
 'public.adopt_and_publish_own_external_policy(uuid,text,text,uuid,text,boolean,boolean,boolean)'::regprocedure
 ] LOOP
  IF NOT has_function_privilege('authenticated',f,'EXECUTE') OR has_function_privilege('anon',f,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected self-service grant: %',f; END IF;
 END LOOP;
END $acl$;
