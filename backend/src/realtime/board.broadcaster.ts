import { Injectable, Logger } from '@nestjs/common';
import { BoardEventLog } from './board-event-log';
import {
  BOARD_CHANNEL,
  BoardEnvelope,
  BoardEventName,
  boardRoom,
} from './board-events';
import { RealtimeServer } from './realtime-server';

/**
 * The seam between domain services and the WebSocket layer (SRS: FR-RT-1). Domain
 * code depends on this, not the gateway, so it stays testable and free of
 * socket.io types. Durable board events are sequenced and buffered for replay
 * (FR-RT-7); ephemeral ones (presence, typing) are fire-and-forget.
 *
 * Cross-instance fan-out is handled by the socket.io Redis adapter (FR-RT-2), so
 * `server.to(room).emit` here reaches clients on every node.
 */
@Injectable()
export class BoardBroadcaster {
  private readonly logger = new Logger(BoardBroadcaster.name);

  constructor(
    private readonly realtime: RealtimeServer,
    private readonly log: BoardEventLog,
  ) {}

  /**
   * Emit a durable board event: assign a sequence, buffer it for resume, then
   * fan out. Best-effort — a realtime hiccup must never break the write that
   * triggered it.
   */
  async emitToBoard(
    orgId: string,
    projectId: string,
    type: BoardEventName,
    data: unknown,
  ): Promise<void> {
    try {
      const seq = await this.log.nextSeq(orgId, projectId);
      const envelope: BoardEnvelope = { type, data, seq, at: Date.now() };
      await this.log.append(orgId, projectId, envelope);
      this.realtime
        .get()
        ?.to(boardRoom(orgId, projectId))
        .emit(BOARD_CHANNEL, envelope);
    } catch (err) {
      this.logger.debug(`Failed to emit ${type}: ${(err as Error).message}`);
    }
  }

  /** Emit an ephemeral event (presence/typing) — no sequence, not replayed. */
  emitEphemeral(
    orgId: string,
    projectId: string,
    type: BoardEventName,
    data: unknown,
  ): void {
    const envelope: BoardEnvelope = { type, data, at: Date.now() };
    this.realtime
      .get()
      ?.to(boardRoom(orgId, projectId))
      .emit(BOARD_CHANNEL, envelope);
  }
}
