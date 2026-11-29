/** Public storefront identity is derived from URL, never authenticated membership. */
import { cleanTenantSlug, registeredTenantSlug } from './tenant-links';
export const PRINCIPAL_PUBLIC_TENANT_SLUG = 'jco-inmodigital-global';

export function isPublicStorefrontPath(pathname: string): boolean {
  return pathname==='/' || pathname.startsWith('/inmobiliaria/') ||
    Boolean(cleanTenantSlug(/^\/([^/]+)\/?$/.exec(pathname)?.[1]));
}

export function resolvePublicTenantSlug({pathname,search}: {
  pathname:string; search:string; membershipSlug?:string|null; configuredSlug?:string|null;
}):string {
  if(pathname.startsWith('/inmobiliaria/')){
    return registeredTenantSlug(/^\/inmobiliaria\/([^/]+)\/?$/.exec(pathname)?.[1]);
  }
  if(pathname==='/'){
    const params=new URLSearchParams(search);
    if(params.get('billing')==='return')return '';
    if(params.has('inmobiliaria'))return registeredTenantSlug(params.get('inmobiliaria'));
    return PRINCIPAL_PUBLIC_TENANT_SLUG;
  }
  return cleanTenantSlug(/^\/([^/]+)\/?$/.exec(pathname)?.[1]);
}
export function isPrincipalHomepage(pathname:string,search:string):boolean {
  const params=new URLSearchParams(search);
  return pathname==='/'&&!params.has('inmobiliaria')&&params.get('billing')!=='return';
}
/** Registered reserved names retain legacy explicit paths to avoid route collisions. */
export function tenantPublicPath(slug:string):string {
  const registered=registeredTenantSlug(slug);
  if(!registered)return '/';
  return cleanTenantSlug(registered)?`/${registered}`:`/inmobiliaria/${registered}`;
}
export function canonicalPublicAlias(pathname:string,search:string):string|null {
  const params=new URLSearchParams(search);
  if(params.get('billing')==='return')return null;
  const slug=pathname==='/' ? registeredTenantSlug(params.get('inmobiliaria')) :
    registeredTenantSlug(/^\/inmobiliaria\/([^/]+)\/?$/.exec(pathname)?.[1]);
  if(!slug)return null;
  const destination=tenantPublicPath(slug);
  if(destination===pathname)return null;
  params.delete('inmobiliaria');
  const query=params.toString();
  return destination+(query?'?'+query:'');
}
