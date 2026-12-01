import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeTenantSlug, isValidTenantSlug, tenantPrivatePath, canonicalPrivateAlias, requestedPrivateTenantSlug, isPrivateWorkspacePath } from '../src/core/tenant-links.ts';
import { tenantPublicPath } from '../src/core/public-tenant-route.ts';

const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('new agency name creates its own readable slug and canonical links',()=>{
  const slug=normalizeTenantSlug(' Inmobiliaria Niño & Compañía S.A.S. ');
  assert.equal(slug,'inmobiliaria-nino-compania-s-a-s');
  assert.equal(isValidTenantSlug(slug),true);
  assert.equal(tenantPublicPath(slug),'/'+slug);
  assert.equal(tenantPrivatePath(slug),'/'+slug+'/panel');
  assert.equal(isValidTenantSlug('hola/../jco'),false);
  assert.equal(tenantPrivatePath('hola/../jco'),'/acceso');
  const legacySlug='comercializacion-administracion-integral-y-blindaje-inmobiliario';
  assert.equal(legacySlug.length,64);
  assert.equal(tenantPrivatePath(legacySlug),'/'+legacySlug+'/panel');
  assert.equal(isValidTenantSlug('a'),false);
  assert.equal(normalizeTenantSlug('  '),'');
});

test('registration assigns agency identifier server-side; owner edits later in settings',()=>{
  const registration=read('src/components/OrganizationRegistration.tsx');
  assert.match(registration, /normalizeTenantSlug\(name\)/);
  assert.match(registration, /register_my_first_agency/);
  assert.match(registration, /agency_name:cleanName/);
  assert.match(registration, /window\.location\.assign\(tenantPrivatePath\(data\.slug\)\)/);
  assert.doesNotMatch(registration, /slugEdited|showUrlOptions/);
  assert.match(registration, /Continuar a planes y pago/);
});

test('private tenant URL uses authenticated membership and never authorizes by bare slug',()=>{
  const auth=read('src/core/auth-context.tsx');
  const app=read('src/App.tsx');
  assert.match(auth,/requestedMembership = requestedSlug === null/);
  assert.match(auth,/nextMemberships\.find\(m => m\.organization\.slug === requestedSlug\)/);
  assert.match(auth,/if \(requestedSlug !== null\) return requestedMembership\?\.organization\.id \?\? null/);
  assert.match(auth,/const membership = memberships\.find\(item => item\.organization\.id === organizationId\)/);
  assert.match(auth,/window\.history\.replaceState/);
  assert.match(app,/Acceso privado no autorizado/);
  assert.match(app,/href=\{tenantPrivatePath\(tenantSlug\)\}/);
});

test('brand settings save synchronizes operational header and URL requires active owner',()=>{
  const settings=read('src/modules/settings/SettingsModule.tsx');
  const dash=read('src/modules/dashboard/PrivateDashboard.tsx');
  const branding=read('src/core/use-tenant-branding.ts');
  assert.match(settings,/role\.key === 'ORGANIZATION_OWNER'/);
  assert.match(settings,/supabase\.rpc\('set_organization_public_slug'/);
  assert.match(settings,/await refreshMemberships\(\)/);
  assert.match(settings,/tenantPrivatePath\(currentSlug\)/);
  assert.match(settings,/window\.confirm\(/);
  assert.match(dash,/href=\{tenantPrivatePath\(activeMembership\.organization\.slug\)\}/);
  assert.match(branding,/companyName: 'Mi inmobiliaria'/);
});

test('SQL function security definer checks owner identity, scopes writes, audits and validates slugs',()=>{
  const sql=read('supabase/migrations/20261020183000_owner_organization_public_slug.sql');
  assert.match(sql,/SECURITY DEFINER/);
  assert.match(sql,/auth\.uid\(\)/);
  assert.match(sql,/om\.user_id=auth\.uid\(\)/);
  assert.match(sql,/r\.key='ORGANIZATION_OWNER'/);
  assert.match(sql,/r\.organization_id=o\.id/);
  assert.match(sql,/o\.status='ACTIVE'/);
  assert.match(sql,/WHERE id=target_org/);
  assert.match(sql,/organization\.public_slug\.updated/);
  assert.match(sql,/REVOKE ALL ON FUNCTION .* FROM PUBLIC/);
  assert.match(sql,/GRANT EXECUTE .* TO authenticated/);
  assert.doesNotMatch(sql,/GRANT .* TO anon/);
  const acl=read('supabase/migrations/20261020183500_owner_slug_strict_execute_acl.sql');
  assert.match(acl,/FROM anon/);
  assert.match(acl,/FROM service_role/);
  assert.match(acl,/TO authenticated/);
});

test('clean panels preserve legacy access and reject route collisions',()=>{
 assert.equal(requestedPrivateTenantSlug('/tenant-a/panel','?inmobiliaria=tenant-b'),'tenant-a');
 assert.equal(requestedPrivateTenantSlug('/app','?inmobiliaria=tenant-b'),'tenant-b');
 assert.equal(requestedPrivateTenantSlug('/acceso','?inmobiliaria=tenant-b'),'tenant-b');
 assert.equal(canonicalPrivateAlias('/app','?inmobiliaria=tenant-b'),'/tenant-b/panel');
 assert.equal(canonicalPrivateAlias('/app',''),'/acceso');
 assert.equal(canonicalPrivateAlias('/app','?inmobiliaria=../app'),null);
 assert.equal(canonicalPrivateAlias('/app','?inmobiliaria=super-admin'),null);
 assert.equal(canonicalPrivateAlias('/app','?billing=return'),null);
 assert.equal(tenantPrivatePath('super-admin'),'/app?inmobiliaria=super-admin');
 assert.equal(isPrivateWorkspacePath('/tenant-b/panel'),true);
 assert.equal(isPrivateWorkspacePath('/tenant-b'),false);
});
