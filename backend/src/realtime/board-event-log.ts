import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../core/redis/redis.constants';
import { BoardEnvelope, boardRoom } from './board-events';

/** Keep the last N durable events per board for replay on reconnect. */
const BUFFER_SIZE = 200;
/** Drop a board's buffer after this much idle time (seconds). */
const BUFFER_TTL = 3600;

/**
 * Per-board ordered event log in Redis, backing event resume (SRS: FR-RT-7). Each
 * durable event gets a monotonic sequence from INCR; a capped list holds the
 * recent envelopes so a client that reconnects with its last-seen seq can be
 * replayed exactly what it missed. Lives in Redis so it works across instances.
 */
@Injectable()
export class BoardEventLog {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  private seqKey(room: string): string {
    return `rt:${room}:seq`;
  }

  private logKey(room: string): string {
    return `rt:${room}:log`;
  }

  /** Next sequence number for a board (monotonic, starts at 1). */
  async nextSeq(orgId: string, projectId: string): Promise<number> {
    const key = this.seqKey(boardRoom(orgId, projectId));
    const seq = await this.redis.incr(key);
    await this.redis.expire(key, BUFFER_TTL);
    return seq;
  }

  /** Append a sequenced envelope to the replay buffer (newest first, capped). */
  async append(
    orgId: string,
    projectId: string,
    envelope: BoardEnvelope,
  ): Promise<void> {
    const key = this.logKey(boardRoom(orgId, projectId));
    await this.redis
      .multi()
      .lpush(key, JSON.stringify(envelope))
      .ltrim(key, 0, BUFFER_SIZE - 1)
      .expire(key, BUFFER_TTL)
      .exec();
  }

  /**
   * Envelopes with seq > afterSeq, oldest first — what a reconnecting client
   * missed. Returns at most BUFFER_SIZE; older gaps can't be replayed, so the
   * client should reconcile with a full refetch if its cursor is too old.
   */
  async since(
    orgId: string,
    projectId: string,
    afterSeq: number,
  ): Promise<BoardEnvelope[]> {
    const raw = await this.redis.lrange(
      this.logKey(boardRoom(orgId, projectId)),
      0,
      -1,
    );
    return raw
      .map((s) => JSON.parse(s) as BoardEnvelope)
      .filter((e) => typeof e.seq === 'number' && e.seq > afterSeq)
      .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  }
}
