import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from '../tracker/entities/project.entity';
import { BoardBroadcaster } from './board.broadcaster';
import { BoardEventLog } from './board-event-log';
import { BoardGateway } from './board.gateway';
import { NotificationBroadcaster } from './notification.broadcaster';
import { PresenceService } from './presence.service';
import { RealtimeServer } from './realtime-server';

/**
 * Realtime collaboration (SRS: FR-RT-1..8). Exports the broadcasters so domain
 * services can push board events and per-user notifications without touching
 * socket.io. RedisModule is global, so REDIS_CLIENT is available for presence,
 * the resume buffer, and the cross-instance adapter.
 */
@Module({
  imports: [JwtModule.register({}), TypeOrmModule.forFeature([Project])],
  providers: [
    BoardGateway,
    RealtimeServer,
    BoardBroadcaster,
    BoardEventLog,
    PresenceService,
    NotificationBroadcaster,
  ],
  exports: [BoardBroadcaster, NotificationBroadcaster],
})
export class RealtimeModule {}
