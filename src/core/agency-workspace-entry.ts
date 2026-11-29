import { isPrivateWorkspacePath } from './tenant-links';
/**
 * Private workspaces use /:slug/panel; legacy entry remains compatible.
 * Signing in must NOT replace a public storefront with the backoffice.
 * This is frontend navigation; database access remains protected by RLS.
 */
export function shouldOpenAgencyWorkspace({
  authenticated,
  hasMembership,
  platformAdmin,
  pathname,
  publicConsignment,
}: {
  authenticated: boolean;
  hasMembership: boolean;
  platformAdmin: boolean;
  pathname: string;
  publicConsignment: boolean;
}): boolean {
  return authenticated &&
    (hasMembership || platformAdmin) &&
    !publicConsignment &&
    isPrivateWorkspacePath(pathname);
}
