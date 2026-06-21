import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from '../tracker/entities/project.entity';
import { BoardBroadcaster } from './board.broadcaster';
import { BoardGateway } from './board.gateway';

/**
 * Realtime board collaboration (SRS: FR-RT-1/8). Exports {@link BoardBroadcaster}
 * so tracker services can push events without depending on socket.io directly.
 */
@Module({
  imports: [JwtModule.register({}), TypeOrmModule.forFeature([Project])],
  providers: [BoardGateway, BoardBroadcaster],
  exports: [BoardBroadcaster],
})
export class RealtimeModule {}
