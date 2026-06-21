import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { RealtimeModule } from '../../realtime/realtime.module';
import { Comment } from '../entities/comment.entity';
import { Issue } from '../entities/issue.entity';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';

@Module({
  imports: [TypeOrmModule.forFeature([Comment, Issue]), RealtimeModule],
  controllers: [CommentsController],
  providers: [
    CommentsService,
    tenantRepositoryProvider(Comment),
    tenantRepositoryProvider(Issue),
  ],
})
export class CommentsModule {}
