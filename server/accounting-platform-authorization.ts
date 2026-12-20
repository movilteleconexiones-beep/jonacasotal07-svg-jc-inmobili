// Server-only authorization preflight. Never accept actor or role from request JSON.
export interface PlatformIdentityClient {
  auth: { getUser(): Promise<{data:{user:{id:string}|null};error:unknown}> };
  rpc(name:'is_platform_admin'): PromiseLike<{data:unknown;error:unknown}>;
}
export async function requireAccountingPlatformAdmin(client:PlatformIdentityClient):Promise<string>{
  const identity=await client.auth.getUser();
  const actor=identity.data?.user?.id;
  if(identity.error || !actor || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actor)) throw new Error('Unauthorized');
  const authorization=await client.rpc('is_platform_admin');
  if(authorization.error || authorization.data!==true) throw new Error('Forbidden');
  return actor;
}
// Caller must construct a request-scoped client with the same verified user
// bearer token for both calls, never a service-role client. This preflight
// alone is not sufficient for atomic cross-database privilege revocation.
