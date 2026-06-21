import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { CurrentTenant } from '../../core/tenancy/current-tenant.decorator';
import { TenantPrincipal } from '../../core/tenancy/tenant-principal';
import { AuditService } from './audit.service';
import { QueryAuditDto } from './dto/query-audit.dto';

/**
 * Admin view of the audit log (SRS: FR-PLAT-4 — queryable by Admins). Always
 * scoped to the caller's org, taken from the token, so one tenant can never read
 * another's audit trail.
 */
@ApiTags('audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Roles(Role.Owner, Role.Admin)
  @ApiOperation({ summary: "Query the org's audit log (Owner/Admin)" })
  list(@CurrentTenant() me: TenantPrincipal, @Query() query: QueryAuditDto) {
    return this.audit.query(me.orgId, query);
  }
}
