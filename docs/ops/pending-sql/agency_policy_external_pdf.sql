-- Candidate only. External signed PDF evidence is private and never auto-approved.
CREATE TABLE private.agency_policy_external_uploads (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organizations(id),
 request_id uuid NOT NULL REFERENCES private.agency_policy_draft_requests(id),
 actor_user_id uuid NOT NULL,
 storage_path text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 received_at timestamptz,
 CHECK(received_at IS NULL OR received_at>=created_at)
);
ALTER TABLE private.agency_policy_external_uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.agency_policy_external_uploads FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('jco-policy-evidence-private','jco-policy-evidence-private',false,10485760,ARRAY['application/pdf']);
CREATE FUNCTION public.reserve_agency_policy_pdf(target_org uuid,target_request uuid)
RETURNS TABLE(upload_id uuid,storage_path text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE ident uuid:=pg_catalog.gen_random_uuid(); object_path text; actor uuid:=auth.uid();
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=target_org FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM private.agency_policy_draft_requests q WHERE q.id=target_request AND q.organization_id=target_org AND q.actor_user_id=actor)
 THEN RAISE EXCEPTION 'draft request mismatch' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM private.agency_policy_external_uploads u WHERE u.organization_id=target_org AND u.created_at>pg_catalog.now()-interval '24 hours')>=5 THEN
 RAISE EXCEPTION 'daily upload limit' USING ERRCODE='22023'; END IF;
 object_path:=target_org::text||'/'||actor::text||'/'||ident::text||'.pdf';
 INSERT INTO private.agency_policy_external_uploads(id,organization_id,request_id,actor_user_id,storage_path)
 VALUES(ident,target_org,target_request,actor,object_path);
 RETURN QUERY SELECT ident,object_path;
END $fn$;
REVOKE ALL ON FUNCTION public.reserve_agency_policy_pdf(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reserve_agency_policy_pdf(uuid,uuid) TO authenticated;

CREATE FUNCTION public.can_upload_agency_policy_pdf(target_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT auth.uid() IS NOT NULL AND EXISTS(
 SELECT 1 FROM private.agency_policy_external_uploads u
 WHERE u.storage_path=target_path AND u.actor_user_id=auth.uid()
 AND u.received_at IS NULL AND u.created_at>pg_catalog.now()-interval '30 minutes'
 AND private.agency_policy_is_owner(u.organization_id));
$fn$;
REVOKE ALL ON FUNCTION public.can_upload_agency_policy_pdf(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.can_upload_agency_policy_pdf(text) TO authenticated;
CREATE POLICY agency_policy_evidence_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='jco-policy-evidence-private' AND public.can_upload_agency_policy_pdf(name));

CREATE FUNCTION public.confirm_agency_policy_pdf(target_org uuid,target_upload uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u private.agency_policy_external_uploads%ROWTYPE;
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501'; END IF;
 SELECT * INTO u FROM private.agency_policy_external_uploads WHERE id=target_upload AND organization_id=target_org AND actor_user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'upload mismatch' USING ERRCODE='42501'; END IF;
 IF u.received_at IS NOT NULL THEN RETURN u.id; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='jco-policy-evidence-private' AND o.name=u.storage_path
 AND o.metadata->>'mimetype'='application/pdf'
 AND CASE WHEN coalesce(o.metadata->>'size','')~'^[0-9]{1,8}$' THEN (o.metadata->>'size')::integer BETWEEN 5 AND 10485760 ELSE false END)
 THEN RAISE EXCEPTION 'PDF not received' USING ERRCODE='22023'; END IF;
 UPDATE private.agency_policy_external_uploads SET received_at=pg_catalog.now() WHERE id=u.id;
 INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES(target_org,auth.uid(),'agency.policy.external_pdf_received','agency_policy',u.id,pg_catalog.jsonb_build_object('request_id',u.request_id,'status','PENDING_REVIEW'));
 RETURN u.id;
END $fn$;
REVOKE ALL ON FUNCTION public.confirm_agency_policy_pdf(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.confirm_agency_policy_pdf(uuid,uuid) TO authenticated;
-- No client read, update, delete or public link. No approval or G07 writes.
-- Reviewer must retrieve via trusted private workflow, inspect bytes in isolation,
-- verify representation/signature and exact legal content, and preserve SHA-256.
-- Publication of the external evidence is NOT implemented by these RPCs.
