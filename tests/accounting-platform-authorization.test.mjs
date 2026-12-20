import test from 'node:test';
import assert from 'node:assert/strict';
import {requireAccountingPlatformAdmin} from '../server/accounting-platform-authorization.ts';
const id='12345678-1234-1234-1234-123456789abc';
function client(user={id},allowed=true,authError=null,rpcError=null){
 return {auth:{getUser:async()=>({data:{user},error:authError})},rpc:async(name)=>{assert.equal(name,'is_platform_admin');return {data:allowed,error:rpcError}}};
}
test('verified platform admin',async()=>assert.equal(await requireAccountingPlatformAdmin(client()),id));
test('tenant owner denied',async()=>assert.rejects(requireAccountingPlatformAdmin(client({id},false)),/Forbidden/));
test('anonymous denied',async()=>assert.rejects(requireAccountingPlatformAdmin(client(null)),/Unauthorized/));
test('invalid identity denied',async()=>assert.rejects(requireAccountingPlatformAdmin(client({id:'invalid'})),/Unauthorized/));
test('auth failure denied',async()=>assert.rejects(requireAccountingPlatformAdmin(client({id},true,new Error())),/Unauthorized/));
test('RPC failure denied',async()=>assert.rejects(requireAccountingPlatformAdmin(client({id},true,null,new Error())),/Forbidden/));
test('truthy nonboolean denied',async()=>assert.rejects(requireAccountingPlatformAdmin(client({id},'true')),/Forbidden/));
