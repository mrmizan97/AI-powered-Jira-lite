import { Role } from '../rbac/role.enum';

/**
 * The authenticated, org-scoped principal for a request. Produced by the JWT
 * strategy from the access-token payload and attached as `request.user`.
 * Everything downstream (tenancy, RBAC, repositories) reads from this.
 */
export interface TenantPrincipal {
  userId: string;
  orgId: string;
  role: Role;
  email: string;
}
