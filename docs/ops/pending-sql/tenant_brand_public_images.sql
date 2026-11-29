-- Additive, isolated public storage for explicitly published brand images only.
-- No change to private document, property or consignment buckets.
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('jco-brand-public','jco-brand-public',true,5242880,ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT (id) DO NOTHING;
DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='jco-brand-public'
    AND public AND file_size_limit=5242880
    AND allowed_mime_types @> ARRAY['image/png','image/jpeg','image/webp']
    AND cardinality(allowed_mime_types)=3) THEN
    RAISE EXCEPTION 'Unexpected brand image bucket configuration';
  END IF;
END $guard$;
CREATE POLICY jco_brand_public_insert ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id='jco-brand-public' AND auth.uid() IS NOT NULL
  AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(logo|hero)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](png|jpg|webp)$'
  AND EXISTS (SELECT 1 FROM public.organizations o
    WHERE o.id::text=split_part(objects.name,'/',1) AND o.status='ACTIVE'
      AND public.is_org_member(o.id) AND public.has_org_permission(o.id,'settings.edit'))
);
-- Public URL serving is intentional; no anonymous list/write, no client overwrite/delete.
-- Old objects can be reviewed and removed via Storage API after confirming no references.
