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
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { AddTeamMemberDto } from './dto/add-team-member.dto';
import { CreateTeamDto } from './dto/create-team.dto';
import { TeamsService } from './teams.service';

@ApiTags('teams')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Post()
  @Roles(Role.Owner, Role.Admin)
  @ApiOperation({ summary: 'Create a team (Owner/Admin)' })
  create(@Body() dto: CreateTeamDto) {
    return this.teams.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List teams in the current org' })
  list() {
    return this.teams.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a team' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.teams.get(id);
  }

  @Delete(':id')
  @Roles(Role.Owner, Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a team (Owner/Admin)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.teams.remove(id);
  }

  @Post(':id/members')
  @Roles(Role.Owner, Role.Admin)
  @ApiOperation({ summary: 'Add a member to a team (Owner/Admin)' })
  addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddTeamMemberDto,
  ) {
    return this.teams.addMember(id, dto.membershipId);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'List members of a team' })
  listMembers(@Param('id', ParseUUIDPipe) id: string) {
    return this.teams.listMembers(id);
  }

  @Delete(':id/members/:membershipId')
  @Roles(Role.Owner, Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a member from a team (Owner/Admin)' })
  removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
  ) {
    return this.teams.removeMember(id, membershipId);
  }
}
