import { Inject, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { InjectRepository } from '@nestjs/typeorm';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import type { Server, Socket } from 'socket.io';
import { Repository } from 'typeorm';
import { AccessTokenPayload } from '../core/auth/token.types';
import { REDIS_CLIENT } from '../core/redis/redis.constants';
import { Project } from '../tracker/entities/project.entity';
import { BoardBroadcaster } from './board.broadcaster';
import { BoardEventLog } from './board-event-log';
import {
  BOARD_CHANNEL,
  BoardEnvelope,
  BoardEvent,
  boardRoom,
  userRoom,
} from './board-events';
import { PresenceService } from './presence.service';
import { RealtimeServer } from './realtime-server';

/** What we stash on an authenticated socket after the handshake. */
interface SocketPrincipal {
  userId: string;
  orgId: string;
  email: string;
}

/**
 * WebSocket gateway for live boards (SRS: FR-RT-1/3/4/7/8). Authenticates the
 * handshake with the access secret; each socket joins its own user room (for
 * notifications) and can subscribe to boards in its own org. On subscribe it
 * records presence and replays events missed since the client's last sequence,
 * and it relays typing. Disconnects clear presence.
 */
@WebSocketGateway({
  namespace: '/board',
  cors: { origin: true, credentials: true },
})
export class BoardGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy
{
  private readonly logger = new Logger(BoardGateway.name);
  private pubSub: [Redis, Redis] | null = null;

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly broadcaster: BoardBroadcaster,
    private readonly presence: PresenceService,
    private readonly eventLog: BoardEventLog,
    private readonly realtime: RealtimeServer,
    @InjectRepository(Project)
    private readonly projects: Repository<Project>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  afterInit(server: Server): void {
    // Cross-instance fan-out (SRS: FR-RT-2, ADR-3): with the Redis adapter,
    // `server.to(room).emit()` reaches clients on OTHER app instances too.
    // Skippable (single-process tests) — the adapter only adds value across
    // instances and otherwise just adds connections to tear down.
    if (process.env.WS_DISABLE_REDIS_ADAPTER !== '1') {
      try {
        const pub = this.redis.duplicate();
        const sub = this.redis.duplicate();
        // Swallow connection errors (incl. "Connection is closed" on shutdown).
        pub.on('error', () => undefined);
        sub.on('error', () => undefined);
        server.adapter(createAdapter(pub, sub));
        this.pubSub = [pub, sub];
        this.logger.log('Board gateway using Redis adapter (multi-instance fan-out)');
      } catch (err) {
        this.logger.warn(
          `Redis adapter unavailable; single-instance fan-out only: ${(err as Error).message}`,
        );
      }
    }
    this.realtime.registerServer(server);
  }

  onModuleDestroy(): void {
    // Drop the adapter's pub/sub connections. disconnect() tears down without a
    // QUIT command; any in-flight adapter command may still reject with
    // "Connection is closed", which the e2e teardown guard treats as benign.
    this.pubSub?.forEach((c) => c.disconnect());
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
      const principal: SocketPrincipal = {
        userId: payload.sub,
        orgId: payload.orgId,
        email: payload.email,
      };
      client.data.principal = principal;
      client.data.boards = new Set<string>();
      // Own user room, so notifications reach every tab of this user (FR-RT-6).
      await client.join(userRoom(principal.orgId, principal.userId));
    } catch {
      this.logger.debug('Rejecting unauthenticated socket');
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const principal = client.data.principal as SocketPrincipal | undefined;
    const boards = client.data.boards as Set<string> | undefined;
    if (!principal || !boards) return;
    // Drop presence on every board this socket was viewing.
    for (const projectId of boards) {
      const viewers = await this.presence.leave(
        principal.orgId,
        projectId,
        client.id,
      );
      this.broadcaster.emitEphemeral(
        principal.orgId,
        projectId,
        BoardEvent.Presence,
        viewers,
      );
    }
  }

  @SubscribeMessage('subscribe')
  async subscribe(
    client: Socket,
    payload: { projectId?: string; lastSeq?: number; name?: string },
  ): Promise<{ ok: boolean }> {
    const principal = client.data.principal as SocketPrincipal | undefined;
    const projectId = payload?.projectId;
    if (!principal || !projectId) return { ok: false };

    // The project must belong to THIS socket's org (FR-RT-8).
    const project = await this.projects.findOne({
      where: { id: projectId, orgId: principal.orgId },
    });
    if (!project) return { ok: false };

    await client.join(boardRoom(principal.orgId, projectId));
    (client.data.boards as Set<string>).add(projectId);

    // Replay anything missed since the client's cursor (FR-RT-7), in order.
    if (typeof payload.lastSeq === 'number' && payload.lastSeq > 0) {
      const missed = await this.eventLog.since(
        principal.orgId,
        projectId,
        payload.lastSeq,
      );
      for (const env of missed) {
        client.emit(BOARD_CHANNEL, env);
      }
    }

    // Announce presence to everyone on the board (FR-RT-3).
    const viewers = await this.presence.join(
      principal.orgId,
      projectId,
      client.id,
      { userId: principal.userId, name: payload.name || principal.email },
    );
    this.broadcaster.emitEphemeral(
      principal.orgId,
      projectId,
      BoardEvent.Presence,
      viewers,
    );
    return { ok: true };
  }

  @SubscribeMessage('unsubscribe')
  async unsubscribe(
    client: Socket,
    payload: { projectId?: string },
  ): Promise<{ ok: boolean }> {
    const principal = client.data.principal as SocketPrincipal | undefined;
    const projectId = payload?.projectId;
    if (principal && projectId) {
      await client.leave(boardRoom(principal.orgId, projectId));
      (client.data.boards as Set<string>)?.delete(projectId);
      const viewers = await this.presence.leave(
        principal.orgId,
        projectId,
        client.id,
      );
      this.broadcaster.emitEphemeral(
        principal.orgId,
        projectId,
        BoardEvent.Presence,
        viewers,
      );
    }
    return { ok: true };
  }

  /** Relay typing on an issue's comment box to others on the board (FR-RT-4). */
  @SubscribeMessage('typing')
  typing(
    client: Socket,
    payload: { projectId?: string; issueId?: string; isTyping?: boolean },
  ): void {
    const principal = client.data.principal as SocketPrincipal | undefined;
    if (!principal || !payload?.projectId || !payload?.issueId) return;
    const envelope: BoardEnvelope = {
      type: BoardEvent.Typing,
      data: {
        issueId: payload.issueId,
        userId: principal.userId,
        name: (client.data.name as string) || principal.email,
        isTyping: !!payload.isTyping,
      },
      at: Date.now(),
    };
    // client.to(...) excludes the sender — you don't see your own typing.
    client.to(boardRoom(principal.orgId, payload.projectId)).emit(BOARD_CHANNEL, envelope);
  }

  /** Token may arrive via socket.io auth payload or an Authorization header. */
  private extractToken(client: Socket): string {
    const fromAuth = (client.handshake.auth as { token?: string } | undefined)
      ?.token;
    if (fromAuth) return fromAuth;
    const header = client.handshake.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7);
    throw new Error('No token');
  }
}
