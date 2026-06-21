import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../core/redis/redis.constants';
import { boardRoom } from './board-events';

/** A viewer currently on a board. */
export interface Viewer {
  userId: string;
  name: string;
}

/** Idle expiry for a board's presence set (refreshed on every change). */
const PRESENCE_TTL = 3600;

/**
 * Tracks who is viewing each board (SRS: FR-RT-3). State lives in a Redis hash
 * keyed by socket id, so presence is correct across app instances and a dropped
 * socket cleans up on disconnect. The viewer list is de-duplicated by user, so
 * multiple tabs from one person show as a single presence.
 */
@Injectable()
export class PresenceService {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  private key(orgId: string, projectId: string): string {
    return `rt:${boardRoom(orgId, projectId)}:presence`;
  }

  async join(
    orgId: string,
    projectId: string,
    socketId: string,
    viewer: Viewer,
  ): Promise<Viewer[]> {
    const key = this.key(orgId, projectId);
    await this.redis.hset(key, socketId, JSON.stringify(viewer));
    await this.redis.expire(key, PRESENCE_TTL);
    return this.list(orgId, projectId);
  }

  async leave(
    orgId: string,
    projectId: string,
    socketId: string,
  ): Promise<Viewer[]> {
    await this.redis.hdel(this.key(orgId, projectId), socketId);
    return this.list(orgId, projectId);
  }

  /** Current viewers, one entry per distinct user. */
  async list(orgId: string, projectId: string): Promise<Viewer[]> {
    const raw = await this.redis.hvals(this.key(orgId, projectId));
    const byUser = new Map<string, Viewer>();
    for (const s of raw) {
      try {
        const v = JSON.parse(s) as Viewer;
        byUser.set(v.userId, v);
      } catch {
        // ignore a malformed entry rather than break presence
      }
    }
    return [...byUser.values()];
  }
}
