#!/usr/bin/env bash
set -euo pipefail
test "${PGDATABASE:-}" = jco_rectification_ci
test "${PGHOST:-}" = localhost
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
psql -X -v ON_ERROR_STOP=1 -f security/tests/active_lease_correction_fixture.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261029073612_active_lease_rectification_with_signed_evidence.sql
# Confirm the real legacy RPC can accept two different corrections based on no
# expected snapshot. The second only changes the number, not recorded rent.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
SELECT public.admin_rectify_active_lease('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111110',1700000,'2027-03-29','FIRST-LEGACY','88888888-8888-4888-8888-888888888880','Synthetic first correction for concurrency');
SELECT public.admin_rectify_active_lease('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111110',1700000,'2027-03-29','SECOND-LEGACY','88888888-8888-4888-8888-888888888880','Synthetic second correction for concurrency');
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.audit_log WHERE action='lease.active_rectified')<>2
 OR (SELECT contract_number FROM public.leases WHERE id='11111111-1111-4111-8111-111111111110')<>'SECOND-LEGACY'
 THEN RAISE EXCEPTION 'Legacy behavior changed'; END IF;
END $$;
ROLLBACK;
SQL
psql -X -v ON_ERROR_STOP=1 -f docs/ops/pending-sql/g203_checked_active_lease_rectification.sql
psql -X -v ON_ERROR_STOP=1 -f docs/ops/pending-sql/g203_disable_legacy_active_lease_rectification.sql
snapshot="$(psql -X -At -v ON_ERROR_STOP=1 -c "SELECT jsonb_build_object('updated_at',updated_at,'monthly_rent',monthly_rent,'end_date',end_date,'contract_number',contract_number,'status',status,'property_id',property_id) FROM public.leases WHERE id='11111111-1111-4111-8111-111111111110'")"
cat > "$work/correct.sql" <<'SQL'
\set VERBOSITY verbose
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
SELECT public.admin_rectify_active_lease('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111110',1700000,'2027-03-29',:'contract','88888888-8888-4888-8888-888888888880','Synthetic concurrent correction with signed evidence',:'snapshot'::jsonb);
SELECT pg_sleep(:hold);
COMMIT;
SQL
PGAPPNAME=g203_rectify_a psql -X -v ON_ERROR_STOP=1 -v snapshot="$snapshot" -v contract=FIRST-CHECKED -v hold=8 -f "$work/correct.sql" >"$work/a.log" 2>&1 &
a=$!
# Wait for the first session to finish its RPC and hold the actual row lock.
ready=false
for i in $(seq 1 50); do
 if test "$(psql -X -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='g203_rectify_a' AND wait_event='PgSleep'")" = 1; then ready=true; break; fi
 sleep .1
done
test "$ready" = true
PGAPPNAME=g203_rectify_b psql -X -v ON_ERROR_STOP=1 -v snapshot="$snapshot" -v contract=SECOND-CHECKED -v hold=0 -f "$work/correct.sql" >"$work/b.log" 2>&1 &
b=$!
blocked=false
for i in $(seq 1 50); do
 if test "$(psql -X -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='g203_rectify_b' AND wait_event_type='Lock'")" = 1; then blocked=true; break; fi
 sleep .1
done
wait "$a" || { cat "$work/a.log"; exit 1; }
if wait "$b"; then cat "$work/b.log"; exit 1; fi
test "$blocked" = true
grep -q 'PT409' "$work/b.log" || { cat "$work/b.log"; exit 1; }
psql -X -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM public.audit_log WHERE action='lease.active_rectified')<>1
 OR (SELECT contract_number FROM public.leases WHERE id='11111111-1111-4111-8111-111111111110')<>'FIRST-CHECKED'
 OR (SELECT monthly_rent FROM public.leases WHERE id='11111111-1111-4111-8111-111111111110')<>1700000
 OR (SELECT expected_amount FROM public.rent_payments WHERE id='abababab-abab-4bab-8bab-abababababab')<>1700000
 OR (SELECT paid_amount FROM public.rent_payments WHERE id='abababab-abab-4bab-8bab-abababababab')<>0
 OR EXISTS(SELECT 1 FROM jco_private.active_lease_correction_permits)
 THEN RAISE EXCEPTION 'Checked correction invariants failed'; END IF;
END $$;
SQL
echo 'PASS real RPC row lock observed; stale correction PT409; one audit; no financial rewrite; legacy EXECUTE revoked'
