import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

/**
 * Holds the live socket.io Server so any service can emit without depending on
 * the gateway (which would be a circular dependency) or socket.io types beyond
 * this seam. The gateway registers the server once it's up; broadcasters read it.
 */
@Injectable()
export class RealtimeServer {
  private server: Server | null = null;

  registerServer(server: Server): void {
    this.server = server;
  }

  /** The live server, or null before the gateway initialises (e.g. unit tests). */
  get(): Server | null {
    return this.server;
  }
}
