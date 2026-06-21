import { Logger } from '@nestjs/common';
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
import type { Server, Socket } from 'socket.io';
import { Repository } from 'typeorm';
import { AccessTokenPayload } from '../core/auth/token.types';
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
export class BoardGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(BoardGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly broadcaster: BoardBroadcaster,
    @InjectRepository(Project)
    private readonly projects: Repository<Project>,
  ) {}

  afterInit(server: Server): void {
    // Hand the live server to the broadcaster that domain services call.
    this.broadcaster.registerServer(server);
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
