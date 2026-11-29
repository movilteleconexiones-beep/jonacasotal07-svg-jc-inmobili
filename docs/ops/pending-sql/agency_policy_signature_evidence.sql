-- REVIEW CANDIDATE ONLY. No production execution, no G07 changes, no template seeds.
-- Staging exact reviewed bytes, explicit acceptance with recent TOTP and a separately
-- verified representative. Publishing is a separate phase, never implied by signing.
CREATE TABLE private.agency_policy_reviewed_documents (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organizations(id),
 template_version text NOT NULL CHECK (length(template_version) BETWEEN 1 AND 80),
 document_text text NOT NULL CHECK (octet_length(document_text) BETWEEN 1000 AND 100000),
 document_sha256 text NOT NULL CHECK(document_sha256=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(document_text,'UTF8')),'hex')),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 review_reference text NOT NULL CHECK (length(btrim(review_reference)) BETWEEN 5 AND 200),
 revoked_at timestamptz,
 UNIQUE (id,organization_id),
 CHECK (revoked_at IS NULL OR revoked_at >= reviewed_at)
);
CREATE TABLE private.agency_policy_representatives (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organizations(id),
 user_id uuid NOT NULL,
 verified_at timestamptz NOT NULL DEFAULT now(),
 verification_reference text NOT NULL CHECK(length(btrim(verification_reference)) BETWEEN 5 AND 200),
 revoked_at timestamptz,
 UNIQUE(id,organization_id,user_id),
 CHECK(revoked_at IS NULL OR revoked_at>=verified_at)
);
CREATE UNIQUE INDEX agency_policy_one_active_rep ON private.agency_policy_representatives(organization_id,user_id) WHERE revoked_at IS NULL;
CREATE TABLE private.agency_policy_signature_evidence (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 organization_id uuid NOT NULL,
 document_id uuid NOT NULL,
 representative_id uuid NOT NULL,
 actor_user_id uuid NOT NULL,
 document_sha256 text NOT NULL CHECK(document_sha256 ~ '^[0-9a-f]{64}$'),
 session_id uuid NOT NULL,
 mfa_at timestamptz NOT NULL,
 signed_at timestamptz NOT NULL DEFAULT now(),
 acceptance_version text NOT NULL CHECK(acceptance_version='agency-policy-acceptance-v1'),
 UNIQUE(organization_id,document_id,actor_user_id),
 FOREIGN KEY(document_id,organization_id) REFERENCES private.agency_policy_reviewed_documents(id,organization_id),
 FOREIGN KEY(representative_id,organization_id,actor_user_id) REFERENCES private.agency_policy_representatives(id,organization_id,user_id),
 CHECK(mfa_at<=signed_at)
);
ALTER TABLE private.agency_policy_reviewed_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.agency_policy_representatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.agency_policy_signature_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.agency_policy_reviewed_documents,private.agency_policy_representatives,private.agency_policy_signature_evidence FROM PUBLIC,anon,authenticated,service_role;

-- convert_to is STABLE, not IMMUTABLE; derive hash server-side on INSERT.
CREATE FUNCTION private.agency_policy_compute_hash() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 NEW.document_sha256:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(NEW.document_text,'UTF8')),'hex');
 RETURN NEW;
END $fn$;
CREATE TRIGGER agency_policy_compute_hash BEFORE INSERT ON private.agency_policy_reviewed_documents FOR EACH ROW EXECUTE FUNCTION private.agency_policy_compute_hash();
REVOKE ALL ON FUNCTION private.agency_policy_compute_hash() FROM PUBLIC,anon,authenticated,service_role;

-- Write-once document/representative metadata; only a one-way revocation is allowed.
CREATE FUNCTION private.agency_policy_immutable_review() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'immutable policy review' USING ERRCODE='42501'; END IF;
 IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR
 (pg_catalog.to_jsonb(NEW)-'revoked_at') IS DISTINCT FROM
 (pg_catalog.to_jsonb(OLD)-'revoked_at') THEN
   RAISE EXCEPTION 'immutable policy review' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER agency_policy_document_immutable BEFORE UPDATE OR DELETE ON private.agency_policy_reviewed_documents FOR EACH ROW EXECUTE FUNCTION private.agency_policy_immutable_review();
CREATE TRIGGER agency_policy_rep_immutable BEFORE UPDATE OR DELETE ON private.agency_policy_representatives FOR EACH ROW EXECUTE FUNCTION private.agency_policy_immutable_review();
CREATE FUNCTION private.agency_policy_evidence_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN RAISE EXCEPTION 'immutable signature evidence' USING ERRCODE='42501'; END $fn$;
CREATE TRIGGER agency_policy_evidence_immutable BEFORE UPDATE OR DELETE ON private.agency_policy_signature_evidence FOR EACH ROW EXECUTE FUNCTION private.agency_policy_evidence_immutable();
REVOKE ALL ON FUNCTION private.agency_policy_immutable_review(),private.agency_policy_evidence_immutable() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.agency_policy_is_owner(target_org uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT auth.uid() IS NOT NULL AND EXISTS (
  SELECT 1 FROM public.organizations o
  JOIN public.organization_members m ON m.organization_id=o.id AND m.user_id=auth.uid() AND m.status='ACTIVE'
  JOIN public.member_roles mr ON mr.organization_member_id=m.id
  JOIN public.roles r ON r.id=mr.role_id AND r.organization_id=o.id AND r.key='ORGANIZATION_OWNER' AND r.active
  WHERE o.id=target_org AND o.status='ACTIVE'
 ) AND public.has_org_permission(target_org,'settings.edit');
$fn$;
REVOKE ALL ON FUNCTION private.agency_policy_is_owner(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Private read returns only a reviewed document for its exact authorized signer.
CREATE FUNCTION public.get_agency_policy_for_signature(target_org uuid,target_document uuid)
RETURNS TABLE(document_id uuid,template_version text,document_text text,document_sha256 text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT d.id,d.template_version,d.document_text,d.document_sha256
 FROM private.agency_policy_reviewed_documents d
 WHERE d.organization_id=target_org AND d.id=target_document AND d.revoked_at IS NULL
 AND d.reviewed_at<=pg_catalog.now() AND EXISTS (
  SELECT 1 FROM private.agency_policy_representatives r WHERE r.organization_id=target_org AND r.user_id=auth.uid()
  AND r.revoked_at IS NULL AND r.verified_at<=pg_catalog.now());
END $fn$;
REVOKE ALL ON FUNCTION public.get_agency_policy_for_signature(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_agency_policy_for_signature(uuid,uuid) TO authenticated;

CREATE FUNCTION public.sign_reviewed_agency_policy(target_org uuid,target_document uuid,expected_sha text,accepted boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 actor uuid:=auth.uid(); claims jsonb:=auth.jwt(); sid uuid; mfa_time timestamptz;
 d private.agency_policy_reviewed_documents%ROWTYPE;
 rep private.agency_policy_representatives%ROWTYPE; evidence_id uuid;
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501'; END IF;
 IF accepted IS DISTINCT FROM true OR expected_sha IS NULL OR expected_sha !~ '^[0-9a-f]{64}$'
 THEN RAISE EXCEPTION 'explicit acceptance and document hash required' USING ERRCODE='22023'; END IF;
 IF claims->>'aal' IS DISTINCT FROM 'aal2' OR coalesce(claims->>'is_anonymous','true')<>'false'
 OR coalesce(claims->>'session_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 THEN RAISE EXCEPTION 'recent multifactor authentication required' USING ERRCODE='42501'; END IF;
 sid:=(claims->>'session_id')::uuid;
 -- Both signed JWT and live Auth session must demonstrate fresh TOTP.
 SELECT max(pg_catalog.to_timestamp((a->>'timestamp')::double precision)) INTO mfa_time
 FROM pg_catalog.jsonb_array_elements(CASE WHEN pg_catalog.jsonb_typeof(claims->'amr')='array' THEN claims->'amr' ELSE '[]'::jsonb END) a
 WHERE a->>'method'='totp' AND a->>'timestamp' ~ '^[0-9]{9,11}$';
 IF mfa_time IS NULL OR mfa_time<pg_catalog.now()-interval '5 minutes' OR mfa_time>pg_catalog.now()
 OR NOT EXISTS (SELECT 1 FROM auth.sessions s JOIN auth.mfa_amr_claims a ON a.session_id=s.id
 WHERE s.id=sid AND s.user_id=actor AND s.aal::text='aal2'
 AND (s.not_after IS NULL OR s.not_after>pg_catalog.now())
 AND a.authentication_method='totp' AND a.updated_at>=pg_catalog.now()-interval '5 minutes')
 THEN RAISE EXCEPTION 'recent multifactor authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO rep FROM private.agency_policy_representatives r WHERE r.organization_id=target_org AND r.user_id=actor
 AND r.revoked_at IS NULL AND r.verified_at<=pg_catalog.now() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'verified representative required' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM private.agency_policy_reviewed_documents WHERE id=target_document AND organization_id=target_org
 AND revoked_at IS NULL AND reviewed_at<=pg_catalog.now() FOR SHARE;
 IF NOT FOUND OR d.document_sha256 IS DISTINCT FROM expected_sha THEN RAISE EXCEPTION 'reviewed document mismatch' USING ERRCODE='42501'; END IF;
 INSERT INTO private.agency_policy_signature_evidence(organization_id,document_id,representative_id,actor_user_id,document_sha256,session_id,mfa_at,acceptance_version)
 VALUES(target_org,d.id,rep.id,actor,d.document_sha256,sid,mfa_time,'agency-policy-acceptance-v1')
 ON CONFLICT(organization_id,document_id,actor_user_id) DO NOTHING RETURNING id INTO evidence_id;
 IF evidence_id IS NULL THEN
  SELECT id INTO STRICT evidence_id FROM private.agency_policy_signature_evidence WHERE organization_id=target_org AND document_id=d.id AND actor_user_id=actor;
 ELSE
  INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
  VALUES(target_org,actor,'agency.policy.signed','agency_policy',d.id,pg_catalog.jsonb_build_object('evidence_id',evidence_id,'document_sha256',d.document_sha256,'template_version',d.template_version));
 END IF;
 RETURN evidence_id;
END $fn$;
REVOKE ALL ON FUNCTION public.sign_reviewed_agency_policy(uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.sign_reviewed_agency_policy(uuid,uuid,text,boolean) TO authenticated;
-- No automatic publication, no modification of private.consignment_policy_approvals,
-- no changes to published policies, public branding, or intake flags.
