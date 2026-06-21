import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { Membership } from '../../identity/entities/membership.entity';
import { NotificationsModule } from '../../realtime/notifications/notifications.module';
import { RealtimeModule } from '../../realtime/realtime.module';
import { Comment } from '../entities/comment.entity';
import { Issue } from '../entities/issue.entity';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Comment, Issue, Membership]),
    RealtimeModule,
    NotificationsModule,
  ],
  controllers: [CommentsController],
  providers: [
    CommentsService,
    tenantRepositoryProvider(Comment),
    tenantRepositoryProvider(Issue),
    tenantRepositoryProvider(Membership),
  ],
})
export class CommentsModule {}
