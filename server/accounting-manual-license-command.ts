import {requireAccountingPlatformAdmin,type PlatformIdentityClient} from './accounting-platform-authorization.ts';

export type ManualLicenseCommand={
 authorizationId:string; companyId:string; product:'accounting'|'integrated';
 status:'active'|'suspended'|'revoked'; startsAt:string; endsAt:string|null; reason:string;
};
export interface ManualLicenseQueue {
 // Must atomically recheck actor authority in INMOJCO and persist an immutable command.
 enqueueAuthorized(actor:string,command:ManualLicenseCommand):Promise<{id:string}>;
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function requestAccountingLicense(identity:PlatformIdentityClient,queue:ManualLicenseQueue,input:unknown){
 const actor=await requireAccountingPlatformAdmin(identity);
 if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Invalid command');
 const x=input as Record<string,unknown>;
 const {authorizationId,companyId,product,status,startsAt,endsAt,reason}=x;
 if(typeof authorizationId!=='string'||!uuid.test(authorizationId)||typeof companyId!=='string'||!uuid.test(companyId)
 ||(product!=='accounting'&&product!=='integrated')||(status!=='active'&&status!=='suspended'&&status!=='revoked')
 ||typeof startsAt!=='string'||!Number.isFinite(Date.parse(startsAt))
 ||(endsAt!==null&&(typeof endsAt!=='string'||!Number.isFinite(Date.parse(endsAt))||Date.parse(endsAt)<=Date.parse(startsAt)))
 ||typeof reason!=='string'||reason.trim().length<10||reason.trim().length>500)throw new Error('Invalid command');
 return queue.enqueueAuthorized(actor,{authorizationId,companyId,product,status,startsAt:new Date(startsAt).toISOString(),endsAt:endsAt===null?null:new Date(endsAt).toISOString(),reason:reason.trim()});
}
// No route mounted: queue implementation and target company mapping require certification.
