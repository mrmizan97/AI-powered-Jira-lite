import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { CurrentTenant } from '../../core/tenancy/current-tenant.decorator';
import { TenantPrincipal } from '../../core/tenancy/tenant-principal';
import { NotificationsService } from './notifications.service';

/**
 * A user's own notifications (SRS: FR-RT-6). Everything is scoped to the caller
 * from their token — you only ever see or touch your own.
 */
@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List my recent notifications' })
  list(@CurrentTenant() me: TenantPrincipal) {
    return this.notifications.list(me.orgId, me.userId);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'How many unread notifications I have' })
  async unreadCount(@CurrentTenant() me: TenantPrincipal) {
    return { count: await this.notifications.unreadCount(me.orgId, me.userId) };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one notification read' })
  markRead(
    @CurrentTenant() me: TenantPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(me.orgId, me.userId, id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark all my notifications read' })
  markAllRead(@CurrentTenant() me: TenantPrincipal) {
    return this.notifications.markAllRead(me.orgId, me.userId);
  }
}
