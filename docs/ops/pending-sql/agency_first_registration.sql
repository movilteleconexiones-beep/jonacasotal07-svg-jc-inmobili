-- #488: create a paid-plan workspace once, without central approval.
-- Email is verified by Auth. The organization name is only a user-supplied label.
CREATE TABLE IF NOT EXISTS private.agency_signup_registrations (
  user_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.agency_signup_registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.agency_signup_registrations FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.register_my_first_agency(agency_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid();
  clean_name text := btrim(agency_name);
  base_slug text;
  chosen text;
  suffix text;
  org_id uuid;
  attempt integer;
  conflict_name text;
  access_data jsonb;
BEGIN
  IF actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id=actor AND u.email_confirmed_at IS NOT NULL AND NOT u.is_anonymous
  ) THEN RAISE EXCEPTION 'Confirma tu correo antes de registrar la inmobiliaria' USING ERRCODE='42501'; END IF;
  IF clean_name IS NULL OR char_length(clean_name) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'El nombre de la inmobiliaria debe tener entre 2 y 160 caracteres' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('jco-first-agency:'||actor::text,0));
  SELECT registration.organization_id INTO org_id FROM private.agency_signup_registrations registration WHERE registration.user_id=actor;
  IF FOUND THEN
    IF NOT jco_private.billing_owner(org_id) THEN RAISE EXCEPTION 'La cuenta ya registró una inmobiliaria; consulta tus accesos' USING ERRCODE='42501'; END IF;
    SELECT o.slug INTO STRICT chosen FROM public.organizations o WHERE o.id=org_id;
    RETURN jsonb_build_object('organization_id',org_id,'slug',chosen);
  END IF;
  IF EXISTS(SELECT 1 FROM public.organization_members m WHERE m.user_id=actor)
    OR public.is_platform_admin() THEN
    RAISE EXCEPTION 'La cuenta ya tiene un vínculo con la plataforma; utiliza tus accesos existentes' USING ERRCODE='42501';
  END IF;
  base_slug := btrim(regexp_replace(translate(lower(clean_name),'áéíóúüñàèìòùâêîôûäëïöç','aeiouunaeiouaeiouaeioc'),'[^a-z0-9]+','-','g'),'-');
  IF length(base_slug)<2 THEN base_slug:='inmobiliaria-'||substr(replace(actor::text,'-',''),1,8); END IF;
  base_slug:=rtrim(left(base_slug,60),'-');
  IF base_slug IN ('app','acceso','panel','inmobiliaria','super-admin','restablecer-contrasena','readyz','assets','templates','politicas','api','auth','admin','login','registro','www','root','jco','inmojco','jco-inmodigital-global') THEN
    base_slug:=rtrim(left('inmobiliaria-'||base_slug,60),'-');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('jco-first-slug:'||base_slug,0));
  FOR attempt IN 1..101 LOOP
    suffix:=CASE WHEN attempt=1 THEN '' WHEN attempt<101 THEN '-'||attempt::text ELSE '-'||substr(replace(gen_random_uuid()::text,'-',''),1,12) END;
    chosen:=rtrim(left(base_slug,60-length(suffix)),'-')||suffix;
    BEGIN
      org_id:=public.create_organization_with_owner(clean_name,chosen,'CO');
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS conflict_name=CONSTRAINT_NAME;
      IF conflict_name IS DISTINCT FROM 'organizations_slug_key' THEN RAISE; END IF;
      org_id:=NULL;
    END;
  END LOOP;
  IF org_id IS NULL THEN RAISE EXCEPTION 'No se pudo asignar un enlace único; vuelve a intentarlo' USING ERRCODE='23505'; END IF;
  access_data:=public.billing_get_access(org_id);
  IF access_data IS NULL OR access_data->>'requires_payment' IS DISTINCT FROM 'true' OR access_data->>'operational' IS DISTINCT FROM 'false' OR access_data->>'is_test' IS DISTINCT FROM 'false' OR access_data->>'can_manage_billing' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'No se pudo preparar la contratación segura' USING ERRCODE='42501';
  END IF;
  INSERT INTO private.agency_signup_registrations(user_id,organization_id) VALUES(actor,org_id);
  RETURN jsonb_build_object('organization_id',org_id,'slug',chosen);
END;
$$;
REVOKE ALL ON FUNCTION public.register_my_first_agency(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_my_first_agency(text) TO authenticated;
