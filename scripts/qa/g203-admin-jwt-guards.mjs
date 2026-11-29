import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { addTemporaryQaMember } from './finance96-membership.mjs';

const clone = 'https://zjgstfgiirgjssnihaam.supabase.co';
assert.equal(process.env.JCO_QA96_SUPABASE_URL, clone);
const key = process.env.JCO_QA96_PUBLISHABLE_KEY;
const secret = process.env.JCO_QA96_SECRET_KEY;
assert.ok(key?.startsWith('sb_publishable_') && secret?.startsWith('sb_secret_'));
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(clone, secret, opts);
const checked = r => { if (r.error) throw Error('QA API ' + r.error.code); return r.data; };
const org = checked(await admin.from('organizations').select('id')
  .eq('slug', 'sistema-inmobiliario-jco').single()).id;
const flags = checked(await admin.from('organization_billing_access').select('is_test')
  .eq('organization_id', org).single());
assert.equal(flags.is_test, true);
const settings = checked(await admin.from('billing_activation_settings')
  .select('production_enabled,production_checkout_paused').eq('id', true).single());
assert.deepEqual(settings, {production_enabled:false,production_checkout_paused:false});
const plans = checked(await admin.from('plans').select('id,code')
  .in('code', ['BASIC','LIFETIME']).eq('active', true));
const basic = plans.find(p => p.code === 'BASIC')?.id;
const lifetime = plans.find(p => p.code === 'LIFETIME')?.id;
assert.ok(basic && lifetime);
const foreign = checked(await admin.from('organizations').select('id')
  .eq('slug', 'qa-finance-96-foreign-20261113').single()).id;
assert.equal(checked(await admin.from('organization_billing_access').select('is_test')
  .eq('organization_id', foreign).single()).is_test, true);
assert.notEqual(org, foreign);
const run = randomUUID();
const target = randomUUID();
const tests = o => [
 ['billing_admin_action',{target_org:o,action:'APPROVE',reason:'QA negative authorization',target_plan:basic}],
 ['billing_admin_action',{target_org:o,action:'GRANT_LIFETIME',reason:'QA negative authorization',target_plan:lifetime}],
 ['billing_admin_action',{target_org:o,action:'SUSPEND',reason:'QA negative authorization',target_plan:null}],
 ['billing_admin_action',{target_org:o,action:'MARK_TEST',reason:'QA negative authorization',target_plan:null}],
 ['admin_cancel_lease_draft',{target_org:o,target_lease:target,reason:'QA negative authorization'}],
 ['admin_correct_lease_draft',{target_org:o,target_lease:target,target_property:target,target_tenant:target,target_owner:null,target_monthly_rent:1000,target_start:'2026-11-01',target_end:'2026-12-01',target_contract_number:'QA',reason:'QA negative authorization'}],
 ['admin_finish_lease_and_release',{target_org:o,target_lease:target,effective_date:'2026-11-29',justification:'QA negative authorization',handover_confirmed:true,acknowledge_pending_financials:false}],
 ['admin_rectify_active_lease',{target_org:o,target_lease:target,corrected_rent:1000,corrected_end_date:'2026-12-01',corrected_contract_number:'QA',supporting_signed_document:target,correction_reason:'QA negative authorization'}],
];
const snapshot = async () => {
  const ids = [org, foreign];
  const out = {};
  for (const [table, field] of [['organizations','id'],['organization_billing_access','organization_id'],['subscriptions','organization_id'],['organization_licenses','organization_id'],['payment_orders','organization_id']]) {
    out[table] = checked(await admin.from(table).select('*').in(field, ids).order('id' === field ? 'id' : field));
    out[table].sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  return out;
};
const original = await snapshot();
let passed = 0;
for (const roleKey of ['ORGANIZATION_OWNER','CLIENT']) {
  const role = checked(await admin.from('roles').select('id').eq('organization_id',org)
    .eq('key',roleKey).eq('active',true).single());
  const record = {userId:null,memberId:null};
  const email = 'qa-g203-' + randomUUID() + '@example.invalid';
  const password = randomBytes(32).toString('base64url');
  const client = createClient(clone,key,opts);
  try {
    const {user} = checked(await admin.auth.admin.createUser({email,password,email_confirm:true,
      app_metadata:{qa_suite:'g203-admin-guards',qa_run:run}}));
    record.userId = user.id;
    await addTemporaryQaMember({admin,orgId:org,userId:user.id,roleId:role.id,record});
    const {session} = checked(await client.auth.signInWithPassword({email,password}));
    assert.ok(session?.access_token);
    assert.equal(checked(await client.rpc('is_platform_admin')),false);
    const guard = await client.from('billing_activation_settings').update({production_checkout_paused:false}).eq('id',true).select('id');
    assert.ok(guard.error || guard.data?.length===0,'Unexpected settings write access');
    for (const [name,args] of [...tests(org),...tests(foreign)]) {
      const result = await client.rpc(name,args);
      assert.equal(result.error?.code,'42501',roleKey + ' denied ' + name);
      passed++;
    }
    console.log('PASS '+roleKey+': 16 signed JWT RPC denials; pause update denied');
  } finally {
    await client.auth.signOut({scope:'global'});
    if (record.userId) {
      const {user} = checked(await admin.auth.admin.getUserById(record.userId));
      assert.equal(user.app_metadata.qa_run,run);
      checked(await admin.auth.admin.updateUserById(user.id,{ban_duration:'876000h'}));
      if(record.memberId) checked(await admin.from('organization_members').delete()
        .eq('id',record.memberId).eq('organization_id',org).eq('user_id',user.id));
      assert.equal(checked(await admin.from('organization_members').select('id').eq('user_id',user.id)).length,0);
      checked(await admin.auth.admin.deleteUser(user.id));
    }
  }
}
assert.equal(passed,32);
assert.deepEqual(await snapshot(),original);
console.log('PASS 32/32 real JWT denials; commercial and billing snapshot unchanged; temporary users removed');
