-- Candidate: independent central approval removed. The tenant owner declares authority;
-- authenticated account control is not independent verification of legal representation.
-- Append after agency_policy_external_publication.sql.
CREATE TABLE private.agency_policy_owner_declarations(
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 organization_id uuid NOT NULL,
 document_id uuid NOT NULL UNIQUE,
 actor_user_id uuid NOT NULL,
 representative_id uuid NOT NULL,
 draft_request_id uuid NOT NULL REFERENCES private.agency_policy_draft_requests(id),
 declaration_version text NOT NULL CHECK(declaration_version='owner-authority-and-content-v1'),
 declared_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,draft_request_id,actor_user_id),
 FOREIGN KEY(document_id,organization_id) REFERENCES private.agency_policy_reviewed_documents(id,organization_id),
 FOREIGN KEY(representative_id,organization_id,actor_user_id) REFERENCES private.agency_policy_representatives(id,organization_id,user_id)
);
ALTER TABLE private.agency_policy_owner_declarations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.agency_policy_owner_declarations FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER agency_policy_owner_declaration_immutable BEFORE UPDATE OR DELETE ON private.agency_policy_owner_declarations FOR EACH ROW EXECUTE FUNCTION private.agency_policy_evidence_immutable();

CREATE FUNCTION private.agency_policy_owner_final_text(draft_text text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(draft_text,'BORRADOR PARA REVISIÓN — NO APROBADO, NO FIRMADO, NO PUBLICAR

',''),'Plantilla candidata CO-INMOBILIARIA-BORRADOR-1 (derivada de la política inmobiliaria v1.2 de INMOJCO, no de su firma).

','Versión de plantilla CO-INMOBILIARIA-AUTOGESTION-1.

'),'Plazos declarados para revisión: ','Plazos de conservación declarados: '),'Pendiente de aprobación auténtica y publicación efectiva por su propio responsable.','Rige desde su adopción y publicación por su responsable.'),'Este borrador no acredita matrícula ni habilitación comercial.','Esta política no acredita matrícula ni habilitación comercial.'),'Marco de referencia de la plantilla:','Marco de referencia:'),' Validar normas vigentes, finalidades y obligaciones específicas antes de aprobación.','');
$fn$;
REVOKE ALL ON FUNCTION private.agency_policy_owner_final_text(text) FROM PUBLIC,anon,authenticated,service_role;

-- Central approval API is no longer available to users. Existing evidence remains preserved.
REVOKE EXECUTE ON FUNCTION public.review_agency_policy_for_signature(uuid,uuid,text,text,text,text,boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.review_agency_external_pdf(uuid,uuid,uuid,text,text,text,text,text,text,boolean) FROM authenticated;

CREATE FUNCTION public.adopt_and_publish_own_agency_policy(target_org uuid,draft_text text,expected_sha text,authority_declared boolean,accepted boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); request_id uuid; doc_id uuid; rep_id uuid; final_text text; actual_sha text; link text;
BEGIN
 IF NOT private.agency_policy_is_owner(target_org) OR authority_declared IS DISTINCT FROM true OR accepted IS DISTINCT FROM true THEN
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
REVOKE ALL ON FUNCTION public.adopt_and_publish_own_agency_policy(uuid,text,text,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.adopt_and_publish_own_agency_policy(uuid,text,text,boolean,boolean) TO authenticated;
