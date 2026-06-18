import { SetMetadata } from '@nestjs/common';
import { Role } from './role.enum';

export const ROLES_KEY = 'roles';

/**
 * Restricts a route to the given roles (SRS: FR-TEN-4). Role hierarchy applies —
 * @Roles(Role.Admin) also admits Owner. With no @Roles, a route is open to any
 * authenticated member (auth itself is still required by JwtAuthGuard).
 *
 *   @Roles(Role.Owner, Role.Admin)
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
