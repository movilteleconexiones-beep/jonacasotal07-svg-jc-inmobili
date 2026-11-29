#!/usr/bin/env bash
# Never execute against Supabase. Invoked only from the existing guarded PG17 replay.
set -euo pipefail
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && "${JCO_G203_CURRENT_LEDGER_REPLAY:-}" == true ]]
[[ "${1:-}" == jco_migration_104_replay_test ]]
db="$1"
psql_cmd=(psql -X -v ON_ERROR_STOP=1 -h localhost -U postgres -d "$db")
[[ "$("${psql_cmd[@]}" -qAt -c "SHOW server_version_num")" =~ ^17[0-9]{4}$ ]]
[[ "$("${psql_cmd[@]}" -qAt -c "SELECT (SELECT count(*) FROM supabase_migrations.schema_migrations)||'|'||(SELECT count(*) FROM staging_candidate.replayed_versions)||'|'||(SELECT count(*) FROM auth.users)")" == '105|108|0' ]]
node --test tests/g203-applied-migration-provenance.test.mjs
work="$(mktemp -d "$RUNNER_TEMP/g203-ledger.XXXXXX")"
trap 'rm -rf -- "$work"' EXIT
# Pin the three late canonical blobs and the eight historical snapshots. Never
# discover executable paths from the database; this list is explicit.
node --input-type=module > "$work/ordered" <<'JS'
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const canonical=[
 ['20261116052914','g23_public_catalog_keyset_pages','3778f9b13249c7bd364baea8bdf3f7424b18b4b8'],
 ['20261126040850','business_conflict_http_409','28bd9b6247ccae8c6dd121dd8c18a6348c4cfe3e'],
 ['20261126042939','g203_one_trial_per_owner','4d2b716e30ec97bd6337f2d73ce31745e8f51611']
];
const archive=[
 ['20261110062359','privacy_policy_document_receipts_guard','5ddc671d4f2921e7674c99dd9c2fdcfc'],
 ['20261113024259','g08_prod_16_scoped_fk_ownership_guard_atomic_20261112','7e579e24ff3eacbae52477dd8c951a14'],
 ['20261113201924','g10_platform_members_safe_admin_20261113','2a3bed392600329f42ccbc74e78da201'],
 ['20261124054538','g07_private_approvals_and_immutable_consignments_20261124','cfffa327f3f677e154aeca979397105d'],
 ['20261124054553','g07_approved_public_crm_receipt_guard_20261124','1798df2ad2f2298186e19b1767fcb66b'],
 ['20261129082708','g203_checkout_pause_and_admin_reason_five','41fb00c7a322497756e7ef682645a939'],
 ['20261129091943','g203_checked_rectification_phase1','b5e094cb2bb120c87625af0c3637a303'],
 ['20261129093048','g203_checked_rectification_phase2','f81d1c44a4b28ad59e9e6a4d788e254a']
];
const rows=[...canonical.map(([v,n,h])=>[v,'supabase/migrations/'+v+'_'+n+'.sql','sha1',h]),...archive.map(([v,n,h])=>[v,'docs/ops/snapshots/applied-original-'+v+'-'+n+'.sql','md5',h])].sort((a,b)=>a[0].localeCompare(b[0]));
for(const [version,path,algorithm,expected] of rows){
 const body=readFileSync(path);
 const hash=createHash(algorithm);
 if(algorithm==='sha1')hash.update('blob '+body.length+'\0');
 if(hash.update(body).digest('hex')!==expected)throw Error('Source hash drift '+version);
 const transaction=/^BEGIN;\s*$/m.test(body.toString())?'self':'wrap';
 console.log([version,path,transaction].join('|'));
}
JS
[[ "$(wc -l < "$work/ordered")" -eq 11 ]]
n=0
while IFS='|' read -r version file transaction; do
 [[ "$version" =~ ^[0-9]{14}$ && -f "$file" ]]
 if [[ "$version" == '20261124054538' ]]; then
   # Reproduce the historical G07 pre-install freeze in the disposable database,
   # using exact reviewed operational SQL (not ledger entries).
   node --input-type=module <<'JS'
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
for(const [file,expected] of [
 ['security/ops/g07_freeze_public_consignment_until_approved.sql','dc53882a1731a7259df918914b76dd03f744c05d'],
 ['security/ops/g07_freeze_unapproved_public_crm_acl.sql','e6b74ea11841c1d8c22a027164e0396aaf3113e6']
]) {
 const body=readFileSync(file);
 if(createHash('sha1').update('blob '+body.length+'\0').update(body).digest('hex')!==expected)throw Error('G07 freeze provenance drift');
}
JS
   [[ "$("${psql_cmd[@]}" -qAt -c 'SELECT count(*) FROM auth.users')" == 0 ]]
   "${psql_cmd[@]}" -q -c 'UPDATE private.property_intake_sites SET enabled=false WHERE enabled'
   # The historical freeze explicitly preserved this pre-existing service grant.
   # Hosted default ACLs are absent in the local stub. Restore only this
   # documented prerequisite in the empty disposable database, not public access.
   "${psql_cmd[@]}" -q -c "GRANT EXECUTE ON FUNCTION public.submit_property_consignment(text,uuid,jsonb) TO service_role"
   [[ "$("${psql_cmd[@]}" -qAt -c "SELECT has_function_privilege('anon','public.tenant_public_catalog(text)','EXECUTE') AND has_function_privilege('service_role','public.submit_property_consignment(text,uuid,jsonb)','EXECUTE')")" == t ]]
   "${psql_cmd[@]}" -q -f security/ops/g07_freeze_public_consignment_until_approved.sql
   "${psql_cmd[@]}" -q -f security/ops/g07_freeze_unapproved_public_crm_acl.sql
   echo 'PASS G07 historical operational freeze reproduced in disposable PG17 only'
 fi
 if [[ "$version" == '20261129082708' ]]; then
   # Historical release preconditions require a synthetic LIVE config. This is
   # local PG17 without API endpoints, secrets, tenants or gateway calls.
   [[ "$("${psql_cmd[@]}" -qAt -c 'SELECT count(*) FROM public.payment_orders')" == 0 ]]
   "${psql_cmd[@]}" -q -c "UPDATE public.billing_activation_settings SET production_enabled=true,activation_mode='VERIFIED_PAYMENT' WHERE id=true"
 fi
 flags=()
 [[ "$transaction" == self ]] || flags=(-1)
 if ! "${psql_cmd[@]}" "${flags[@]}" -q -f "$file" > "$work/$version.log" 2>&1; then
   echo "FAIL G203 exact archived/canonical replay at $version after $n/11 late bodies" >&2
   tail -n 25 "$work/$version.log" >&2
   exit 1
 fi
 "${psql_cmd[@]}" -q -c "INSERT INTO supabase_migrations.schema_migrations(version) VALUES ('$version'); INSERT INTO staging_candidate.replayed_versions(version,kind) VALUES ('$version','LATE_APPLIED')"
 n=$((n+1))
 echo "PASS G203 late body $n/11 $version"
done < "$work/ordered"
"${psql_cmd[@]}" -q -c "UPDATE public.billing_activation_settings SET production_enabled=false WHERE id=true"
"${psql_cmd[@]}" <<'SQL'
DO $check$
BEGIN
 IF (SELECT count(*) FROM supabase_migrations.schema_migrations)<>116
 OR (SELECT count(*) FROM staging_candidate.replayed_versions)<>119
 OR (SELECT count(*) FROM auth.users)<>0
 OR (SELECT count(*) FROM public.payment_orders)<>0
 OR (SELECT production_enabled FROM public.billing_activation_settings WHERE id=true) IS DISTINCT FROM false
 OR has_function_privilege('authenticated','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('anon','public.admin_rectify_active_lease(uuid,uuid,numeric,date,text,uuid,text,jsonb)','EXECUTE')
 OR to_regclass('private.consignment_policy_approvals') IS NULL
 OR to_regprocedure('private.enforce_approved_policy_on_public_lead_receipt()') IS NULL
 OR to_regclass('public.audit_log_one_trial_per_actor') IS NULL
 THEN RAISE EXCEPTION 'Late ledger postflight failed'; END IF;
END $check$;
SQL
echo 'PASS G203 116 authentic versions + 3 explicit lab prerequisites; no hosted bootstrap or production execution certified'
