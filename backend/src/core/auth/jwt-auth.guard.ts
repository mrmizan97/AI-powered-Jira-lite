import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Requires a valid access token. Apply with @UseGuards(JwtAuthGuard) — combine
 * with RolesGuard for role checks. On success, request.user is a TenantPrincipal.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
