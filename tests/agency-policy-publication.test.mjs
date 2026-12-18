import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('publication requires private enablement, exact signed bytes and G07 atomic update',()=>{
 const sql=read('docs/ops/pending-sql/agency_policy_publication.sql');
 assert.match(sql,/private\.agency_policy_publication_config WHERE id AND enabled FOR SHARE/);
 assert.match(sql,/sid:=public\.sign_reviewed_agency_policy/);
 assert.match(sql,/INSERT INTO private\.consignment_policy_approvals/);
 assert.match(sql,/existing external policy requires separate controlled migration/);
 assert.match(sql,/AFTER UPDATE OF revoked_at/);
 assert.doesNotMatch(sql,/INSERT INTO private\.agency_policy_publication_config/);
 assert.doesNotMatch(sql,/UPDATE private\.property_intake_sites/);
});
test('public document serves exact bytes, uses anon only and fails closed',()=>{
 const edge=read('supabase/functions/agency-policy-public/index.ts');
 assert.match(edge,/SUPABASE_ANON_KEY/);
 assert.doesNotMatch(edge,/SERVICE_ROLE/);
 assert.match(edge,/digest!==row.document_sha256/);
 assert.match(edge,/fail\(404/);
 const ui=read('src/modules/settings/AgencyPolicySignature.tsx');
 assert.match(ui,/challengeAndVerify/);
 assert.match(ui,/adopt_and_publish_own_agency_policy/);
 assert.match(ui,/expected_sha:hash/);
 assert.doesNotMatch(ui,/sign_and_publish_agency_policy|sign_reviewed_agency_policy/);
 assert.match(ui,/useState\(false\)/);
});

test('intake activation is explicit and requires exact current signed policy',()=>{
 const sql=read('docs/ops/pending-sql/agency_policy_intake_activation.sql');
 assert.match(sql,/private\.agency_policy_is_owner\(target_org\)/);
 assert.match(sql,/a\.approved_document_sha256=d\.document_sha256/);
 assert.match(sql,/d\.revoked_at IS NULL/);
 assert.match(sql,/JOIN private\.agency_policy_signature_evidence/);
 assert.match(sql,/public\.get_public_property_intake_site\(org_slug\) IS NULL/);
 assert.match(sql,/FROM PUBLIC,anon,authenticated,service_role/);
 assert.match(read('src/modules/settings/AgencyPolicySignature.tsx'),/Habilitar consignaciones/);
});

test('external signed PDF is quarantined and never automatically approved',()=>{
 const sql=read('docs/ops/pending-sql/agency_policy_external_pdf.sql');
 assert.match(sql,/'jco-policy-evidence-private','jco-policy-evidence-private',false,10485760/);
 assert.match(sql,/u.actor_user_id=auth.uid\(\)/);
 assert.match(sql,/private\.agency_policy_is_owner/);
 assert.match(sql,/PENDING_REVIEW/);
 assert.doesNotMatch(sql,/INSERT INTO private\.consignment_policy_approvals|UPDATE private\.property_intake_sites|FOR (SELECT|UPDATE|DELETE|ALL) TO authenticated/);
 const ui=read('src/modules/settings/AgencyPolicySignature.tsx');
 assert.match(ui,/validateSignedLeasePdf\(externalFile\)/);
 assert.match(ui,/Cargar y comprobar PDF firmado/);
 assert.match(ui,/upsert:false/);
});

test('review requires independent platform admin, recent MFA, exact request and real documented verification without signing',()=>{
 const sql=read('docs/ops/pending-sql/agency_policy_review.sql');
 assert.match(sql,/public\.is_platform_admin\(\)/);
 assert.match(sql,/q.actor_user_id=actor/);
 assert.match(sql,/auth\.mfa_amr_claims/);
 assert.match(sql,/q.draft_sha256 IS DISTINCT FROM expected_draft_sha/);
 assert.match(sql,/r.key='ORGANIZATION_OWNER'/);
 assert.match(sql,/FICTICIO/);
 assert.doesNotMatch(sql,/INSERT INTO private\.agency_policy_signature_evidence|INSERT INTO private\.consignment_policy_approvals|UPDATE private\.property_intake_sites/);
 assert.match(read('src/modules/platform/AgencyPolicyReview.tsx'),/Aprobar revisión para firma del titular/);
});

test('MFA enrollment is explicit and account-bound without external QR services',()=>{
 const ui=read('src/components/PolicyMfaEnrollment.tsx');
 assert.match(ui,/supabase\.auth\.mfa\.enroll\(\{factorType:'totp'/);
 assert.match(ui,/data\.user\?\.id!==userId/);
 assert.match(ui,/supabase\.auth\.mfa\.challengeAndVerify/);
 assert.match(ui,/item\?\.status==='verified'/);
 assert.doesNotMatch(ui,/localStorage|sessionStorage|dangerouslySetInnerHTML|console\./);
 assert.match(read('src/modules/settings/AgencyPolicySignature.tsx'),/<PolicyMfaEnrollment/);
 assert.match(read('src/modules/platform/AgencyPolicyReview.tsx'),/<PolicyMfaEnrollment/);
});

test('external review files are accessible only to an independent platform reviewer and forced private download',()=>{
 const sql=read('docs/ops/pending-sql/agency_policy_external_review.sql');
 assert.match(sql,/public\.is_platform_admin\(\)/);
 assert.match(sql,/u\.received_at IS NOT NULL AND u\.actor_user_id<>auth.uid\(\)/);
 assert.match(sql,/bucket_id='jco-policy-evidence-private' AND public\.can_review_agency_policy_pdf\(name\)/);
 assert.doesNotMatch(sql,/INSERT INTO private\.consignment_policy_approvals|UPDATE private\.property_intake_sites|FOR (UPDATE|DELETE|ALL) TO authenticated/);
 const ui=read('src/modules/platform/AgencyPolicyReview.tsx');
 assert.match(ui,/\.download\(file.storage_path\)/);
 assert.match(ui,/crypto\.subtle\.digest\('SHA-256'/);
 assert.doesNotMatch(ui,/createSignedUrl|getPublicUrl|<iframe/);
});

test('external approval and publication are separate, explicit and never expose original PDF',()=>{
 const sql=read('docs/ops/pending-sql/agency_policy_external_publication.sql');
 assert.match(sql,/agency_policy_publication_one_method/);
 assert.match(sql,/public\.review_agency_policy_for_signature/);
 assert.match(sql,/agency_policy_external_no_internal_signature/);
 assert.match(sql,/reviewer_attested_pdf_sha256/);
 assert.match(sql,/auth\.mfa_amr_claims/);
 assert.match(sql,/rep\.user_id=actor AND rep\.revoked_at IS NULL/);
 assert.match(sql,/x\.pdf_sha256 IS DISTINCT FROM expected_pdf_sha/);
 assert.match(sql,/e\.id IS NOT NULL OR x\.id IS NOT NULL/);
 assert.match(read('src/modules/settings/AgencyPolicySignature.tsx'),/adopt_and_publish_own_external_policy/);
 assert.doesNotMatch(read('src/modules/settings/AgencyPolicySignature.tsx'),/publish_reviewed_external_agency_policy/);
 assert.match(read('src/modules/platform/AgencyPolicyReview.tsx'),/review_agency_external_pdf/);
});

test('owner self adoption replaces central approval and enables intake atomically',()=>{
 const sql=read('docs/ops/pending-sql/agency_policy_owner_self_service.sql');
 assert.match(sql,/private\.agency_policy_is_owner\(target_org\)/);
 assert.match(sql,/authority_declared IS DISTINCT FROM true OR accepted IS DISTINCT FROM true/);
 assert.match(sql,/SELF_DECLARED_AUTHORITY/);
 assert.match(sql,/actual_sha IS DISTINCT FROM expected_sha/);
 assert.match(sql,/public\.sign_and_publish_agency_policy\(target_org,doc_id,expected_sha,true\)/);
 assert.match(sql,/public\.set_agency_public_intake\(target_org,true\)/);
 assert.match(sql,/REVOKE EXECUTE ON FUNCTION public\.review_agency_policy_for_signature/);
 assert.doesNotMatch(read('src/modules/platform/SuperAdminModule.tsx'),/<AgencyPolicyReview/);
 assert.match(read('src/modules/settings/AgencyPolicySignature.tsx'),/Firmar, publicar y habilitar/);
});

test('external self-service uses owner scoped immutable receipt and explicit attestation, not central review',()=>{
 const sql=read('docs/ops/pending-sql/agency_policy_owner_external.sql');
 assert.match(sql,/OWNER_ATTESTED/);assert.match(sql,/u.actor_user_id=auth.uid\(\)/);assert.match(sql,/external_signed_declared IS DISTINCT FROM true/);assert.match(sql,/public\.set_agency_public_intake\(target_org,true\)/);
 const ui=read('src/modules/settings/AgencyPolicySignature.tsx');assert.match(ui,/sha!==await digest\(externalFile\)/);assert.match(ui,/adopt_and_publish_own_external_policy/);
});
