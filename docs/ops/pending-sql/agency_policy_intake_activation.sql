-- Candidate: explicit owner-controlled intake activation after policy publication.
-- Apply only after the signature/publication migration; no data changes at installation.
CREATE FUNCTION public.set_agency_public_intake(target_org uuid, desired_enabled boolean)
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
  JOIN private.agency_policy_signature_evidence e ON e.id=p.signature_id AND e.document_id=d.id AND e.organization_id=d.organization_id AND e.document_sha256=d.document_sha256
  WHERE a.organization_id=target_org AND a.revoked_at IS NULL AND d.revoked_at IS NULL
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
