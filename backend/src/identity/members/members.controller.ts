import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { UpdateRoleDto } from './dto/update-role.dto';
import { MembersService } from './members.service';

@ApiTags('members')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @ApiOperation({ summary: 'List members of the current org' })
  list() {
    return this.members.list();
  }

  @Patch(':id/role')
  @Roles(Role.Owner, Role.Admin)
  @ApiOperation({ summary: "Change a member's role (Owner/Admin)" })
  updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.members.updateRole(id, dto.role);
  }

  @Delete(':id')
  @Roles(Role.Owner, Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a member from the org (Owner/Admin)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.members.remove(id);
  }
}
