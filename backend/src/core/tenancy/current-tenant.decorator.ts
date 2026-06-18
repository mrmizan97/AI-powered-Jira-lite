import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { TenantPrincipal } from './tenant-principal';

/**
 * Injects the request's TenantPrincipal into a handler param (SRS: FR-TEN-6).
 * Throws if the route is reachable without authentication (defense in depth —
 * it should always be behind JwtAuthGuard).
 *
 *   @Get() list(@CurrentTenant() tenant: TenantPrincipal) { ... }
 */
export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): TenantPrincipal => {
    const request = ctx.switchToHttp().getRequest();
    const principal = request.user as TenantPrincipal | undefined;
    if (!principal?.orgId) {
      throw new UnauthorizedException('Missing tenant context');
    }
    return principal;
  },
);
