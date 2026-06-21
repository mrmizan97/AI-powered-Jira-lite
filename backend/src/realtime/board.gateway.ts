import { Inject, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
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
import { boardRoom } from './board-events';

/** What we stash on an authenticated socket after the handshake. */
interface SocketPrincipal {
  userId: string;
  orgId: string;
}

/**
 * WebSocket gateway for live boards (SRS: FR-RT-1/8). On connect it authenticates
 * the handshake with the same access secret as the HTTP API; a socket that can't
 * present a valid token is disconnected. Clients then `subscribe` to a board, and
 * we only let them join a room for a project that lives in their own org — so a
 * client can never receive another tenant's events.
 */
@WebSocketGateway({
  namespace: '/board',
  cors: { origin: true, credentials: true },
})
export class BoardGateway
  implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy
{
  private readonly logger = new Logger(BoardGateway.name);
  private pubSub: [Redis, Redis] | null = null;

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly broadcaster: BoardBroadcaster,
    @InjectRepository(Project)
    private readonly projects: Repository<Project>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  afterInit(server: Server): void {
    // Cross-instance fan-out (SRS: FR-RT-2, ADR-3): with the Redis adapter,
    // `server.to(room).emit()` reaches clients connected to OTHER app instances,
    // so realtime survives horizontal scaling. Falls back to single-instance
    // fan-out if Redis can't be reached, rather than failing the gateway.
    try {
      const pub = this.redis.duplicate();
      const sub = this.redis.duplicate();
      server.adapter(createAdapter(pub, sub));
      this.pubSub = [pub, sub];
      this.logger.log('Board gateway using Redis adapter (multi-instance fan-out)');
    } catch (err) {
      this.logger.warn(
        `Redis adapter unavailable; single-instance fan-out only: ${(err as Error).message}`,
      );
    }
    // Hand the live server to the broadcaster that domain services call.
    this.broadcaster.registerServer(server);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pubSub) {
      await Promise.all(this.pubSub.map((c) => c.quit().catch(() => undefined)));
    }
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
      };
      client.data.principal = principal;
    } catch {
      // No valid token → no connection. The client sees a connect_error.
      this.logger.debug('Rejecting unauthenticated socket');
      client.disconnect(true);
    }
  }

  @SubscribeMessage('subscribe')
  async subscribe(
    client: Socket,
    payload: { projectId?: string },
  ): Promise<{ ok: boolean }> {
    const principal = client.data.principal as SocketPrincipal | undefined;
    const projectId = payload?.projectId;
    if (!principal || !projectId) {
      return { ok: false };
    }
    // The project must belong to THIS socket's org (FR-RT-8) — otherwise a client
    // could subscribe to another tenant's board by id.
    const project = await this.projects.findOne({
      where: { id: projectId, orgId: principal.orgId },
    });
    if (!project) {
      return { ok: false };
    }
    await client.join(boardRoom(principal.orgId, projectId));
    return { ok: true };
  }

  @SubscribeMessage('unsubscribe')
  async unsubscribe(
    client: Socket,
    payload: { projectId?: string },
  ): Promise<{ ok: boolean }> {
    const principal = client.data.principal as SocketPrincipal | undefined;
    if (principal && payload?.projectId) {
      await client.leave(boardRoom(principal.orgId, payload.projectId));
    }
    return { ok: true };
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
