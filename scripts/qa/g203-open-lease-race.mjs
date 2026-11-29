import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createClient} from '@supabase/supabase-js';
import {addTemporaryQaMember} from './finance96-membership.mjs';
const clone='https://zjgstfgiirgjssnihaam.supabase.co';
assert.equal(process.env.JCO_QA96_SUPABASE_URL,clone);
const key=process.env.JCO_QA96_PUBLISHABLE_KEY,secret=process.env.JCO_QA96_SECRET_KEY;
assert.ok(key?.startsWith('sb_publishable_')&&secret?.startsWith('sb_secret_'));
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(clone,secret,opts);
const clients=[createClient(clone,key,opts),createClient(clone,key,opts)];
const checked=r=>{if(r.error)throw Error('QA API '+(r.error.code??r.error.name));return r.data;};
const org=checked(await admin.from('organizations').select('id').eq('slug','sistema-inmobiliario-jco').single()).id;
const original=checked(await admin.from('organization_billing_access').select('is_test,manual_access_until').eq('organization_id',org).single());
assert.equal(original.is_test,true);
assert.ok(!original.manual_access_until||Date.parse(original.manual_access_until)<=Date.now());
assert.equal(checked(await admin.from('billing_activation_settings').select('production_enabled').eq('id',true).single()).production_enabled,false);
const template=checked(await admin.from('properties').select('property_type').eq('organization_id',org).eq('operation_type','RENT').limit(1).single());
const run=randomUUID(),property=randomUUID(),ids=[randomUUID(),randomUUID()],code='QA-'+run;
const record={userId:null,memberId:null};
const until=new Date(Date.now()+3600000).toISOString();
let accessChanged=false,propertyCreated=false;
const cleanupErrors=[];
const cleanup=async(label,fn)=>{try{await fn();}catch{cleanupErrors.push(label);}};
try{
 let q=admin.from('organization_billing_access').update({manual_access_until:until}).eq('organization_id',org).eq('is_test',true);
 q=original.manual_access_until===null?q.is('manual_access_until',null):q.eq('manual_access_until',original.manual_access_until);
 const changed=checked(await q.select('manual_access_until').single());accessChanged=true;
 assert.equal(Date.parse(changed.manual_access_until),Date.parse(until));
 checked(await admin.from('properties').insert({id:property,organization_id:org,code,title:'QA synthetic open lease race',property_type:template.property_type,operation_type:'RENT',status:'DRAFT',price:1000000,currency:'COP'}));
 propertyCreated=true;
 const role=checked(await admin.from('roles').select('id').eq('organization_id',org).eq('key','ADMIN').eq('active',true).single());
 const email='qa-g203-lease-'+run+'@example.invalid',password=randomBytes(32).toString('base64url');
 const {user}=checked(await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{qa_suite:'g203-open-lease-race',qa_run:run}}));
 record.userId=user.id;
 await addTemporaryQaMember({admin,orgId:org,userId:user.id,roleId:role.id,record});
 const sessions=await Promise.all(clients.map(c=>c.auth.signInWithPassword({email,password})));
 const tokens=sessions.map(r=>checked(r).session.access_token);
 assert.ok(tokens.every(Boolean));assert.notEqual(tokens[0],tokens[1]);
 const result=await Promise.all(clients.map(async(c,i)=>{
  const start=performance.now();
  const r=await c.from('leases').insert({id:ids[i],organization_id:org,property_id:property,contract_number:code+'-'+i,start_date:'2026-12-01',end_date:'2027-11-30',monthly_rent:1000000,status:'DRAFT'}).select('id').single();
  return {start,end:performance.now(),error:r.error?.code??null,id:r.data?.id??null};
 }));
 assert.ok(Math.max(...result.map(r=>r.start))<Math.min(...result.map(r=>r.end)),'HTTP requests did not overlap');
 assert.equal(result.filter(r=>r.error===null).length,1);
 assert.equal(result.filter(r=>r.error==='23505').length,1);
 const rows=checked(await admin.from('leases').select('id,status,contract_number').eq('organization_id',org).eq('property_id',property));
 assert.equal(rows.length,1);assert.equal(rows[0].status,'DRAFT');assert.ok(ids.includes(rows[0].id));
 console.log('PASS: overlapping authenticated HTTP inserts, one draft and one unique violation 23505');
}finally{
 if(propertyCreated)await cleanup('fixtures',async()=>{
  const owned=checked(await admin.from('leases').select('id,status,contract_number').eq('organization_id',org).eq('property_id',property));
  assert.ok(owned.every(r=>ids.includes(r.id)&&r.status==='DRAFT'&&r.contract_number.startsWith(code+'-')));
  checked(await admin.from('leases').delete().eq('organization_id',org).eq('property_id',property).in('id',ids).eq('status','DRAFT'));
  assert.equal(checked(await admin.from('leases').select('id').eq('property_id',property)).length,0);
  checked(await admin.from('properties').delete().eq('organization_id',org).eq('id',property).eq('code',code).eq('status','DRAFT'));
  assert.equal(checked(await admin.from('properties').select('id').eq('id',property)).length,0);
 });
 if(record.userId)await cleanup('auth',async()=>{
  await Promise.allSettled(clients.map(c=>c.auth.signOut({scope:'global'})));
  const {user}=checked(await admin.auth.admin.getUserById(record.userId));assert.equal(user.app_metadata.qa_run,run);
  checked(await admin.auth.admin.updateUserById(user.id,{ban_duration:'876000h'}));
  if(record.memberId)checked(await admin.from('organization_members').delete().eq('organization_id',org).eq('id',record.memberId).eq('user_id',user.id));
  checked(await admin.auth.admin.deleteUser(user.id));
 });
 if(accessChanged)await cleanup('access',async()=>{
  checked(await admin.from('organization_billing_access').update({manual_access_until:original.manual_access_until}).eq('organization_id',org).eq('is_test',true).eq('manual_access_until',until).select('organization_id').single());
 });
 assert.deepEqual(cleanupErrors,[]);
}
assert.deepEqual(checked(await admin.from('organization_billing_access').select('is_test,manual_access_until').eq('organization_id',org).single()),original);
console.log('PASS cleanup: synthetic property and draft deleted, account removed, access restored');
