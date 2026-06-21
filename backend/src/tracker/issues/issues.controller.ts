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
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { CurrentTenant } from '../../core/tenancy/current-tenant.decorator';
import { TenantPrincipal } from '../../core/tenancy/tenant-principal';
import { ApplyLabelDto } from '../labels/dto/apply-label.dto';
import { CreateIssueDto } from './dto/create-issue.dto';
import { EditDescriptionDto } from './dto/edit-description.dto';
import { MoveIssueDto } from './dto/move-issue.dto';
import { QueryIssuesDto } from './dto/query-issues.dto';
import { UpdateIssueDto } from './dto/update-issue.dto';
import { IssuesService } from './issues.service';

/**
 * Issue endpoints (SRS: FR-CORE-2..7). Any member can create/edit/move issues —
 * the tracker is collaborative — while destructive project-level deletes stay with
 * Owners/Admins via the projects controller.
 */
@ApiTags('issues')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('issues')
export class IssuesController {
  constructor(private readonly issues: IssuesService) {}

  @Post()
  @ApiOperation({ summary: 'Create an issue' })
  create(@CurrentTenant() me: TenantPrincipal, @Body() dto: CreateIssueDto) {
    return this.issues.create(me.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List/search issues (filter by project, status, assignee, label, priority, text)' })
  list(@Query() query: QueryIssuesDto) {
    return this.issues.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an issue with its labels' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.issues.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update issue fields (logged to the activity trail)' })
  update(
    @CurrentTenant() me: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateIssueDto,
  ) {
    return this.issues.update(id, me.userId, dto);
  }

  @Patch(':id/move')
  @ApiOperation({ summary: 'Move/reorder an issue on the board' })
  move(
    @CurrentTenant() me: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveIssueDto,
  ) {
    return this.issues.move(id, me.userId, dto);
  }

  @Patch(':id/description')
  @ApiOperation({
    summary: 'Edit the description (optimistic concurrency; 409 on a stale version)',
  })
  editDescription(
    @CurrentTenant() me: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditDescriptionDto,
  ) {
    return this.issues.editDescription(id, me.userId, dto.body ?? null, dto.baseVersion);
  }

  @Delete(':id')
  @Roles(Role.Owner, Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an issue (Owner/Admin)' })
  remove(
    @CurrentTenant() me: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.issues.remove(id, me.userId);
  }

  @Post(':id/labels')
  @ApiOperation({ summary: 'Apply a label to an issue' })
  addLabel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyLabelDto,
  ) {
    return this.issues.addLabel(id, dto.labelId);
  }

  @Delete(':id/labels/:labelId')
  @ApiOperation({ summary: 'Remove a label from an issue' })
  removeLabel(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('labelId', ParseUUIDPipe) labelId: string,
  ) {
    return this.issues.removeLabel(id, labelId);
  }

  @Get(':id/activity')
  @ApiOperation({ summary: 'Get an issue’s activity trail' })
  activity(@Param('id', ParseUUIDPipe) id: string) {
    return this.issues.listActivity(id);
  }
}
