-- Review workflow candidate. A human reviewer verifies real representation and legal content;
-- never infer authority from account role or sign on behalf of the agency.
CREATE TABLE private.agency_policy_review_decisions(
 request_id uuid PRIMARY KEY REFERENCES private.agency_policy_draft_requests(id),
 organization_id uuid NOT NULL REFERENCES public.organizations(id),
 reviewer_user_id uuid NOT NULL,
 document_id uuid NOT NULL,
 representative_id uuid NOT NULL REFERENCES private.agency_policy_representatives(id),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(document_id,organization_id) REFERENCES private.agency_policy_reviewed_documents(id,organization_id)
);
ALTER TABLE private.agency_policy_review_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.agency_policy_review_decisions FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER agency_policy_review_decisions_immutable BEFORE UPDATE OR DELETE ON private.agency_policy_review_decisions FOR EACH ROW EXECUTE FUNCTION private.agency_policy_evidence_immutable();

CREATE FUNCTION public.list_agency_policy_review_requests(target_org uuid)
RETURNS TABLE(request_id uuid,actor_user_id uuid,draft_text text,draft_sha256 text,created_at timestamptz,document_id uuid,external_upload_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'reviewer required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT q.id,q.actor_user_id,q.draft_text,q.draft_sha256,q.created_at,d.document_id,
 (SELECT count(*) FROM private.agency_policy_external_uploads u WHERE u.request_id=q.id AND u.organization_id=q.organization_id AND u.received_at IS NOT NULL)
 FROM private.agency_policy_draft_requests q LEFT JOIN private.agency_policy_review_decisions d ON d.request_id=q.id
 WHERE q.organization_id=target_org ORDER BY q.created_at DESC,q.id LIMIT 50;
END $fn$;
REVOKE ALL ON FUNCTION public.list_agency_policy_review_requests(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.list_agency_policy_review_requests(uuid) TO authenticated;

CREATE FUNCTION public.review_agency_policy_for_signature(target_org uuid,target_request uuid,expected_draft_sha text,final_text text,review_reference text,representation_reference text,confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE q private.agency_policy_draft_requests%ROWTYPE; reviewed_doc uuid; rep uuid; actor uuid:=auth.uid(); claims jsonb:=auth.jwt(); sid uuid; mfa_time timestamptz;
BEGIN
 IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'reviewer required' USING ERRCODE='42501'; END IF;
 IF confirmed IS DISTINCT FROM true OR expected_draft_sha IS NULL OR expected_draft_sha !~ '^[0-9a-f]{64}$'
 OR final_text IS NULL OR octet_length(final_text) NOT BETWEEN 1000 AND 100000
 OR final_text !~ '^Política de tratamiento de datos personales'
 OR final_text ~* '(BORRADOR|NO FIRMADO|NO PUBLICAR|Pendiente de aprobación|Plantilla candidata|Plazos declarados para revisión|SYNTHETIC QA|FICTICIO|privacidad@example[.]com)'
 OR length(btrim(coalesce(review_reference,''))) NOT BETWEEN 5 AND 200
 OR length(btrim(coalesce(representation_reference,''))) NOT BETWEEN 5 AND 200
 THEN RAISE EXCEPTION 'final text and documented real verification required' USING ERRCODE='22023'; END IF;
 IF claims->>'aal' IS DISTINCT FROM 'aal2' OR coalesce(claims->>'is_anonymous','true')<>'false'
 OR coalesce(claims->>'session_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 THEN RAISE EXCEPTION 'recent MFA required' USING ERRCODE='42501'; END IF;
 sid:=(claims->>'session_id')::uuid;
 SELECT max(pg_catalog.to_timestamp((a->>'timestamp')::double precision)) INTO mfa_time
 FROM pg_catalog.jsonb_array_elements(CASE WHEN pg_catalog.jsonb_typeof(claims->'amr')='array' THEN claims->'amr' ELSE '[]'::jsonb END) a
 WHERE a->>'method'='totp' AND a->>'timestamp' ~ '^[0-9]{9,11}$';
 IF mfa_time IS NULL OR mfa_time<pg_catalog.now()-interval '5 minutes' OR mfa_time>pg_catalog.now()
 OR NOT EXISTS(SELECT 1 FROM auth.sessions s JOIN auth.mfa_amr_claims a ON a.session_id=s.id
 WHERE s.id=sid AND s.user_id=actor AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>pg_catalog.now())
 AND a.authentication_method='totp' AND a.updated_at>=pg_catalog.now()-interval '5 minutes')
 THEN RAISE EXCEPTION 'recent MFA required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=target_org AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'active organization required' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM private.agency_policy_draft_requests WHERE id=target_request AND organization_id=target_org;
 IF NOT FOUND OR q.draft_sha256 IS DISTINCT FROM expected_draft_sha THEN RAISE EXCEPTION 'draft mismatch' USING ERRCODE='42501'; END IF;
 IF q.actor_user_id=actor THEN RAISE EXCEPTION 'independent reviewer required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.organization_members m JOIN public.member_roles mr ON mr.organization_member_id=m.id JOIN public.roles r ON r.id=mr.role_id AND r.organization_id=m.organization_id
 WHERE m.organization_id=target_org AND m.user_id=q.actor_user_id AND m.status='ACTIVE' AND r.active AND r.key='ORGANIZATION_OWNER')
 THEN RAISE EXCEPTION 'current owner required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM private.agency_policy_review_decisions d WHERE d.request_id=q.id) THEN RAISE EXCEPTION 'request already reviewed' USING ERRCODE='23505'; END IF;
 SELECT id INTO rep FROM private.agency_policy_representatives WHERE organization_id=target_org AND user_id=q.actor_user_id AND revoked_at IS NULL FOR SHARE;
 IF rep IS NULL THEN INSERT INTO private.agency_policy_representatives(organization_id,user_id,verification_reference) VALUES(target_org,q.actor_user_id,btrim(representation_reference)) RETURNING id INTO rep; END IF;
 INSERT INTO private.agency_policy_reviewed_documents(organization_id,template_version,document_text,review_reference)
 VALUES(target_org,'CO-INMOBILIARIA-REVISADA-1',final_text,btrim(review_reference)) RETURNING id INTO reviewed_doc;
 INSERT INTO private.agency_policy_review_decisions(request_id,organization_id,reviewer_user_id,document_id,representative_id)
 VALUES(q.id,target_org,actor,reviewed_doc,rep);
 INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES(target_org,actor,'agency.policy.reviewed','agency_policy',reviewed_doc,pg_catalog.jsonb_build_object('request_id',q.id,'draft_sha256',q.draft_sha256,'representation_reference',btrim(representation_reference)));
 RETURN reviewed_doc;
END $fn$;
REVOKE ALL ON FUNCTION public.review_agency_policy_for_signature(uuid,uuid,text,text,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_agency_policy_for_signature(uuid,uuid,text,text,text,text,boolean) TO authenticated;
-- Review creates no signature, no publication, no G07 change.
-- The external PDF path still requires a separate byte/signature validation and publication workflow.
