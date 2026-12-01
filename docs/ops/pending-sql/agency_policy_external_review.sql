-- Candidate: narrowly scoped access for an independent platform reviewer.
-- Receipt is NOT signature validation or a publication authorization.
CREATE FUNCTION public.list_agency_policy_external_review_files(target_org uuid,target_request uuid)
RETURNS TABLE(upload_id uuid,storage_path text,received_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'reviewer required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT u.id,u.storage_path,u.received_at FROM private.agency_policy_external_uploads u
 WHERE u.organization_id=target_org AND u.request_id=target_request AND u.received_at IS NOT NULL
 AND u.actor_user_id<>auth.uid()
 ORDER BY u.received_at DESC LIMIT 50;
END $fn$;
REVOKE ALL ON FUNCTION public.list_agency_policy_external_review_files(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.list_agency_policy_external_review_files(uuid,uuid) TO authenticated;

CREATE FUNCTION public.can_review_agency_policy_pdf(target_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT public.is_platform_admin() AND EXISTS(
 SELECT 1 FROM private.agency_policy_external_uploads u
 WHERE u.storage_path=target_path AND u.received_at IS NOT NULL AND u.actor_user_id<>auth.uid());
$fn$;
REVOKE ALL ON FUNCTION public.can_review_agency_policy_pdf(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.can_review_agency_policy_pdf(text) TO authenticated;
CREATE POLICY agency_policy_evidence_reviewer_read ON storage.objects FOR SELECT TO authenticated
USING(bucket_id='jco-policy-evidence-private' AND public.can_review_agency_policy_pdf(name));
-- No public link, update/delete grant, signature approval or G07 writes.
