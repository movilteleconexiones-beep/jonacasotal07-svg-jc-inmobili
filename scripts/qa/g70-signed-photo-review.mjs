import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { addTemporaryQaMember } from './finance96-membership.mjs';
const clone='https://zjgstfgiirgjssnihaam.supabase.co';
assert.equal(process.env.JCO_QA96_SUPABASE_URL,clone);
const key=process.env.JCO_QA96_PUBLISHABLE_KEY,secret=process.env.JCO_QA96_SECRET_KEY;
assert.ok(key?.startsWith('sb_publishable_')&&secret?.startsWith('sb_secret_'));
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(clone,secret,opts);
const checked=r=>{if(r.error)throw Error('QA API '+(r.error.code??r.error.name));return r.data;};
const org=checked(await admin.from('organizations').select('id').eq('slug','sistema-inmobiliario-jco').single()).id;
const billing=checked(await admin.from('organization_billing_access').select('is_test,manual_access_until').eq('organization_id',org).single());
assert.equal(billing.is_test,true);
assert.ok(!billing.manual_access_until||Date.parse(billing.manual_access_until)<=Date.now());
assert.equal(checked(await admin.from('billing_activation_settings').select('production_enabled').eq('id',true).single()).production_enabled,false);
const bucket='jco-consignment-photos';
assert.equal(checked(await admin.storage.getBucket(bucket)).public,false);
const run=randomUUID(),id=randomUUID(),requestId=randomUUID(),photoId=randomUUID(),fileId=randomUUID();
const reference='CON-'+id.toUpperCase();
const folder=org+'/'+id;
const path=folder+'/0-'+fileId;
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2S8AAAAASUVORK5CYII=','base64');
const sha=b=>createHash('sha256').update(b).digest('hex');
const until=new Date(Date.now()+3600000).toISOString();
const records=[];
let accessChanged=false,consignment=false,objectCreated=false,photoCreated=false;
const errors=[];
const cleanup=async(label,fn)=>{try{await fn();}catch{errors.push(label);}};
async function identity(roleKey){
 const client=createClient(clone,key,opts);
 const email='qa-g70-'+randomUUID()+'@example.invalid',password=randomBytes(32).toString('base64url');
 const {user}=checked(await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{qa_suite:'g70-photo-review',qa_run:run}}));
 const record={userId:user.id,memberId:null,client};records.push(record);
 if(roleKey){
  const role=checked(await admin.from('roles').select('id').eq('organization_id',org).eq('key',roleKey).eq('active',true).single());
  await addTemporaryQaMember({admin,orgId:org,userId:user.id,roleId:role.id,record});
 }
 const {session}=checked(await client.auth.signInWithPassword({email,password}));
 assert.ok(session?.access_token);
 return session.access_token;
}
const review=token=>fetch(clone+'/functions/v1/consignment-photo-review',{
 method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
 headers:{'Content-Type':'application/json',apikey:key,Origin:'https://www.inmojco.com',...(token?{Authorization:'Bearer '+token}:{})},
 body:JSON.stringify({consignmentId:id})
});
try{
 let update=admin.from('organization_billing_access').update({manual_access_until:until}).eq('organization_id',org).eq('is_test',true);
 update=billing.manual_access_until===null?update.is('manual_access_until',null):update.eq('manual_access_until',billing.manual_access_until);
 const updated=checked(await update.select('manual_access_until').single());
 accessChanged=true;
 assert.equal(Date.parse(updated.manual_access_until),Date.parse(until));
 // Synthetic isolated fixture; not public intake or an authentic consent receipt.
 checked(await admin.from('property_consignments').insert({id,organization_id:org,request_id:requestId,contact_name:'QA synthetic',contact_phone:'0000000000',payload:{qa_run:run,synthetic:true},status:'NEW'}));
 consignment=true;
 checked(await admin.storage.from(bucket).upload(path,bytes,{contentType:'image/png',upsert:false}));
 objectCreated=true;
 checked(await admin.from('property_consignment_photos').insert({id:photoId,consignment_id:id,position:0,storage_path:path,mime_type:'image/png',byte_size:bytes.length}));
 photoCreated=true;
 const reviewer=await identity('ADMIN');
 const client=await identity('CLIENT');
 const outsider=await identity(null);
 const success=await review(reviewer);
 assert.equal(success.status,200,'Authorized reviewer');
 const body=await success.json();
 assert.equal(body.photos?.length,1);
 assert.equal(body.photos[0].id,photoId);
 assert.equal(body.photos[0].position,0);
 const signed=new URL(body.photos[0].url);
 assert.equal(signed.origin,clone);
 assert.equal(signed.pathname,'/storage/v1/object/sign/'+bucket+'/'+path);
 assert.ok(signed.searchParams.get('token'));
 const downloaded=await fetch(signed,{redirect:'error',signal:AbortSignal.timeout(20000)});
 assert.equal(downloaded.status,200);
 assert.equal(sha(Buffer.from(await downloaded.arrayBuffer())),sha(bytes));
 console.log('PASS reviewer signed URL and exact image bytes');
 for(const [label,token,status] of [['anonymous',null,401],['client',client,404],['outsider',outsider,404]]){
  const denied=await review(token);
  assert.equal(denied.status,status,label);
  const result=await denied.json();
  assert.ok(!result.photos,label+' received photo metadata');
  console.log('PASS denied '+label);
 }
 const direct=await fetch(clone+'/storage/v1/object/public/'+bucket+'/'+path,{redirect:'error',signal:AbortSignal.timeout(20000)});
 assert.ok(!direct.ok,'Private object unexpectedly public');
 console.log('PASS direct public object denied');
}finally{
 for(const r of records){
  await cleanup('signout',async()=>checked(await r.client.auth.signOut({scope:'global'})));
  await cleanup('identity',async()=>{
   const {user}=checked(await admin.auth.admin.getUserById(r.userId));
   assert.equal(user.app_metadata.qa_run,run);
   checked(await admin.auth.admin.updateUserById(user.id,{ban_duration:'876000h'}));
   if(r.memberId)checked(await admin.from('organization_members').delete().eq('id',r.memberId).eq('organization_id',org).eq('user_id',r.userId));
   checked(await admin.auth.admin.deleteUser(user.id));
  });
 }
 if(photoCreated)await cleanup('photo row',async()=>checked(await admin.from('property_consignment_photos').delete().eq('id',photoId).eq('consignment_id',id).eq('storage_path',path)));
 if(objectCreated)await cleanup('private object',async()=>checked(await admin.storage.from(bucket).remove([path])));
 if(consignment)await cleanup('consignment',async()=>checked(await admin.from('property_consignments').delete().eq('id',id).eq('organization_id',org).eq('request_id',requestId).eq('reference',reference)));
 if(accessChanged)await cleanup('access',async()=>{
  checked(await admin.from('organization_billing_access').update({manual_access_until:billing.manual_access_until}).eq('organization_id',org).eq('is_test',true).eq('manual_access_until',until).select('organization_id').single());
 });
 assert.deepEqual(errors,[],'Cleanup failure: '+errors.join(','));
}
assert.equal(checked(await admin.from('property_consignments').select('id').eq('id',id)).length,0);
assert.equal(checked(await admin.from('property_consignment_photos').select('id').eq('id',photoId)).length,0);
assert.equal(checked(await admin.storage.from(bucket).list(folder)).length,0);
assert.deepEqual(checked(await admin.from('organization_billing_access').select('is_test,manual_access_until').eq('organization_id',org).single()),billing);
console.log('PASS 5/5 reviewer scope and private Storage; fixture removed and access restored');
