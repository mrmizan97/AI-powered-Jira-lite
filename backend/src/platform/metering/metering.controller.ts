import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { CurrentTenant } from '../../core/tenancy/current-tenant.decorator';
import { TenantPrincipal } from '../../core/tenancy/tenant-principal';
import { AiBudgetService } from './ai-budget.service';
import { SetBudgetDto } from './dto/set-budget.dto';
import { MeteringService } from './metering.service';

/**
 * Per-tenant usage + AI budget (M8, FR-PLAT-2/3). Always scoped to the caller's
 * org from the token. Anyone can see usage; only Owners/Admins set the budget.
 */
@ApiTags('usage')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('usage')
export class MeteringController {
  constructor(
    private readonly metering: MeteringService,
    private readonly budget: AiBudgetService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Current-period usage and AI budget for your org' })
  async usage(@CurrentTenant() me: TenantPrincipal) {
    const [usage, budget] = await Promise.all([
      this.metering.usage(me.orgId),
      this.budget.view(me.orgId),
    ]);
    return { usage, budget };
  }

  @Put('budget')
  @Roles(Role.Owner, Role.Admin)
  @ApiOperation({ summary: 'Set the org’s monthly AI token budget (Owner/Admin)' })
  setBudget(@CurrentTenant() me: TenantPrincipal, @Body() dto: SetBudgetDto) {
    return this.budget.setLimit(me.orgId, dto.monthlyTokenLimit ?? null);
  }
}
