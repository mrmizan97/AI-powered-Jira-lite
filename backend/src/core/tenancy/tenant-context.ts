import { Inject, Injectable, Scope, UnauthorizedException } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { Role } from '../rbac/role.enum';
import { TenantPrincipal } from './tenant-principal';

/**
 * Request-scoped holder of the current tenant. Reads the principal that the JWT
 * strategy attached to the request, so the active orgId is fixed for the whole
 * request and cannot be spoofed by handler input (SRS: FR-TEN-6).
 */
@Injectable({ scope: Scope.REQUEST })
export class TenantContext {
  constructor(@Inject(REQUEST) private readonly request: Request) {}

  private get principal(): TenantPrincipal {
    const p = (this.request as unknown as { user?: TenantPrincipal }).user;
    if (!p?.orgId) {
      throw new UnauthorizedException('Missing tenant context');
    }
    return p;
  }

  get orgId(): string {
    return this.principal.orgId;
  }

  get userId(): string {
    return this.principal.userId;
  }

  get role(): Role {
    return this.principal.role;
  }
}
