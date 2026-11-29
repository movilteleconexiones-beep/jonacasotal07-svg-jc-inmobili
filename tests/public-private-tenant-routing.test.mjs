import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isPublicStorefrontPath, isPrincipalHomepage, canonicalPublicAlias, resolvePublicTenantSlug, tenantPublicPath, PRINCIPAL_PUBLIC_TENANT_SLUG,
} from '../src/core/public-tenant-route.ts';
import { shouldOpenAgencyWorkspace } from '../src/core/agency-workspace-entry.ts';

const slug = (pathname, search='', membershipSlug='own-agency', configuredSlug='') =>
  resolvePublicTenantSlug({pathname,search,membershipSlug,configuredSlug});

test('signed-in tenant can visit its public homepage and private /app independently',()=>{
  const session={authenticated:true,hasMembership:true,platformAdmin:false,publicConsignment:false};
  assert.equal(isPublicStorefrontPath('/'),true);
  assert.equal(isPublicStorefrontPath('/inmobiliaria/tenant-a'),true);
  assert.equal(isPublicStorefrontPath('/app'),false);
  assert.equal(shouldOpenAgencyWorkspace({...session,pathname:'/'}),false);
  assert.equal(shouldOpenAgencyWorkspace({...session,pathname:'/inmobiliaria/tenant-a'}),false);
  assert.equal(shouldOpenAgencyWorkspace({...session,pathname:'/app'}),true);
});

test('public links are tied to the URL, never the signed-in agency',()=>{
  assert.equal(slug('/inmobiliaria/tenant-b','', 'tenant-a'),'tenant-b');
  assert.equal(slug('/inmobiliaria/tenant-b/','', 'tenant-a'),'tenant-b');
  assert.equal(slug('/tenant-a','?inmobiliaria=tenant-b','tenant-b'),'tenant-a');
  assert.equal(slug('/','?inmobiliaria=tenant-b','tenant-a'),'tenant-b');
  assert.equal(slug('/','','tenant-a'),PRINCIPAL_PUBLIC_TENANT_SLUG);
  assert.equal(slug('/','','tenant-a','deployment-brand'),PRINCIPAL_PUBLIC_TENANT_SLUG);
  assert.equal(slug('/','','','deployment-brand'),PRINCIPAL_PUBLIC_TENANT_SLUG);
  assert.equal(slug('/','?inmobiliaria=tenant-b','tenant-a','deployment-brand'),'tenant-b');
  assert.equal(slug('/inmobiliaria/tenant-b','','tenant-a','deployment-brand'),'tenant-b');
  assert.equal(tenantPublicPath(' Tenant-A '),'/tenant-a');
});

test('invalid tenant URLs fail closed and never show logged-in tenant instead',()=>{
  assert.equal(slug('/inmobiliaria/<script>','','tenant-a'),'');
  assert.equal(slug('/inmobiliaria/tenant-a/extra','','tenant-a'),'');
  assert.equal(slug('/inmobiliaria/tenant-a%2Fb','','tenant-a'),'');
  assert.equal(slug('/','?inmobiliaria=<bad>','tenant-a'),'');
  assert.equal(tenantPublicPath('../app'),'/');
  assert.equal(slug('/','?inmobiliaria=<bad>','own-agency','deployment-brand'),'');
});

test('public branded storefront is not replaced with operating dashboard',()=>{
  const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
  const privateUI=readFileSync(new URL('../src/modules/dashboard/PrivateDashboard.tsx',import.meta.url),'utf8');
  assert.match(app,/resolvePublicTenantSlug\(\{/);
  const resolver = app.slice(app.indexOf('const tenantSlug = resolvePublicTenantSlug('),app.indexOf('const publicCatalog ='));
  assert.doesNotMatch(resolver,/activeMembership|VITE_PUBLIC_SITE_SLUG/);
  assert.match(readFileSync(new URL('../src/core/use-public-tenant-catalog.ts',import.meta.url),'utf8'),/if \(!requestedSlug\) return EMPTY;/);
  assert.match(app,/const explicitlyPublic = isPublicStorefrontPath\(/);
  assert.match(app,/!explicitlyPublic &&/);
  assert.match(app,/href=\{tenantPrivatePath\(tenantSlug\)\}/);
  assert.match(app,/tenantSlug && \(!user \|\| publicPortalMembership\)/);
  assert.match(app,/memberships\.find\(m => m\.organization\.slug === tenantSlug\)/);
  assert.match(app,/publicCatalog\.brand\?\.companyName/);
  assert.doesNotMatch(app,/const tenantSlug = activeMembership\?\.organization\.slug\s*\|\|/);
  assert.doesNotMatch(app,/\.\.\.memberBranding/);
  assert.match(privateUI,/href=\{tenantPublicPath\(activeMembership\.organization\.slug\)\}/);
  assert.match(privateUI,/Ver portada pública/);
  assert.match(app,/id="catalogo"/);
  assert.match(app,/id="servicios"/);
  assert.match(app,/id="contacto"/);
});

test('principal homepage, including direct intake, stays on designated agency with no login or redirects',()=>{
 assert.equal(PRINCIPAL_PUBLIC_TENANT_SLUG,'jco-inmodigital-global');
 assert.equal(slug('/','?consignar=1','sistema-inmobiliario-jco'),PRINCIPAL_PUBLIC_TENANT_SLUG);
 assert.equal(slug('/','?billing=return','tenant-a'),'');
 assert.equal(slug('/app','','tenant-a'),'');
 assert.equal(isPrincipalHomepage('/','?consignar=1'),true);
 assert.equal(isPrincipalHomepage('/','?inmobiliaria=tenant-b'),false);
 assert.equal(isPrincipalHomepage('/inmobiliaria/tenant-b',''),false);
 assert.equal(isPrincipalHomepage('/','?billing=return'),false);
});

test('legacy query aliases leave root, preserve intake parameters, and never redirect billing recovery',()=>{
 assert.equal(canonicalPublicAlias('/','?inmobiliaria=tenant-b&consignar=1'),'/tenant-b?consignar=1');
 assert.equal(canonicalPublicAlias('/','?inmobiliaria=jco-inmodigital-global'),'/jco-inmodigital-global');
 assert.equal(canonicalPublicAlias('/','?inmobiliaria=../app'),null);
 assert.equal(canonicalPublicAlias('/','?billing=return&inmobiliaria=tenant-b'),null);
 assert.equal(canonicalPublicAlias('/app','?inmobiliaria=tenant-b'),null);
 assert.equal(canonicalPublicAlias('/inmobiliaria/tenant-a','?inmobiliaria=tenant-b'),'/tenant-a');
 assert.equal(canonicalPublicAlias('/','?consignar=1'),null);
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 assert.match(app,/if \(legacyPublicAlias\) return <main role="status"/);
 assert.match(app,/window\.location\.replace\(legacyPublicAlias \+ window\.location\.hash\)/);
 assert.match(app,/\(user \|\| !tenantSlug\) && <AuthAccessButton showIdentity=\{false\}/);
});

test('clean public routes remain independent of private panel and reserved routes',()=>{
 assert.equal(slug('/tenant-b','','tenant-a'),'tenant-b');
 assert.equal(slug('/tenant-b/panel','','tenant-a'),'');
 assert.equal(slug('/tenant-b','?inmobiliaria=tenant-a','tenant-a'),'tenant-b');
 assert.equal(slug('/super-admin','','tenant-a'),'');
 assert.equal(slug('/restablecer-contrasena','','tenant-a'),'');
 assert.equal(tenantPublicPath('super-admin'),'/inmobiliaria/super-admin');
 assert.equal(canonicalPublicAlias('/inmobiliaria/super-admin',''),null);
 assert.equal(isPublicStorefrontPath('/tenant-b'),true);
 assert.equal(isPublicStorefrontPath('/tenant-b/panel'),false);
 assert.equal(canonicalPublicAlias('/inmobiliaria/tenant-b','?consignar=1'),'/tenant-b?consignar=1');
});
