import { Injectable } from '@nestjs/common';
import { userRoom } from './board-events';
import { RealtimeServer } from './realtime-server';

/** The socket event a client listens on for live notifications. */
export const NOTIFICATION_CHANNEL = 'notification';

/**
 * Pushes a live notification to a specific user (SRS: FR-RT-6). Every socket
 * joins its own user room on connect, so this reaches all of that user's tabs,
 * on any instance, via the Redis adapter. Best-effort: a missed live push still
 * leaves the persisted notification to be fetched on next load.
 */
@Injectable()
export class NotificationBroadcaster {
  constructor(private readonly realtime: RealtimeServer) {}

  emitToUser(orgId: string, userId: string, payload: unknown): void {
    this.realtime.get()?.to(userRoom(orgId, userId)).emit(NOTIFICATION_CHANNEL, payload);
  }
}
