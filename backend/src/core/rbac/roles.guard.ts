import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantPrincipal } from '../tenancy/tenant-principal';
import { Role, roleSatisfies } from './role.enum';
import { ROLES_KEY } from './roles.decorator';

/**
 * Enforces @Roles() metadata, deny-by-default (SRS: FR-TEN-4). Must run after
 * authentication so request.user is populated. If a route declares required
 * roles, the principal's role must satisfy at least one (with hierarchy).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No roles declared -> any authenticated member may pass.
    if (!required || required.length === 0) {
      return true;
    }

    const principal = context.switchToHttp().getRequest()
      .user as TenantPrincipal | undefined;
    if (!principal?.role) {
      throw new UnauthorizedException('Authentication required');
    }

    const allowed = required.some((r) => roleSatisfies(principal.role, r));
    if (!allowed) {
      throw new ForbiddenException(
        'You do not have permission to perform this action',
      );
    }
    return true;
  }
}
