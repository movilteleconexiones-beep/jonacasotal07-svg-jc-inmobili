import { isPrivateWorkspacePath } from './tenant-links';
/**
 * Do not make sign-in depend on an unrelated public-tenant catalog RPC.
 * This controls presentation only; Supabase Auth, membership and RLS still
 * authorize every private operation.
 */
export type PrivateEntryRecovery = 'sign-in' | 'restore-membership' | null;

export function privateEntryRecovery({
  pathname,
  search,
  authenticated,
  authorized,
}: {
  pathname: string;
  search: string;
  authenticated: boolean;
  authorized: boolean;
}): PrivateEntryRecovery {
  const privatePath = isPrivateWorkspacePath(pathname);
  const billingReturn = pathname === '/' &&
    new URLSearchParams(search).get('billing') === 'return';

  if (!privatePath && !billingReturn) return null;
  // Supabase sign-out can clear the user before stale memberships are reset.
  if (!authenticated) return 'sign-in';
  return authorized ? null : 'restore-membership';
}
