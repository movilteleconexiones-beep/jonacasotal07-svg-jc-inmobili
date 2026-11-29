import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createClient} from '@supabase/supabase-js';
const clone='https://zjgstfgiirgjssnihaam.supabase.co';
assert.equal(process.env.JCO_QA96_SUPABASE_URL,clone);
const secret=process.env.JCO_QA96_SECRET_KEY;
assert.ok(secret?.startsWith('sb_secret_'));
const make=()=>createClient(clone,secret,{auth:{persistSession:false,autoRefreshToken:false}});
const admin=make(),clients=[make(),make()];
const checked=r=>{if(r.error)throw Error('QA API '+(r.error.code??r.error.name));return r.data;};
const settings=checked(await admin.from('billing_activation_settings').select('production_enabled,sandbox_enabled,activation_mode').eq('id',true).single());
assert.deepEqual(settings,{production_enabled:false,sandbox_enabled:true,activation_mode:'VERIFIED_PAYMENT'});
const source=checked(await admin.from('organizations').select('id').eq('slug','sistema-inmobiliario-jco').single()).id;
assert.equal(checked(await admin.from('organization_billing_access').select('is_test').eq('organization_id',source).single()).is_test,true);
const template=checked(await admin.from('payment_orders').select('plan_id,created_by,permission_keys,terms_version_id').eq('organization_id',source).eq('environment','sandbox').eq('status','APPROVED').limit(1).single());
const plan=checked(await admin.from('plans').select('price,code,currency,billing_cycle,active').eq('id',template.plan_id).single());
assert.equal(plan.code,'BASIC');assert.equal(plan.currency,'COP');assert.equal(plan.billing_cycle,'MONTHLY');assert.equal(plan.active,true);
const org=randomUUID(),run=randomUUID(),slug='qa-activation-race-'+run,id=randomUUID(),ref='QA-ACTIVATION-RACE-'+run,tx='QA-ACTIVATION-TX-'+run;
const hash=s=>createHash('sha256').update(s).digest('hex'),event=hash(run),payload=hash('synthetic-'+run);
const now=new Date(),end=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,15)),next=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,15));
const snapshot=async()=>checked(await admin.from('subscriptions').select('*').neq('organization_id',org).order('id'));
const baseline=await snapshot();
let created=false,orderCreated=false;
try{
 checked(await admin.from('organizations').insert({id:org,name:'QA isolated activation race',slug,status:'ACTIVE',plan_id:template.plan_id}));created=true;
 checked(await admin.from('organization_billing_access').update({is_test:true}).eq('organization_id',org).select('organization_id').single());
 assert.equal(checked(await admin.from('organization_billing_access').select('is_test').eq('organization_id',org).single()).is_test,true);
 checked(await admin.from('subscriptions').insert({organization_id:org,plan_id:template.plan_id,status:'ACTIVE',billing_mode:'SAAS_MONTHLY',current_period_start:now.toISOString(),current_period_end:end.toISOString()}));
 checked(await admin.from('payment_orders').insert({...template,id,organization_id:org,idempotency_key:randomUUID(),billing_mode:'SAAS_MONTHLY',environment:'sandbox',reference:ref,amount_in_cents:Math.round(Number(plan.price)*100),currency:'COP',expires_at:new Date(Date.now()+1200000).toISOString()}));orderCreated=true;
 const args={p_reference:ref,p_transaction_id:tx,p_amount_in_cents:Math.round(Number(plan.price)*100),p_currency:'COP',p_status:'APPROVED',p_environment:'sandbox',p_event_id:event,p_payload_sha256:payload};
 const calls=await Promise.all(clients.map(async c=>{const start=performance.now();const r=await c.rpc('process_verified_payment_event',args);return {start,end:performance.now(),data:r.data,error:r.error?.code??null};}));
 assert.ok(Math.max(...calls.map(c=>c.start))<Math.min(...calls.map(c=>c.end)),'HTTP requests did not overlap');
 assert.deepEqual(calls.map(c=>c.error),[null,null]);assert.deepEqual(calls.map(c=>c.data).sort(),['duplicate','processed']);
 const order=checked(await admin.from('payment_orders').select('status,fulfillment_status,provider_transaction_id').eq('id',id).single());
 assert.deepEqual(order,{status:'APPROVED',fulfillment_status:'APPLIED',provider_transaction_id:tx});
 const events=checked(await admin.from('payment_events').select('provider_event_id').eq('payment_order_id',id));assert.deepEqual(events,[{provider_event_id:event}]);
 const subscription=checked(await admin.from('subscriptions').select('status,plan_id,current_period_end').eq('organization_id',org).single());
 assert.equal(subscription.status,'ACTIVE');assert.equal(subscription.plan_id,template.plan_id);assert.equal(Date.parse(subscription.current_period_end),next.getTime());
 const license=checked(await admin.from('organization_licenses').select('license_type,status,ends_at').eq('organization_id',org).single());
 assert.equal(license.license_type,'SAAS');assert.equal(license.status,'ACTIVE');assert.equal(Date.parse(license.ends_at),next.getTime());
 const audits=checked(await admin.from('audit_log').select('id').eq('organization_id',org).eq('entity_id',id).eq('action','billing.payment_activated'));assert.equal(audits.length,1);
 assert.deepEqual(await snapshot(),baseline);
 console.log('PASS overlapping HTTP active order: processed + duplicate, one event, one activation, exactly one month, other subscriptions unchanged');
}finally{
 if(created){
  const owned=checked(await admin.from('organizations').select('id,slug,name').eq('id',org).single());
  assert.equal(owned.slug,slug);assert.equal(owned.name,'QA isolated activation race');
  assert.equal(checked(await admin.from('organization_billing_access').select('is_test').eq('organization_id',org).single()).is_test,true);
  assert.equal(checked(await admin.from('organization_members').select('id').eq('organization_id',org)).length,0);
  const orders=checked(await admin.from('payment_orders').select('id,reference,environment').eq('organization_id',org));
  assert.ok(orders.every(o=>o.id===id&&o.reference===ref&&o.environment==='sandbox'));
  if(orderCreated){
   checked(await admin.from('payment_events').delete().eq('payment_order_id',id).eq('provider_event_id',event).eq('provider_transaction_id',tx));
   assert.equal(checked(await admin.from('payment_events').select('id').eq('payment_order_id',id)).length,0);
   checked(await admin.from('payment_orders').delete().eq('id',id).eq('organization_id',org).eq('reference',ref).eq('environment','sandbox'));
  }
  checked(await admin.from('organizations').delete().eq('id',org).eq('slug',slug));
  assert.equal(checked(await admin.from('organizations').select('id').eq('id',org)).length,0);
  assert.equal(checked(await admin.from('payment_orders').select('id').eq('id',id)).length,0);
  assert.equal(checked(await admin.from('subscriptions').select('id').eq('organization_id',org)).length,0);
  assert.equal(checked(await admin.from('organization_licenses').select('id').eq('organization_id',org)).length,0);
  console.log('CLEANUP PASS: isolated tenant and all synthetic billing data removed');
 }
}
assert.deepEqual(await snapshot(),baseline);
