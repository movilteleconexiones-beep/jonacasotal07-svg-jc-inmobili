import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('no legacy client signup/signature entry point remains',()=>{
 const sql=read('docs/ops/pending-sql/self_service_legacy_acl.sql');
 for(const sig of ['create_organization_with_owner(text,text)','create_organization_with_owner(text,text,text)','sign_reviewed_agency_policy(uuid,uuid,text,boolean)','sign_and_publish_agency_policy(uuid,uuid,text,boolean)']) {
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.'+sig+' FROM PUBLIC, anon, authenticated;'));
 }
 assert.match(sql,/Unexpected self-service grant/);
 const auth=read('src/core/auth-context.tsx');
 const ui=read('src/modules/settings/AgencyPolicySignature.tsx');
 assert.doesNotMatch(auth,/rpc\('create_organization_with_owner'/);
 assert.doesNotMatch(ui,/rpc\('(sign_reviewed_agency_policy|sign_and_publish_agency_policy|publish_reviewed_external_agency_policy)'/);
 assert.match(auth,/register_my_first_agency/);
 assert.match(ui,/adopt_and_publish_own_agency_policy/);
 assert.match(ui,/adopt_and_publish_own_external_policy/);
 assert.match(ui,/Consultar publicación registrada/);
});
