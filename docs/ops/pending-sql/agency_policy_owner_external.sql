-- Owner-controlled external PDF flow. Structural/receipt checks and owner attestation
-- are NOT independent cryptographic signature verification or legal review.
ALTER TABLE private.agency_policy_external_evidence ADD COLUMN evidence_origin text NOT NULL DEFAULT 'INDEPENDENT_REVIEW' CHECK(evidence_origin IN ('INDEPENDENT_REVIEW','OWNER_ATTESTED'));
CREATE FUNCTION public.can_read_own_agency_policy_pdf(target_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM private.agency_policy_external_uploads u WHERE u.storage_path=target_path AND u.actor_user_id=auth.uid() AND u.received_at IS NOT NULL AND private.agency_policy_is_owner(u.organization_id));
$fn$;
REVOKE ALL ON FUNCTION public.can_read_own_agency_policy_pdf(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.can_read_own_agency_policy_pdf(text) TO authenticated;
CREATE POLICY agency_policy_evidence_owner_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='jco-policy-evidence-private' AND public.can_read_own_agency_policy_pdf(name));
CREATE OR REPLACE FUNCTION public.publish_reviewed_external_agency_policy(target_org uuid,target_document uuid,expected_sha text,expected_pdf_sha text,accepted boolean)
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
 JOIN private.agency_policy_owner_declarations dec ON dec.document_id=ev.document_id AND dec.organization_id=ev.organization_id AND dec.actor_user_id=actor
 JOIN private.agency_policy_representatives rep ON rep.id=dec.representative_id AND rep.organization_id=ev.organization_id
 WHERE ev.evidence_origin='OWNER_ATTESTED' AND ev.reviewer_user_id=actor AND ev.organization_id=target_org AND ev.document_id=target_document AND u.actor_user_id=actor AND rep.user_id=actor AND rep.revoked_at IS NULL AND rep.verified_at<=pg_catalog.now() AND u.received_at IS NOT NULL;
 IF NOT FOUND OR x.pdf_sha256 IS DISTINCT FROM expected_pdf_sha THEN RAISE EXCEPTION 'owner-attested external evidence mismatch' USING ERRCODE='42501'; END IF;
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
 VALUES(target_org,actor,'agency.policy.external_published','agency_policy',target_document,pg_catalog.jsonb_build_object('document_sha256',d.document_sha256,'owner_attested_pdf_sha256',x.pdf_sha256,'session_id',sid,'mfa_at',mfa_time,'url',link));
 RETURN link;
END $fn$;

REVOKE EXECUTE ON FUNCTION public.publish_reviewed_external_agency_policy(uuid,uuid,text,text,boolean) FROM authenticated;
CREATE FUNCTION public.adopt_and_publish_own_external_policy(target_org uuid,draft_text text,expected_sha text,target_upload uuid,pdf_sha text,authority_declared boolean,accepted boolean,external_signed_declared boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); request_id uuid; doc_id uuid; rep_id uuid; final_text text; actual_sha text; link text; u private.agency_policy_external_uploads%ROWTYPE; object_uuid uuid; evidence_uuid uuid;
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) OR authority_declared IS DISTINCT FROM true OR accepted IS DISTINCT FROM true OR external_signed_declared IS DISTINCT FROM true THEN
 RAISE EXCEPTION 'owner authority and explicit acceptance required' USING ERRCODE='42501'; END IF;
 IF draft_text IS NULL OR octet_length(draft_text) NOT BETWEEN 1000 AND 100000
 OR draft_text NOT LIKE 'BORRADOR PARA REVISIÓN — NO APROBADO, NO FIRMADO, NO PUBLICAR%'
 OR draft_text NOT LIKE '%Plantilla candidata CO-INMOBILIARIA-BORRADOR-1%'
 THEN RAISE EXCEPTION 'complete policy template required' USING ERRCODE='22023'; END IF;
 final_text:=private.agency_policy_owner_final_text(draft_text);
 actual_sha:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(final_text,'UTF8')),'hex');
 IF actual_sha IS DISTINCT FROM expected_sha OR final_text !~ '^Política de tratamiento de datos personales — '
 OR final_text ~* '(BORRADOR|NO FIRMADO|NO PUBLICAR|Pendiente de aprobación|Plantilla candidata|Plazos declarados para revisión|SYNTHETIC QA|FICTICIO|privacidad@example[.]com)'
 OR final_text NOT LIKE '%Responsable: % | Identificación: %'
 OR final_text NOT LIKE '%Domicilio y notificaciones: % | Teléfono: %'
 OR final_text NOT LIKE '%Consultas y reclamos: % | Área responsable: %'
 OR final_text NOT LIKE '%10. Vigencia.%'
 THEN RAISE EXCEPTION 'exact final policy required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=target_org AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'active organization required' USING ERRCODE='42501'; END IF;
 request_id:=public.submit_agency_policy_draft(target_org,draft_text);
 IF pdf_sha IS NULL OR pdf_sha !~ '^[0-9a-f]{64}
 SELECT d.document_id INTO doc_id FROM private.agency_policy_owner_declarations d
 WHERE d.organization_id=target_org AND d.draft_request_id=request_id AND d.actor_user_id=actor;
 IF doc_id IS NULL THEN
  SELECT id INTO rep_id FROM private.agency_policy_representatives WHERE organization_id=target_org AND user_id=actor AND revoked_at IS NULL FOR SHARE;
  IF rep_id IS NULL THEN
   INSERT INTO private.agency_policy_representatives(organization_id,user_id,verification_reference)
   VALUES(target_org,actor,'SELF_DECLARED_AUTHORITY — not independently verified') RETURNING id INTO rep_id;
  END IF;
  INSERT INTO private.agency_policy_reviewed_documents(organization_id,template_version,document_text,review_reference)
  VALUES(target_org,'CO-INMOBILIARIA-AUTOGESTION-1',final_text,'OWNER_SELF_REVIEW — no central approval') RETURNING id INTO doc_id;
  INSERT INTO private.agency_policy_owner_declarations(organization_id,document_id,actor_user_id,representative_id,draft_request_id,declaration_version)
  VALUES(target_org,doc_id,actor,rep_id,request_id,'owner-authority-and-content-v1');
 END IF;
 -- Existing signing RPC verifies fresh TOTP against signed JWT AND live Auth session;
 -- failure rolls back the declaration, document, signature, publication and intake.
 IF EXISTS(SELECT 1 FROM private.agency_policy_signature_evidence WHERE document_id=doc_id) THEN RAISE EXCEPTION 'policy already signed electronically' USING ERRCODE='42501'; END IF;
 SELECT id INTO evidence_uuid FROM private.agency_policy_external_evidence WHERE document_id=doc_id AND organization_id=target_org AND upload_id=u.id AND object_id=object_uuid AND pdf_sha256=pdf_sha AND evidence_origin='OWNER_ATTESTED';
 IF evidence_uuid IS NULL THEN
  INSERT INTO private.agency_policy_external_evidence(organization_id,document_id,upload_id,object_id,reviewer_user_id,pdf_sha256,signature_reference,evidence_origin)
  VALUES(target_org,doc_id,u.id,object_uuid,actor,pdf_sha,'OWNER_DECLARED_EXTERNAL_SIGNATURE — not independently verified','OWNER_ATTESTED') RETURNING id INTO evidence_uuid;
 END IF;
 link:=public.publish_reviewed_external_agency_policy(target_org,doc_id,expected_sha,pdf_sha,true);
 PERFORM public.set_agency_public_intake(target_org,true);
 INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES(target_org,actor,'agency.policy.owner_external_adopted','agency_policy',doc_id,pg_catalog.jsonb_build_object('authority','self_declared','document_sha256',actual_sha,'declaration_version','owner-authority-and-content-v1','public_intake_enabled',true,'external_signature','owner_attested','owner_attested_pdf_sha256',pdf_sha));
 RETURN link;
END $fn$;
 THEN RAISE EXCEPTION 'PDF digest required' USING ERRCODE='22023'; END IF;
 SELECT * INTO u FROM private.agency_policy_external_uploads WHERE id=target_upload AND organization_id=target_org AND actor_user_id=actor AND request_id=adopt_and_publish_own_external_policy.request_id AND received_at IS NOT NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'own received upload required' USING ERRCODE='42501'; END IF;
 SELECT o.id INTO object_uuid FROM storage.objects o WHERE o.bucket_id='jco-policy-evidence-private' AND o.name=u.storage_path AND o.metadata->>'mimetype'='application/pdf'
 AND CASE WHEN coalesce(o.metadata->>'size','')~'^[0-9]{1,8}
 SELECT d.document_id INTO doc_id FROM private.agency_policy_owner_declarations d
 WHERE d.organization_id=target_org AND d.draft_request_id=request_id AND d.actor_user_id=actor;
 IF doc_id IS NULL THEN
  SELECT id INTO rep_id FROM private.agency_policy_representatives WHERE organization_id=target_org AND user_id=actor AND revoked_at IS NULL FOR SHARE;
  IF rep_id IS NULL THEN
   INSERT INTO private.agency_policy_representatives(organization_id,user_id,verification_reference)
   VALUES(target_org,actor,'SELF_DECLARED_AUTHORITY — not independently verified') RETURNING id INTO rep_id;
  END IF;
  INSERT INTO private.agency_policy_reviewed_documents(organization_id,template_version,document_text,review_reference)
  VALUES(target_org,'CO-INMOBILIARIA-AUTOGESTION-1',final_text,'OWNER_SELF_REVIEW — no central approval') RETURNING id INTO doc_id;
  INSERT INTO private.agency_policy_owner_declarations(organization_id,document_id,actor_user_id,representative_id,draft_request_id,declaration_version)
  VALUES(target_org,doc_id,actor,rep_id,request_id,'owner-authority-and-content-v1');
 END IF;
 -- Existing signing RPC verifies fresh TOTP against signed JWT AND live Auth session;
 -- failure rolls back the declaration, document, signature, publication and intake.
 link:=public.sign_and_publish_agency_policy(target_org,doc_id,expected_sha,true);
 PERFORM public.set_agency_public_intake(target_org,true);
 INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES(target_org,actor,'agency.policy.owner_adopted','agency_policy',doc_id,pg_catalog.jsonb_build_object('authority','self_declared','document_sha256',actual_sha,'declaration_version','owner-authority-and-content-v1','public_intake_enabled',true));
 RETURN link;
END $fn$;
 THEN (o.metadata->>'size')::integer BETWEEN 5 AND 10485760 ELSE false END;
 IF NOT FOUND THEN RAISE EXCEPTION 'PDF missing' USING ERRCODE='22023'; END IF;
 SELECT d.document_id INTO doc_id FROM private.agency_policy_owner_declarations d
 WHERE d.organization_id=target_org AND d.draft_request_id=request_id AND d.actor_user_id=actor;
 IF doc_id IS NULL THEN
  SELECT id INTO rep_id FROM private.agency_policy_representatives WHERE organization_id=target_org AND user_id=actor AND revoked_at IS NULL FOR SHARE;
  IF rep_id IS NULL THEN
   INSERT INTO private.agency_policy_representatives(organization_id,user_id,verification_reference)
   VALUES(target_org,actor,'SELF_DECLARED_AUTHORITY — not independently verified') RETURNING id INTO rep_id;
  END IF;
  INSERT INTO private.agency_policy_reviewed_documents(organization_id,template_version,document_text,review_reference)
  VALUES(target_org,'CO-INMOBILIARIA-AUTOGESTION-1',final_text,'OWNER_SELF_REVIEW — no central approval') RETURNING id INTO doc_id;
  INSERT INTO private.agency_policy_owner_declarations(organization_id,document_id,actor_user_id,representative_id,draft_request_id,declaration_version)
  VALUES(target_org,doc_id,actor,rep_id,request_id,'owner-authority-and-content-v1');
 END IF;
 -- Existing signing RPC verifies fresh TOTP against signed JWT AND live Auth session;
 -- failure rolls back the declaration, document, signature, publication and intake.
 link:=public.sign_and_publish_agency_policy(target_org,doc_id,expected_sha,true);
 PERFORM public.set_agency_public_intake(target_org,true);
 INSERT INTO public.audit_log(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES(target_org,actor,'agency.policy.owner_adopted','agency_policy',doc_id,pg_catalog.jsonb_build_object('authority','self_declared','document_sha256',actual_sha,'declaration_version','owner-authority-and-content-v1','public_intake_enabled',true));
 RETURN link;
END $fn$;

REVOKE ALL ON FUNCTION public.adopt_and_publish_own_external_policy(uuid,text,text,uuid,text,boolean,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.adopt_and_publish_own_external_policy(uuid,text,text,uuid,text,boolean,boolean,boolean) TO authenticated;
