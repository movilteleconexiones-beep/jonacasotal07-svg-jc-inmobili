/** Tenant-specific public and private links share the same canonical identifier. */
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizeTenantSlug(input: string): string {
  return input.trim().toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'')
    .slice(0,60).replace(/-+$/,'');
}

export function isValidTenantSlug(input: string): boolean {
  return input.length >= 2 && input.length <= 60 && SLUG.test(input);
}

/** Names used by the platform cannot become ambiguous top-level tenant routes.
 * Existing reserved identifiers keep their old explicit, scoped links.
 */
const RESERVED = new Set(['app','acceso','panel','inmobiliaria','super-admin','restablecer-contrasena','readyz','assets','templates','politicas']);
export function registeredTenantSlug(value: string | null | undefined): string {
  const slug=(value||'').trim().toLowerCase();
  return slug.length>=2 && slug.length<=80 && SLUG.test(slug) ? slug : '';
}
export function cleanTenantSlug(value: string | null | undefined): string {
  const slug=registeredTenantSlug(value);
  return slug && !RESERVED.has(slug) ? slug : '';
}
export function isPrivateWorkspacePath(pathname: string): boolean {
  return pathname==='/app'||pathname==='/app/'||pathname==='/acceso'||pathname==='/acceso/'||
    Boolean(cleanTenantSlug(/^\/([^/]+)\/panel\/?$/.exec(pathname)?.[1]));
}
/** Membership and RLS authorize data, never the URL itself. */
export function requestedPrivateTenantSlug(pathname: string, search: string): string | null {
  const slug=cleanTenantSlug(/^\/([^/]+)\/panel\/?$/.exec(pathname)?.[1]);
  if(slug)return slug;
  if(pathname==='/app'||pathname==='/app/'||pathname==='/acceso'||pathname==='/acceso/')
    return new URLSearchParams(search).get('inmobiliaria');
  return null;
}
export function tenantPrivatePath(slug: string): string {
  const registered=registeredTenantSlug(slug);
  if(!registered)return '/acceso';
  return cleanTenantSlug(registered)?`/${registered}/panel`:`/app?inmobiliaria=${encodeURIComponent(registered)}`;
}
/** Preserve non-routing parameters; never change the billing return path. */
export function canonicalPrivateAlias(pathname:string,search:string):string|null {
  if(pathname!=='/app'&&pathname!=='/app/'&&pathname!=='/acceso'&&pathname!=='/acceso/')return null;
  const params=new URLSearchParams(search);
  if(params.get('billing')==='return')return null;
  const requested=params.get('inmobiliaria');
  if(requested!==null&&!cleanTenantSlug(requested))return null;
  const destination=tenantPrivatePath(requested||'');
  if(destination===pathname)return null;
  params.delete('inmobiliaria');
  const query=params.toString();
  return destination+(query?'?'+query:'');
}
