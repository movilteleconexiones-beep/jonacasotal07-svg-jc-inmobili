import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import type { Session, User as SupabaseUser } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Organization, OrganizationMember, Role } from './types';
import { parseBillingAccess, type BillingAccess } from './billing-access';
import { canUseTenantPermission, hasVerifiedOperationalRole } from './portal-access-mode';
import { tenantPrivatePath, requestedPrivateTenantSlug, isPrivateWorkspacePath } from './tenant-links';

export interface AuthMembership {
  member: OrganizationMember;
  organization: Organization;
  roles: Role[];
  permissions: string[];
  billing: BillingAccess;
}

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: SupabaseUser | null;
  memberships: AuthMembership[];
  activeMembership: AuthMembership | null;
  isPlatformAdmin: boolean;
  accessError: string | null;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    agencyName?: string,
  ) => Promise<{ error?: string; needsEmailConfirmation?: boolean }>;
  signOut: () => Promise<void>;
  createOrganization: (name: string, slug: string, countryCode?: string) => Promise<{ error?: string; organizationId?: string; slug?: string }>;
  refreshMemberships: () => Promise<void>;
  selectOrganization: (organizationId: string) => void;
  can: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function loadMemberships(userId: string): Promise<AuthMembership[]> {
  const { data: memberships, error } = await supabase
    .from('organization_members')
    .select('id, organization_id, user_id, status, joined_at, organizations(*)')
    .eq('user_id', userId)
    .eq('status', 'ACTIVE');

  if (error) throw new Error(`No se pudieron consultar las membresías: ${error.message}`);
  if (!memberships) return [];

  const result: AuthMembership[] = [];

  for (const row of memberships as any[]) {
    const { data: memberRoles, error: rolesError } = await supabase
      .from('member_roles')
      .select('roles(id, organization_id, key, name, description, is_system_role, active)')
      .eq('organization_member_id', row.id);

    // A failed role lookup must not be interpreted as an empty/staff role list.
    if (rolesError || !memberRoles) {
      throw new Error('No se pudieron verificar los roles de la inmobiliaria.');
    }

    const roles: Role[] = (memberRoles ?? [])
      .map((entry: any) => entry.roles)
      .filter((role: any) =>
        Boolean(role) && Boolean(role.active) &&
        (!role.organization_id || role.organization_id === row.organization_id),
      )
      .map((role: any) => ({
        id: role.id,
        organizationId: role.organization_id ?? undefined,
        key: role.key ?? undefined,
        name: role.name,
        description: role.description ?? undefined,
        isSystemRole: Boolean(role.is_system_role),
        active: Boolean(role.active),
      }));

    const org = row.organizations as any;
    // A membership without a readable organization, or one linked to a
    // different organization, must never grant tenant-scoped UI permissions.
    if (!org || !org.id || org.id !== row.organization_id || !roles.length) continue;

    const { data: accessData, error: accessError } = await supabase.rpc('billing_get_access', { target_org: org.id });
    if (accessError) throw new Error('No se pudo verificar la activación de la inmobiliaria.');
    const billing = parseBillingAccess(accessData);

    result.push({
      member: {
        id: row.id,
        organizationId: row.organization_id,
        userId: row.user_id,
        status: row.status,
        joinedAt: row.joined_at ?? undefined,
      },
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        legalName: org.legal_name ?? undefined,
        taxId: org.tax_id ?? undefined,
        email: org.email ?? undefined,
        phone: org.phone ?? undefined,
        whatsapp: org.whatsapp ?? undefined,
        logoUrl: org.logo_url ?? undefined,
        status: org.status,
        planId: org.plan_id ?? undefined,
        createdAt: org.created_at,
        updatedAt: org.updated_at,
      },
      roles,
      // Plans grant feature entitlements, not internal privileges to CLIENT-only
      // accounts. RLS and per-member permission checks still govern operations.
      permissions: hasVerifiedOperationalRole(roles) ? billing.permissions : [],
      billing,
    });
  }

  return result;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<AuthMembership[]>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState<string | null>(null);

  const loadForUser = useCallback(async (userId: string | null) => {
    if (!userId) {
      setAccessError(null);
      setMemberships([]);
      setIsPlatformAdmin(false);
      setActiveOrganizationId(null);
      return;
    }

    // Invitation claiming is best-effort: a temporary RPC failure must not
    // prevent an existing user from loading their organizations.
    try {
      const { error: invitationError } = await supabase.rpc('claim_my_invitations');
      if (invitationError) console.warn('Unable to claim invitations', invitationError.message);
    } catch (invitationError) {
      console.warn('Unable to claim invitations', invitationError);
    }
    const { data: admin, error: adminError } = await supabase.from('platform_admins').select('user_id,admin_level,active').eq('user_id', userId).eq('active',true).in('admin_level',['SUPER_ADMIN','PLATFORM_OWNER']).maybeSingle();
    setIsPlatformAdmin(!adminError && admin?.user_id === userId);
    if (adminError) console.warn('Unable to verify platform administrator', adminError.message);
    let nextMemberships = await loadMemberships(userId);
    // Registration metadata is merely a user-entered label, never a role or payment grant.
    // Claim invitations first and never provision from an explicitly scoped foreign URL.
    const registrationPath = () => ['/','/acceso','/acceso/','/app','/app/'].includes(window.location.pathname)
      && !new URLSearchParams(window.location.search).has('inmobiliaria')
      && !new URLSearchParams(window.location.search).has('billing');
    if (!adminError && !admin && nextMemberships.length === 0 && registrationPath()) {
      const { data: verified, error: verifyError } = await supabase.auth.getUser();
      const label = verified.user?.user_metadata?.jco_registration_agency_name;
      if (!verifyError && verified.user?.id === userId && typeof label === 'string' && label.trim().length >= 2 && label.trim().length <= 160) {
        const { data: result, error: provisionError } = await supabase.rpc('register_my_first_agency', { agency_name: label.trim() });
        const { data: current } = await supabase.auth.getSession();
        if (current.session?.user.id !== userId) return;
        if (!provisionError && typeof result?.slug === 'string') {
          nextMemberships = await loadMemberships(userId);
          if (nextMemberships.some(m => m.organization.id === result.organization_id && m.organization.slug === result.slug) && registrationPath()) {
            window.location.replace(tenantPrivatePath(result.slug));
            return;
          }
        } else if (provisionError) {
          console.warn('Unable to prepare agency registration', provisionError.code);
        }
      }
    }
    // A concurrent auth event may already have provisioned the buyer's workspace.
    // Only redirect the generic private entrance, never a public storefront or billing return.
    if (!adminError && !admin && nextMemberships.length === 1 &&
        ['/acceso','/acceso/','/app','/app/'].includes(window.location.pathname) && registrationPath()) {
      const { data: current } = await supabase.auth.getSession();
      if (current.session?.user.id !== userId) return;
      window.location.replace(tenantPrivatePath(nextMemberships[0].organization.slug));
      return;
    }
    const requestedSlug = requestedPrivateTenantSlug(window.location.pathname, window.location.search);
    const requestedMembership = requestedSlug === null
      ? null : nextMemberships.find(m => m.organization.slug === requestedSlug);
    setAccessError(adminError
      ? 'No se pudo verificar el acceso administrativo. Intenta actualizar el acceso.'
      : requestedSlug !== null && !requestedMembership
        ? 'No tienes acceso a la URL privada solicitada. Selecciona una inmobiliaria autorizada.'
        : null);
    setMemberships(nextMemberships);
    setActiveOrganizationId((current) => {
      if (requestedSlug !== null) return requestedMembership?.organization.id ?? null;
      if (current && nextMemberships.some((m) => m.organization.id === current)) return current;
      return nextMemberships[0]?.organization.id ?? null;
    });
  }, []);

  useEffect(() => {
    // A partial staging configuration must not attempt any authentication requests.
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!mounted) return;
      setSession(error ? null : data.session);
      try {
        await loadForUser(error ? null : data.session?.user.id ?? null);
      } catch (loadError) {
        console.error('Unable to load organization memberships', loadError);
        if (mounted) {
          setMemberships([]);
          setActiveOrganizationId(null);
          setIsPlatformAdmin(false);
          setAccessError('No se pudieron consultar las inmobiliarias. Intenta actualizar el acceso.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }).catch((error) => {
      console.error('Unable to initialize authentication', error);
      if (mounted) setLoading(false);
    });

    // Supabase warns against awaiting other Supabase calls inside this callback.
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setTimeout(() => {
        if (!mounted) return;
        void loadForUser(nextSession?.user.id ?? null)
          .catch((error) => {
            console.error('Unable to refresh memberships', error);
            if (mounted) {
          setMemberships([]);
          setActiveOrganizationId(null);
          setIsPlatformAdmin(false);
          setAccessError('No se pudieron consultar las inmobiliarias. Intenta actualizar el acceso.');
        }
          })
          .finally(() => {
            if (mounted) setLoading(false);
          });
      }, 0);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadForUser]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? { error: error.message } : {};
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string, agencyName?: string) => {
    const emailRedirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}${agencyName ? '/acceso' : '/'}`
        : undefined;

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName.trim(), ...(agencyName ? { jco_registration_agency_name: agencyName.trim() } : {}) },
        emailRedirectTo,
      },
    });

    if (error) return { error: error.message };

    return {
      needsEmailConfirmation: !data.session,
    };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const refreshMemberships = useCallback(async () => {
    await loadForUser(session?.user.id ?? null);
  }, [loadForUser, session?.user.id]);

  // Compatibility adapter: all client creation uses the single verified entry point.
  const createOrganization = useCallback(
    async (name: string, _slug: string, countryCode = 'CO') => {
      if (!session?.user) return { error: 'Debes iniciar sesión primero.' };
      if (countryCode.toUpperCase() !== 'CO') return { error: 'El registro comercial autónomo está disponible en Colombia.' };
      const { data, error } = await supabase.rpc('register_my_first_agency', { agency_name: name.trim() });
      if (error || typeof data?.organization_id !== 'string' || typeof data?.slug !== 'string') {
        return { error: error?.message || 'No se pudo verificar la inmobiliaria registrada.' };
      }
      await loadForUser(session.user.id);
      return { organizationId: data.organization_id as string, slug: data.slug as string };
    },
    [loadForUser, session?.user],
  );

  const activeMembership = useMemo(
    () => memberships.find((item) => item.organization.id === activeOrganizationId) ?? null,
    [memberships, activeOrganizationId],
  );

  const selectOrganization = useCallback((organizationId: string) => {
    const membership = memberships.find(item => item.organization.id === organizationId);
    if (!membership) return; // Never navigate to an organization outside the authenticated memberships.
    setActiveOrganizationId(organizationId);
    if (isPrivateWorkspacePath(window.location.pathname)) {
      window.history.replaceState(window.history.state, '', tenantPrivatePath(membership.organization.slug));
    }
    setAccessError(null);
  }, [memberships]);

  const can = useCallback(
    (permission: string) => Boolean(activeMembership &&
      canUseTenantPermission(activeMembership.roles, activeMembership.permissions, permission)),
    [activeMembership],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      memberships,
      activeMembership,
      isPlatformAdmin,
      accessError,
      signIn,
      signUp,
      signOut,
      createOrganization,
      refreshMemberships,
      selectOrganization,
      can,
    }),
    [
      loading,
      session,
      memberships,
      activeMembership,
      isPlatformAdmin,
      accessError,
      signIn,
      signUp,
      signOut,
      createOrganization,
      refreshMemberships,
      selectOrganization,
      can,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
