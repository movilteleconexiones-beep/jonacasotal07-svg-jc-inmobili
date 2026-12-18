-- #410. Requires the verified hosted billing_create_order revision.
-- Run atomically. No business authorization is seeded by this migration.
-- A privileged operator records a reviewed period only after verifying the
-- seller's status, final COP prices, invoice setup and validity of numbering.
-- Store only a SHA-256 digest of the private evidence. Never commit the file.
-- For a different tax treatment update billing and checkout disclosures first.
SET LOCAL lock_timeout = '3s';
CREATE TABLE private.billing_fiscal_periods (
  fiscal_year integer PRIMARY KEY CHECK (fiscal_year BETWEEN 2027 AND 9999),
  valid_from date NOT NULL,
  valid_through date NOT NULL,
  treatment text NOT NULL CHECK (treatment = 'CO_NO_IVA_EINVOICE'),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by name NOT NULL DEFAULT session_user,
  revoked_at timestamptz,
  CHECK (isfinite(valid_from) AND isfinite(valid_through)
    AND valid_from <= valid_through AND extract(year from valid_from) = fiscal_year
    AND extract(year from valid_through) = fiscal_year)
);
ALTER TABLE private.billing_fiscal_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.billing_fiscal_periods FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.billing_fiscal_covered(at_time timestamptz)
RETURNS boolean LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path = ''
AS $covered$
  WITH local_day AS (SELECT (at_time AT TIME ZONE 'America/Bogota')::date AS d)
  SELECT d < date '2027-01-01' OR EXISTS (
    SELECT 1 FROM private.billing_fiscal_periods p
    WHERE p.fiscal_year = extract(year from d) AND d BETWEEN p.valid_from AND p.valid_through
      AND p.revoked_at IS NULL AND p.treatment = 'CO_NO_IVA_EINVOICE'
  ) FROM local_day
$covered$;
REVOKE ALL ON FUNCTION private.billing_fiscal_covered(timestamptz) FROM PUBLIC, anon, authenticated, service_role;

DO $patch$
DECLARE
  target regprocedure := 'public.billing_create_order(uuid,uuid,text,uuid)'::regprocedure;
  original text := pg_get_functiondef(target);
  old_guard text := $old$IF (now() AT TIME ZONE 'America/Bogota')::date >= date '2027-01-01'$old$;
  new_guard text := 'IF NOT private.billing_fiscal_covered(now())';
BEGIN
  IF md5(original) <> '2f1f55515c9f80b088d9e221459d9bbb'
     OR array_length(string_to_array(original,old_guard),1) <> 2 THEN
    RAISE EXCEPTION 'Unexpected billing_create_order revision, review before applying';
  END IF;
  EXECUTE replace(original,old_guard,new_guard);
  IF pg_get_functiondef(target) <> replace(original,old_guard,new_guard) OR
     NOT private.billing_fiscal_covered(timestamptz '2027-01-01 04:59:59+00') OR
     private.billing_fiscal_covered(timestamptz '2027-01-01 05:00:00+00') OR
     has_function_privilege('anon',target,'execute') OR
     NOT has_function_privilege('authenticated',target,'execute') THEN
    RAISE EXCEPTION 'Fiscal cutover or checkout permissions changed unexpectedly';
  END IF;
END $patch$;
