-- Additive candidate after the six previous modules. External signature validation is
-- a HUMAN review of an authentic original. SHA-256 is the reviewer's attested hash,
-- not a cryptographic certification of a handwritten or digital signature.
-- Never serve the uploaded PDF publicly; publish only its verified policy text.
CREATE TABLE private.agency_policy_external_evidence (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 organization_id uuid NOT NULL,
 document_id uuid NOT NULL UNIQUE,
 upload_id uuid NOT NULL UNIQUE REFERENCES private.agency_policy_external_uploads(id),
 object_id uuid NOT NULL,
 reviewer_user_id uuid NOT NULL,
 pdf_sha256 text NOT NULL CHECK(pdf_sha256~'^[0-9a-f]{64}$'),
 signature_reference text NOT NULL CHECK(length(btrim(signature_reference)) BETWEEN 5 AND 200),
 verified_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,organization_id,document_id),
 FOREIGN KEY(document_id,organization_id) REFERENCES private.agency_policy_reviewed_documents(id,organization_id)
);
ALTER TABLE private.agency_policy_external_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.agency_policy_external_evidence FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER agency_policy_external_evidence_immutable BEFORE UPDATE OR DELETE ON private.agency_policy_external_evidence FOR EACH ROW EXECUTE FUNCTION private.agency_policy_evidence_immutable();
ALTER TABLE private.agency_policy_publications ALTER COLUMN signature_id DROP NOT NULL;
ALTER TABLE private.agency_policy_publications ADD COLUMN external_evidence_id uuid,
 ADD CONSTRAINT agency_policy_publication_one_method CHECK ((signature_id IS NULL) <> (external_evidence_id IS NULL)),
 ADD CONSTRAINT agency_policy_external_publication_scope FOREIGN KEY(external_evidence_id,organization_id,document_id) REFERENCES private.agency_policy_external_evidence(id,organization_id,document_id);

CREATE FUNCTION public.review_agency_external_pdf(target_org uuid,target_request uuid,target_upload uuid,expected_draft_sha text,final_text text,review_reference text,representation_reference text,pdf_sha text,signature_reference text,confirmed boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u private.agency_policy_external_uploads%ROWTYPE; doc uuid; object_uuid uuid;
BEGIN
 IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'reviewer required' USING ERRCODE='42501'; END IF;
 IF confirmed IS DISTINCT FROM true OR pdf_sha IS NULL OR pdf_sha !~ '^[0-9a-f]{64}$' OR length(btrim(coalesce(signature_reference,''))) NOT BETWEEN 5 AND 200 THEN
 RAISE EXCEPTION 'explicit signature and PDF verification required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=target_org FOR UPDATE;
 SELECT * INTO u FROM private.agency_policy_external_uploads WHERE id=target_upload AND organization_id=target_org AND request_id=target_request AND received_at IS NOT NULL AND actor_user_id<>auth.uid() FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM private.agency_policy_draft_requests q WHERE q.id=u.request_id AND q.organization_id=target_org AND q.actor_user_id=u.actor_user_id) THEN
 RAISE EXCEPTION 'received upload mismatch' USING ERRCODE='42501'; END IF;
 SELECT o.id INTO object_uuid FROM storage.objects o WHERE o.bucket_id='jco-policy-evidence-private' AND o.name=u.storage_path AND o.metadata->>'mimetype'='application/pdf';
 IF NOT FOUND THEN RAISE EXCEPTION 'PDF missing' USING ERRCODE='22023'; END IF;
 -- Existing review RPC enforces independent reviewer, fresh live TOTP, exact draft SHA,
 -- current representative, legal review, final text and single immutable decision.
 doc:=public.review_agency_policy_for_signature(target_org,target_request,expected_draft_sha,final_text,review_reference,representation_reference,confirmed);
 INSERT INTO private.agency_policy_external_evidence(organization_id,document_id,upload_id,object_id,reviewer_user_id,pdf_sha256,signature_reference)
 VALUES(target_org,doc,u.id,object_uuid,auth.uid(),pdf_sha,btrim(signature_reference));
 INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES(target_org,auth.uid(),'agency.policy.external_reviewed','agency_policy',doc,pg_catalog.jsonb_build_object('upload_id',u.id,'reviewer_attested_pdf_sha256',pdf_sha,'signature_reference',btrim(signature_reference)));
 RETURN doc;
END $fn$;
REVOKE ALL ON FUNCTION public.review_agency_external_pdf(uuid,uuid,uuid,text,text,text,text,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_agency_external_pdf(uuid,uuid,uuid,text,text,text,text,text,text,boolean) TO authenticated;

CREATE FUNCTION public.agency_policy_external_hash(target_org uuid,target_document uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result text;
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501'; END IF;
 SELECT x.pdf_sha256 INTO result FROM private.agency_policy_external_evidence x
 JOIN private.agency_policy_external_uploads u ON u.id=x.upload_id AND u.organization_id=x.organization_id
 JOIN private.agency_policy_reviewed_documents d ON d.id=x.document_id AND d.organization_id=x.organization_id
 WHERE x.organization_id=target_org AND x.document_id=target_document AND u.actor_user_id=auth.uid() AND d.revoked_at IS NULL;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.agency_policy_external_hash(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.agency_policy_external_hash(uuid,uuid) TO authenticated;

CREATE FUNCTION private.agency_policy_reject_duplicate_method() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM private.agency_policy_external_evidence x WHERE x.document_id=NEW.document_id AND x.organization_id=NEW.organization_id) THEN
 RAISE EXCEPTION 'external document uses publication confirmation, not electronic signature' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER agency_policy_external_no_internal_signature BEFORE INSERT ON private.agency_policy_signature_evidence FOR EACH ROW EXECUTE FUNCTION private.agency_policy_reject_duplicate_method();
REVOKE ALL ON FUNCTION private.agency_policy_reject_duplicate_method() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.publish_reviewed_external_agency_policy(target_org uuid,target_document uuid,expected_sha text,expected_pdf_sha text,accepted boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); claims jsonb:=auth.jwt(); sid uuid; mfa_time timestamptz;
 d private.agency_policy_reviewed_documents%ROWTYPE; x private.agency_policy_external_evidence%ROWTYPE;
 prior private.consignment_policy_approvals%ROWTYPE; link text; base_url text; version_label text;
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) OR accepted IS DISTINCT FROM true THEN RAISE EXCEPTION 'owner confirmation required' USING ERRCODE='42501'; END IF;
 IF claims->>'aal' IS DISTINCT FROM 'aal2' OR coalesce(claims->>'is_anonymous','true')<>'false'
 OR coalesce(claims->>'session_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
 RAISE EXCEPTION 'recent MFA required' USING ERRCODE='42501'; END IF;
 sid:=(claims->>'session_id')::uuid;
 SELECT max(pg_catalog.to_timestamp((a->>'timestamp')::double precision)) INTO mfa_time
 FROM pg_catalog.jsonb_array_elements(CASE WHEN pg_catalog.jsonb_typeof(claims->'amr')='array' THEN claims->'amr' ELSE '[]'::jsonb END) a
 WHERE a->>'method'='totp' AND a->>'timestamp'~'^[0-9]{9,11}$';
 IF mfa_time IS NULL OR mfa_time<pg_catalog.now()-interval '5 minutes' OR mfa_time>pg_catalog.now() OR NOT EXISTS(
 SELECT 1 FROM auth.sessions s JOIN auth.mfa_amr_claims a ON a.session_id=s.id
 WHERE s.id=sid AND s.user_id=actor AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>pg_catalog.now())
 AND a.authentication_method='totp' AND a.updated_at>=pg_catalog.now()-interval '5 minutes') THEN
 RAISE EXCEPTION 'recent MFA required' USING ERRCODE='42501'; END IF;
 SELECT public_base_url INTO base_url FROM private.agency_policy_publication_config WHERE id AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'publication not enabled' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=target_org FOR UPDATE;
 SELECT * INTO d FROM private.agency_policy_reviewed_documents WHERE id=target_document AND organization_id=target_org AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND OR d.document_sha256 IS DISTINCT FROM expected_sha THEN RAISE EXCEPTION 'document mismatch' USING ERRCODE='42501'; END IF;
 SELECT ev.* INTO x FROM private.agency_policy_external_evidence ev
 JOIN private.agency_policy_external_uploads u ON u.id=ev.upload_id AND u.organization_id=ev.organization_id
 JOIN storage.objects o ON o.id=ev.object_id AND o.bucket_id='jco-policy-evidence-private' AND o.name=u.storage_path
 JOIN private.agency_policy_review_decisions dec ON dec.document_id=ev.document_id AND dec.organization_id=ev.organization_id
 JOIN private.agency_policy_representatives rep ON rep.id=dec.representative_id AND rep.organization_id=ev.organization_id
 WHERE ev.organization_id=target_org AND ev.document_id=target_document AND u.actor_user_id=actor AND rep.user_id=actor AND rep.revoked_at IS NULL AND rep.verified_at<=pg_catalog.now() AND u.received_at IS NOT NULL;
 IF NOT FOUND OR x.pdf_sha256 IS DISTINCT FROM expected_pdf_sha THEN RAISE EXCEPTION 'verified external evidence mismatch' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM private.consignment_policy_approvals WHERE organization_id=target_org FOR UPDATE;
 IF FOUND AND NOT EXISTS(SELECT 1 FROM private.agency_policy_publications p WHERE p.organization_id=target_org AND p.public_url=prior.policy_url) THEN
 RAISE EXCEPTION 'existing external policy requires separate controlled migration' USING ERRCODE='42501'; END IF;
 SELECT public_url INTO link FROM private.agency_policy_publications WHERE document_id=target_document AND organization_id=target_org;
 IF FOUND THEN
 IF prior.policy_url IS DISTINCT FROM link OR prior.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'policy superseded or revoked' USING ERRCODE='42501'; END IF;
 RETURN link;
 END IF;
 link:=base_url||target_document::text;
 version_label:='agency-'||target_document::text;
 INSERT INTO private.agency_policy_publications(document_id,organization_id,external_evidence_id,public_url,policy_version)
 VALUES(target_document,target_org,x.id,link,version_label);
 INSERT INTO private.consignment_policy_approvals(organization_id,policy_url,policy_version,approved_document_sha256,approval_reference,approved_at,revoked_at)
 VALUES(target_org,link,version_label,d.document_sha256,'AGENCY-EXTERNAL-'||x.id::text,pg_catalog.now(),NULL)
 ON CONFLICT(organization_id) DO UPDATE SET policy_url=EXCLUDED.policy_url,policy_version=EXCLUDED.policy_version,
 approved_document_sha256=EXCLUDED.approved_document_sha256,approval_reference=EXCLUDED.approval_reference,approved_at=EXCLUDED.approved_at,revoked_at=NULL;
 UPDATE public.organization_branding SET public_page_content=pg_catalog.jsonb_set(coalesce(public_page_content,'{}'::jsonb),'{privacyPolicyUrl}',pg_catalog.to_jsonb(link),true),updated_at=pg_catalog.now() WHERE organization_id=target_org;
 IF NOT FOUND THEN RAISE EXCEPTION 'branding not found' USING ERRCODE='42501'; END IF;
 INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES(target_org,actor,'agency.policy.external_published','agency_policy',target_document,pg_catalog.jsonb_build_object('document_sha256',d.document_sha256,'reviewer_attested_pdf_sha256',x.pdf_sha256,'session_id',sid,'mfa_at',mfa_time,'url',link));
 RETURN link;
END $fn$;
REVOKE ALL ON FUNCTION public.publish_reviewed_external_agency_policy(uuid,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.publish_reviewed_external_agency_policy(uuid,uuid,text,text,boolean) TO authenticated;
-- Candidate: explicit owner-controlled intake activation after policy publication.
-- Apply only after the signature/publication migration; no data changes at installation.
CREATE OR REPLACE FUNCTION public.set_agency_public_intake(target_org uuid, desired_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE org_slug text; current_url text;
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) OR desired_enabled IS NULL THEN
  RAISE EXCEPTION 'owner required' USING ERRCODE='42501';
 END IF;
 SELECT o.slug INTO STRICT org_slug FROM public.organizations o WHERE o.id=target_org FOR UPDATE;
 IF NOT desired_enabled THEN
  UPDATE private.property_intake_sites SET enabled=false WHERE organization_id=target_org;
 ELSE
  -- A policy must be current, non-revoked, and tied to an actual signature.
  SELECT a.policy_url INTO current_url FROM private.consignment_policy_approvals a
  JOIN public.organization_branding b ON b.organization_id=a.organization_id
  JOIN private.agency_policy_publications p ON p.organization_id=a.organization_id AND p.public_url=a.policy_url AND p.policy_version=a.policy_version
  JOIN private.agency_policy_reviewed_documents d ON d.id=p.document_id AND d.organization_id=p.organization_id
  LEFT JOIN private.agency_policy_signature_evidence e ON e.id=p.signature_id AND e.document_id=d.id AND e.organization_id=d.organization_id AND e.document_sha256=d.document_sha256
  LEFT JOIN private.agency_policy_external_evidence x ON x.id=p.external_evidence_id AND x.organization_id=d.organization_id AND x.document_id=d.id
  WHERE (e.id IS NOT NULL OR x.id IS NOT NULL) AND a.organization_id=target_org AND a.revoked_at IS NULL AND d.revoked_at IS NULL
    AND a.approved_document_sha256=d.document_sha256
    AND a.policy_url=b.public_page_content->>'privacyPolicyUrl'
    AND private.consignment_policy_url_valid(a.policy_url);
  IF NOT FOUND THEN RAISE EXCEPTION 'publish approved agency policy first' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM public.organization_settings WHERE organization_id=target_org AND enable_public_website=false) THEN
   RAISE EXCEPTION 'public website disabled' USING ERRCODE='42501';
  END IF;
  IF EXISTS(SELECT 1 FROM private.property_intake_sites s JOIN public.organizations o ON o.id=s.organization_id
     WHERE s.organization_id<>target_org AND (s.slug=org_slug OR o.slug=org_slug)) THEN
   RAISE EXCEPTION 'intake alias collision' USING ERRCODE='42501';
  END IF;
  INSERT INTO private.property_intake_sites(slug,organization_id,enabled)
  VALUES(org_slug,target_org,true) ON CONFLICT(organization_id) DO UPDATE SET enabled=true;
  IF public.get_public_property_intake_site(org_slug) IS NULL THEN
   RAISE EXCEPTION 'public intake not available' USING ERRCODE='42501';
  END IF;
 END IF;
 INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES(target_org,auth.uid(),'agency.intake.changed','organization',target_org,pg_catalog.jsonb_build_object('enabled',desired_enabled));
 RETURN desired_enabled;
END $fn$;
REVOKE ALL ON FUNCTION public.set_agency_public_intake(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_agency_public_intake(uuid,boolean) TO authenticated;

