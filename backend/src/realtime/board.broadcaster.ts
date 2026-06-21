import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';
import { BoardEventName, boardRoom } from './board-events';

/**
 * The seam between domain services and the WebSocket layer. Services depend on
 * this (a plain singleton) instead of the gateway, so they stay testable and free
 * of socket.io types; the gateway registers its Server here once it's up.
 *
 * Single-instance fan-out for now — Redis pub/sub for multi-instance scale-out is
 * an M4 concern (SRS: FR-RT-2), and slots in behind this same interface.
 */
@Injectable()
export class BoardBroadcaster {
  private readonly logger = new Logger(BoardBroadcaster.name);
  private server: Server | null = null;

  /** Called by the gateway in afterInit. */
  registerServer(server: Server): void {
    this.server = server;
  }

  /** Push an event to everyone currently viewing the given board. */
  emitToBoard(
    orgId: string,
    projectId: string,
    event: BoardEventName,
    payload: unknown,
  ): void {
    if (!this.server) {
      // No gateway wired (e.g. a unit test) — broadcasting is best-effort.
      this.logger.debug(`No socket server; dropping ${event}`);
      return;
    }
    this.server.to(boardRoom(orgId, projectId)).emit(event, payload);
  }
}
