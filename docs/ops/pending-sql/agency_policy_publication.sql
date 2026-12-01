-- Candidate: atomic signature + publishing, disabled until exact-byte HTTP endpoint
-- and real reviewer/representative controls have been independently certified.
CREATE TABLE private.agency_policy_draft_requests (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organizations(id),
 actor_user_id uuid NOT NULL,
 draft_text text NOT NULL CHECK(octet_length(draft_text) BETWEEN 1000 AND 100000),
 draft_sha256 text NOT NULL CHECK(draft_sha256~'^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,actor_user_id,draft_sha256)
);
CREATE TABLE private.agency_policy_publication_config (
 id boolean PRIMARY KEY CHECK(id),
 enabled boolean NOT NULL DEFAULT false,
 public_base_url text NOT NULL CHECK(public_base_url ~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/agency-policy-public/$')
);
CREATE TABLE private.agency_policy_publications (
 document_id uuid PRIMARY KEY,
 organization_id uuid NOT NULL,
 signature_id uuid NOT NULL REFERENCES private.agency_policy_signature_evidence(id),
 public_url text NOT NULL UNIQUE CHECK(private.consignment_policy_url_valid(public_url)),
 policy_version text NOT NULL CHECK(length(policy_version) BETWEEN 1 AND 80),
 published_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(document_id,organization_id) REFERENCES private.agency_policy_reviewed_documents(id,organization_id)
);
ALTER TABLE private.agency_policy_draft_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.agency_policy_publication_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.agency_policy_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.agency_policy_draft_requests,private.agency_policy_publication_config,private.agency_policy_publications FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER agency_policy_requests_immutable BEFORE UPDATE OR DELETE ON private.agency_policy_draft_requests FOR EACH ROW EXECUTE FUNCTION private.agency_policy_evidence_immutable();
CREATE TRIGGER agency_policy_publications_immutable BEFORE UPDATE OR DELETE ON private.agency_policy_publications FOR EACH ROW EXECUTE FUNCTION private.agency_policy_evidence_immutable();

CREATE FUNCTION public.submit_agency_policy_draft(target_org uuid,draft_text text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE request_id uuid; h text; actor uuid:=auth.uid();
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501'; END IF;
 IF draft_text IS NULL OR octet_length(draft_text) NOT BETWEEN 1000 AND 100000
 OR draft_text NOT LIKE 'BORRADOR PARA REVISIÓN — NO APROBADO, NO FIRMADO, NO PUBLICAR%' THEN
 RAISE EXCEPTION 'invalid draft' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=target_org FOR UPDATE;
 h:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(draft_text,'UTF8')),'hex');
 SELECT id INTO request_id FROM private.agency_policy_draft_requests q WHERE q.organization_id=target_org AND q.actor_user_id=actor AND q.draft_sha256=h;
 IF FOUND THEN RETURN request_id; END IF;
 IF (SELECT count(*) FROM private.agency_policy_draft_requests q WHERE q.organization_id=target_org AND q.created_at>pg_catalog.now()-interval '24 hours')>=10 THEN
 RAISE EXCEPTION 'daily draft limit' USING ERRCODE='22023'; END IF;
 INSERT INTO private.agency_policy_draft_requests(organization_id,actor_user_id,draft_text,draft_sha256)
 VALUES(target_org,actor,draft_text,h) RETURNING id INTO request_id;
 RETURN request_id;
END $fn$;
REVOKE ALL ON FUNCTION public.submit_agency_policy_draft(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.submit_agency_policy_draft(uuid,text) TO authenticated;

CREATE FUNCTION public.list_agency_policies_for_signature(target_org uuid)
RETURNS TABLE(document_id uuid,template_version text,document_sha256 text,reviewed_at timestamptz,published_url text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT d.id,d.template_version,d.document_sha256,d.reviewed_at,p.public_url
 FROM private.agency_policy_reviewed_documents d
 LEFT JOIN private.agency_policy_publications p ON p.document_id=d.id
 WHERE d.organization_id=target_org AND d.revoked_at IS NULL AND d.reviewed_at<=pg_catalog.now()
 AND EXISTS(SELECT 1 FROM private.agency_policy_representatives r WHERE r.organization_id=target_org AND r.user_id=auth.uid()
 AND r.revoked_at IS NULL AND r.verified_at<=pg_catalog.now())
 ORDER BY d.reviewed_at DESC,d.id LIMIT 50;
END $fn$;
REVOKE ALL ON FUNCTION public.list_agency_policies_for_signature(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.list_agency_policies_for_signature(uuid) TO authenticated;

-- No configurable URL from browser. The private config is empty by default.
CREATE FUNCTION public.sign_and_publish_agency_policy(target_org uuid,target_document uuid,expected_sha text,accepted boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE sid uuid; link text; base_url text; d private.agency_policy_reviewed_documents%ROWTYPE;
 prior private.consignment_policy_approvals%ROWTYPE; version_label text;
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501'; END IF;
 SELECT public_base_url INTO base_url FROM private.agency_policy_publication_config WHERE id AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'publication not enabled' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=target_org FOR UPDATE;
 SELECT * INTO d FROM private.agency_policy_reviewed_documents WHERE id=target_document AND organization_id=target_org AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR d.document_text LIKE 'BORRADOR%' OR d.document_text LIKE '%NO FIRMADO, NO PUBLICAR%' THEN
 RAISE EXCEPTION 'reviewed final text required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM private.consignment_policy_approvals WHERE organization_id=target_org FOR UPDATE;
 IF FOUND AND NOT EXISTS(SELECT 1 FROM private.agency_policy_publications p
  WHERE p.organization_id=target_org AND p.public_url=prior.policy_url) THEN
 RAISE EXCEPTION 'existing external policy requires separate controlled migration' USING ERRCODE='42501'; END IF;
 sid:=public.sign_reviewed_agency_policy(target_org,target_document,expected_sha,accepted);
 -- Idempotency does not reactivate a previously superseded policy.
 SELECT public_url INTO link FROM private.agency_policy_publications WHERE document_id=target_document AND organization_id=target_org;
 IF FOUND THEN
   IF prior.policy_url IS DISTINCT FROM link OR prior.revoked_at IS NOT NULL THEN
     RAISE EXCEPTION 'policy superseded or revoked' USING ERRCODE='42501'; END IF;
   RETURN link;
 END IF;
 link:=base_url||target_document::text;
 version_label:='agency-'||target_document::text;
 INSERT INTO private.agency_policy_publications(document_id,organization_id,signature_id,public_url,policy_version)
 VALUES(target_document,target_org,sid,link,version_label);
 INSERT INTO private.consignment_policy_approvals(organization_id,policy_url,policy_version,approved_document_sha256,approval_reference,approved_at,revoked_at)
 VALUES(target_org,link,version_label,d.document_sha256,'AGENCY-SIGNATURE-'||sid::text,pg_catalog.now(),NULL)
 ON CONFLICT(organization_id) DO UPDATE SET policy_url=EXCLUDED.policy_url,policy_version=EXCLUDED.policy_version,
 approved_document_sha256=EXCLUDED.approved_document_sha256,approval_reference=EXCLUDED.approval_reference,approved_at=EXCLUDED.approved_at,revoked_at=NULL;
 UPDATE public.organization_branding SET public_page_content=pg_catalog.jsonb_set(coalesce(public_page_content,'{}'::jsonb),'{privacyPolicyUrl}',pg_catalog.to_jsonb(link),true),updated_at=pg_catalog.now() WHERE organization_id=target_org;
 IF NOT FOUND THEN RAISE EXCEPTION 'branding not found' USING ERRCODE='42501'; END IF;
 -- Never turn on intake, website or contact switches on behalf of the tenant.
 INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES(target_org,auth.uid(),'agency.policy.published','agency_policy',target_document,pg_catalog.jsonb_build_object('document_sha256',d.document_sha256,'url',link,'version',version_label));
 RETURN link;
END $fn$;
REVOKE ALL ON FUNCTION public.sign_and_publish_agency_policy(uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.sign_and_publish_agency_policy(uuid,uuid,text,boolean) TO authenticated;

-- Public endpoint reads ONLY the immutable published document, never evidence.
CREATE FUNCTION public.read_published_agency_policy(target_document uuid)
RETURNS TABLE(document_text text,document_sha256 text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT d.document_text,d.document_sha256 FROM private.agency_policy_publications p
 JOIN private.agency_policy_reviewed_documents d ON d.id=p.document_id AND d.organization_id=p.organization_id
 WHERE p.document_id=target_document AND p.published_at<=pg_catalog.now()
 AND d.revoked_at IS NULL;
$fn$;
REVOKE ALL ON FUNCTION public.read_published_agency_policy(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_published_agency_policy(uuid) TO anon,authenticated;

CREATE FUNCTION private.agency_policy_revoke_current() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
 UPDATE private.consignment_policy_approvals a SET revoked_at=pg_catalog.now()
 FROM private.agency_policy_publications p
 WHERE p.document_id=NEW.id AND p.organization_id=NEW.organization_id AND a.organization_id=p.organization_id
 AND a.policy_url=p.public_url AND a.revoked_at IS NULL;
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER agency_policy_revoke_current AFTER UPDATE OF revoked_at ON private.agency_policy_reviewed_documents FOR EACH ROW EXECUTE FUNCTION private.agency_policy_revoke_current();
REVOKE ALL ON FUNCTION private.agency_policy_revoke_current() FROM PUBLIC,anon,authenticated,service_role;
-- Keep configuration empty. Never seed reviewed texts or verified representatives by inference.
