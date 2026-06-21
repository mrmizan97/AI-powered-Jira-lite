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
import { CurrentTenant } from '../../core/tenancy/current-tenant.decorator';
import { TenantPrincipal } from '../../core/tenancy/tenant-principal';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';

@ApiTags('comments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('issues/:issueId/comments')
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Post()
  @ApiOperation({ summary: 'Comment on an issue' })
  create(
    @CurrentTenant() me: TenantPrincipal,
    @Param('issueId', ParseUUIDPipe) issueId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.comments.create(issueId, me.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List an issue’s comments' })
  list(@Param('issueId', ParseUUIDPipe) issueId: string) {
    return this.comments.list(issueId);
  }

  @Delete(':commentId')
  @Roles(Role.Owner, Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a comment (Owner/Admin)' })
  remove(
    @Param('issueId', ParseUUIDPipe) issueId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.comments.remove(issueId, commentId);
  }
}
