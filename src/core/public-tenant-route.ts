/**
 * Public and private INMOJCO navigation are independent.
 * The public tenant slug is URL-derived before considering the signed-in user.
 * These helpers are presentation only; backend RLS/RPC remain authoritative.
 */
export const PRINCIPAL_PUBLIC_TENANT_SLUG = 'jco-inmodigital-global';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validSlug(value: string | null | undefined): string {
  const slug = (value || '').trim().toLowerCase();
  return slug.length >= 2 && slug.length <= 80 && SLUG.test(slug) ? slug : '';
}

/** Root is public even with an active tenant session; the backoffice is /app. */
export function isPublicStorefrontPath(pathname: string): boolean {
  return pathname === '/' || pathname.startsWith('/inmobiliaria/');
}

/**
 * An explicit agency URL (path or query) identifies that agency regardless of session.
 * The unqualified root explicitly belongs to the owner's designated public agency.
 * Neither a selected membership nor a deployment default may replace its identity.
 * Invalid explicit slugs never fall back to another tenant.
 */
export function resolvePublicTenantSlug({
  pathname,
  search,
}: {
  pathname: string;
  search: string;
  membershipSlug?: string | null;
  configuredSlug?: string | null;
}): string {
  if (pathname.startsWith('/inmobiliaria/')) {
    const match = /^\/inmobiliaria\/([^/]+)\/?$/.exec(pathname);
    return match ? validSlug(match[1]) : '';
  }

  const params = new URLSearchParams(search);
  if (params.has('inmobiliaria')) return validSlug(params.get('inmobiliaria'));

  return pathname === '/' && params.get('billing') !== 'return' ? PRINCIPAL_PUBLIC_TENANT_SLUG : '';
}

/** The platform's commercial/legal information stays distinct from agency content. */
export function isPrincipalHomepage(pathname: string, search: string): boolean {
  const params = new URLSearchParams(search);
  return pathname === '/' && !params.has('inmobiliaria') && params.get('billing') !== 'return';
}

/** Direct public link; safe for rendering in any authenticated panel. */
export function tenantPublicPath(slug: string): string {
  const normalized = validSlug(slug);
  return normalized ? `/inmobiliaria/${normalized}` : '/';
}

/** Legacy public query links must navigate to the agency's explicit route.
 * Payment return is a separate authenticated recovery journey, never a public alias.
 */
export function canonicalPublicAlias(pathname: string, search: string): string | null {
  if (pathname !== '/') return null;
  const params = new URLSearchParams(search);
  if (params.get('billing') === 'return' || !params.has('inmobiliaria')) return null;
  const slug = validSlug(params.get('inmobiliaria'));
  if (!slug) return null;
  params.delete('inmobiliaria');
  const query = params.toString();
  return tenantPublicPath(slug) + (query ? '?' + query : '');
}
