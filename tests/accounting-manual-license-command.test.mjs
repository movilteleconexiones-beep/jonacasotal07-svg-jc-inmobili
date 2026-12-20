import test from 'node:test';
import assert from 'node:assert/strict';
import {requestAccountingLicense} from '../server/accounting-manual-license-command.ts';
const id='12345678-1234-1234-1234-123456789abc';
const identity=(allowed=true)=>({auth:{getUser:async()=>({data:{user:{id}},error:null})},rpc:async()=>({data:allowed,error:null})});
const valid={authorizationId:id,companyId:id,product:'accounting',status:'active',startsAt:'2026-12-20T00:00:00Z',endsAt:null,reason:'Authorized lifetime license'};
test('trusted actor and normalized command',async()=>{let called=0;await requestAccountingLicense(identity(),{enqueueAuthorized:async(actor,cmd)=>{called++;assert.equal(actor,id);assert.equal(cmd.endsAt,null);assert.equal(cmd.startsAt,'2026-12-20T00:00:00.000Z');assert.equal(cmd.reason,valid.reason);return {id};}},{...valid,actorId:'forged'});assert.equal(called,1)});
for(const [name,patch] of Object.entries({company:{companyId:'invalid'},product:{product:'unknown'},status:{status:'unknown'},date:{startsAt:'invalid'},expiry:{endsAt:'2026-01-01'},reason:{reason:'short'}})){
 test('reject invalid '+name,async()=>assert.rejects(requestAccountingLicense(identity(),{enqueueAuthorized:async()=>assert.fail('Unexpected enqueue')},{...valid,...patch}),/Invalid command/));
}
test('deny unauthorized before queue',async()=>assert.rejects(requestAccountingLicense(identity(false),{enqueueAuthorized:async()=>assert.fail('Unexpected enqueue')},valid),/Forbidden/));
test('queue failure propagates',async()=>assert.rejects(requestAccountingLicense(identity(),{enqueueAuthorized:async()=>{throw Error('Unavailable')}},valid),/Unavailable/));
