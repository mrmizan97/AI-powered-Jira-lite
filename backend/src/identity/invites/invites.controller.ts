import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { CurrentTenant } from '../../core/tenancy/current-tenant.decorator';
import { TenantPrincipal } from '../../core/tenancy/tenant-principal';
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { CreateInviteDto } from './dto/create-invite.dto';
import { InvitesService } from './invites.service';

@ApiTags('invites')
@Controller('invites')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.Owner, Role.Admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Invite a user by email (Owner/Admin)' })
  create(
    @Body() dto: CreateInviteDto,
    @CurrentTenant() tenant: TenantPrincipal,
  ) {
    return this.invites.create(dto, tenant.userId);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.Owner, Role.Admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List pending/used invites (Owner/Admin)' })
  list() {
    return this.invites.list();
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.Owner, Role.Admin)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke an invite (Owner/Admin)' })
  revoke(@Param('id', ParseUUIDPipe) id: string) {
    return this.invites.revoke(id);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Accept an invite (public) — joins the org and returns a session',
  })
  accept(@Body() dto: AcceptInviteDto) {
    return this.invites.accept(dto);
  }
}
