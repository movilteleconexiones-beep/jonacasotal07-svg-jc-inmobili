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
const bucket='jco-brand-public';
assert.equal(checked(await admin.from('billing_activation_settings').select('production_enabled').eq('id',true).single()).production_enabled,false);
const cfg=checked(await admin.storage.getBucket(bucket));
assert.equal(cfg.public,true);
assert.equal(Number(cfg.file_size_limit),5242880);
assert.deepEqual([...cfg.allowed_mime_types].sort(),['image/jpeg','image/png','image/webp']);
const org=checked(await admin.from('organizations').select('id').eq('slug','sistema-inmobiliario-jco').single()).id;
const lifetime=checked(await admin.from('organizations').select('id').eq('slug','jco-inmodigital-global').single()).id;
const billing=checked(await admin.from('organization_billing_access').select('is_test,manual_access_until').eq('organization_id',org).single());
assert.equal(billing.is_test,true);
assert.ok(!billing.manual_access_until||Date.parse(billing.manual_access_until)<=Date.now());
const run=randomUUID(),until=new Date(Date.now()+3600000).toISOString();
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2S8AAAAASUVORK5CYII=','base64');
const hash=b=>createHash('sha256').update(b).digest('hex');
const identities=[],paths=new Set(),errors=[];
let accessChanged=false;
const cleanup=async(label,fn)=>{try{await fn();}catch{errors.push(label);}};
async function identity(orgId,roleKey){
 const client=createClient(clone,key,opts);
 const email='qa-brand-'+randomUUID()+'@example.invalid',password=randomBytes(32).toString('base64url');
 const {user}=checked(await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{qa_suite:'brand-upload',qa_run:run}}));
 const record={userId:user.id,memberId:null,orgId,client};identities.push(record);
 if(roleKey){
  const role=checked(await admin.from('roles').select('id').eq('organization_id',orgId).eq('key',roleKey).eq('active',true).single());
  await addTemporaryQaMember({admin,orgId,userId:user.id,roleId:role.id,record});
 }
 const {session}=checked(await client.auth.signInWithPassword({email,password}));
 assert.ok(session?.access_token);
 return client;
}
const path=(orgId,kind,ext='png')=>{const p=orgId+'/'+kind+'/'+randomUUID()+'.'+ext;paths.add(p);return p;};
async function allow(client,p,label){
 const store=client.storage.from(bucket);
 checked(await store.upload(p,bytes,{contentType:'image/png',upsert:false}));
 const url=new URL(store.getPublicUrl(p).data.publicUrl);
 assert.equal(url.origin,clone);
 assert.equal(url.pathname,'/storage/v1/object/public/'+bucket+'/'+p);
 const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
 assert.equal(res.status,200,label);
 assert.equal(hash(Buffer.from(await res.arrayBuffer())),hash(bytes),label);
 console.log('PASS '+label);
}
async function deny(client,p,label,contentType='image/png'){
 const response=await client.storage.from(bucket).upload(p,bytes,{contentType,upsert:false});
 assert.ok(response.error,label+' unexpectedly allowed');
 console.log('PASS denied '+label);
}
try{
 let update=admin.from('organization_billing_access').update({manual_access_until:until}).eq('organization_id',org).eq('is_test',true);
 update=billing.manual_access_until===null?update.is('manual_access_until',null):update.eq('manual_access_until',billing.manual_access_until);
 checked(await update.select('organization_id').single());accessChanged=true;
 const testAdmin=await identity(org,'ADMIN');
 const lifeAdmin=await identity(lifetime,'ADMIN');
 const client=await identity(org,'CLIENT');
 const outsider=await identity(null,null);
 const anon=createClient(clone,key,opts);
 await allow(testAdmin,path(org,'logo'),'TEST own logo public bytes');
 await allow(testAdmin,path(org,'hero'),'TEST own hero public bytes');
 await allow(lifeAdmin,path(lifetime,'logo'),'LIFETIME own logo public bytes');
 await allow(lifeAdmin,path(lifetime,'hero'),'LIFETIME own hero public bytes');
 await deny(testAdmin,path(lifetime,'logo'),'cross tenant active lifetime');
 await deny(lifeAdmin,path(org,'hero'),'cross tenant active TEST');
 await deny(client,path(org,'logo'),'CLIENT');
 await deny(outsider,path(org,'hero'),'outsider');
 await deny(anon,path(org,'logo'),'anonymous');
 await deny(testAdmin,path(org,'invalid'),'invalid category');
 await deny(testAdmin,path(org,'logo','svg'),'SVG','image/svg+xml');
}finally{
 // Every path is unique; remove even unexpected successful denied writes.
 if(paths.size)await cleanup('storage',async()=>checked(await admin.storage.from(bucket).remove([...paths])));
 for(const rec of identities){
  await cleanup('signout',async()=>checked(await rec.client.auth.signOut({scope:'global'})));
  await cleanup('identity',async()=>{
   const {user}=checked(await admin.auth.admin.getUserById(rec.userId));
   assert.equal(user.app_metadata.qa_run,run);
   checked(await admin.auth.admin.updateUserById(rec.userId,{ban_duration:'876000h'}));
   if(rec.memberId)checked(await admin.from('organization_members').delete().eq('id',rec.memberId).eq('organization_id',rec.orgId).eq('user_id',rec.userId));
   checked(await admin.auth.admin.deleteUser(rec.userId));
  });
 }
 if(accessChanged)await cleanup('access',async()=>checked(await admin.from('organization_billing_access').update({manual_access_until:billing.manual_access_until}).eq('organization_id',org).eq('is_test',true).eq('manual_access_until',until).select('organization_id').single()));
 assert.deepEqual(errors,[],'cleanup failures');
}
assert.deepEqual(checked(await admin.from('organization_billing_access').select('is_test,manual_access_until').eq('organization_id',org).single()),billing);
for(const p of paths){const [folder,kind,file]=p.split('/');assert.ok(!checked(await admin.storage.from(bucket).list(folder+'/'+kind,{search:file})).some(x=>x.name===file));}
console.log('PASS 11/11 real JWT Storage checks and fixture cleanup');
