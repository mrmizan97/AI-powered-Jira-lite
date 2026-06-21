// MUST be first: turns the queue processors off before AppModule is imported, so
// this WS spec (which listens on a port) tears down without blocking worker
// connections. Notification delivery is covered in platform.e2e-spec.ts instead.
import './support/workers-off';
import { INestApplication } from '@nestjs/common';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { io, Socket } from 'socket.io-client';
import { startTestApp } from './support/e2e';

/**
 * M4 acceptance: realtime collaboration over a real socket.io connection
 * (SRS: FR-RT-1/3/4/5/6/7). Boots the app against real Postgres + Redis, listens
 * on a port, and drives genuine WebSocket clients: board broadcast, presence,
 * typing, event resume after a disconnect, plus the HTTP paths for optimistic
 * description editing and notifications.
 */
describe('Realtime (e2e)', () => {
  let app: INestApplication;
  let stop: () => Promise<void>;
  let url: string;

  let owner: string;
  let member: string;
  let projectId: string;
  let issueId: string;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const sockets: Socket[] = [];

  /** Connect an authenticated socket to the /board namespace. */
  const connect = (token: string): Promise<Socket> =>
    new Promise((resolve, reject) => {
      const s = io(`${url}/board`, {
        auth: { token },
        transports: ['websocket'],
        forceNew: true,
      });
      sockets.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });

  /** Resolve with the next `board` envelope of the given type. */
  const nextEvent = (s: Socket, type: string, timeoutMs = 6000): Promise<any> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        s.off('board', handler);
        reject(new Error(`timed out waiting for ${type}`));
      }, timeoutMs);
      const handler = (env: { type: string }) => {
        if (env.type === type) {
          clearTimeout(timer);
          s.off('board', handler);
          resolve(env);
        }
      };
      s.on('board', handler);
    });

  beforeAll(async () => {
    ({ app, stop } = await startTestApp());
    await app.listen(0);
    const port = (app.getHttpServer().address() as AddressInfo).port;
    url = `http://127.0.0.1:${port}`;

    const a = await request(app.getHttpServer())
      .post('/v1/auth/signup')
      .send({ email: 'ada@a.com', password: 'password123', name: 'Ada', orgName: 'Org A' })
      .expect(201);
    owner = a.body.accessToken;

    const invite = await request(app.getHttpServer())
      .post('/v1/invites')
      .set(auth(owner))
      .send({ email: 'mia@a.com', role: 'member' })
      .expect(201);
    const accepted = await request(app.getHttpServer())
      .post('/v1/invites/accept')
      .send({ token: invite.body.token, name: 'Mia', password: 'password123' })
      .expect(200);
    member = accepted.body.accessToken;

    const team = await request(app.getHttpServer())
      .post('/v1/teams')
      .set(auth(owner))
      .send({ name: 'Platform' })
      .expect(201);
    const project = await request(app.getHttpServer())
      .post('/v1/projects')
      .set(auth(owner))
      .send({ name: 'Web', key: 'WEB', teamId: team.body.id })
      .expect(201);
    projectId = project.body.id;
  }, 180000);

  afterAll(async () => {
    for (const s of sockets) s.disconnect();
    // Let the server's disconnect handlers (presence.leave → Redis) finish
    // before app.close() tears Redis down, or they'd reject mid-flight.
    await new Promise((r) => setTimeout(r, 300));
    await stop?.();
  });

  it('broadcasts issue creation to a subscribed client (FR-RT-1)', async () => {
    const s = await connect(owner);
    expect(await s.emitWithAck('subscribe', { projectId, name: 'Ada' })).toEqual({
      ok: true,
    });

    const received = nextEvent(s, 'issue.created');
    const created = await request(app.getHttpServer())
      .post('/v1/issues')
      .set(auth(owner))
      .send({ projectId, title: 'Realtime me' })
      .expect(201);
    issueId = created.body.id;

    const env = await received;
    expect(env.data.id).toBe(issueId);
    expect(env.seq).toBeGreaterThan(0);
  });

  it('reports presence when a second viewer joins (FR-RT-3)', async () => {
    const s1 = await connect(owner);
    await s1.emitWithAck('subscribe', { projectId, name: 'Ada' });

    const presence = nextEvent(s1, 'presence');
    const s2 = await connect(member);
    await s2.emitWithAck('subscribe', { projectId, name: 'Mia' });

    const env = await presence;
    const names = (env.data as { name: string }[]).map((v) => v.name);
    expect(names).toEqual(expect.arrayContaining(['Ada', 'Mia']));
  });

  it('relays typing to others but not the sender (FR-RT-4)', async () => {
    const watcher = await connect(owner);
    await watcher.emitWithAck('subscribe', { projectId, name: 'Ada' });
    const typist = await connect(member);
    await typist.emitWithAck('subscribe', { projectId, name: 'Mia' });

    const typing = nextEvent(watcher, 'typing');
    typist.emit('typing', { projectId, issueId, isTyping: true });

    const env = await typing;
    expect(env.data.issueId).toBe(issueId);
    expect(env.data.isTyping).toBe(true);
  });

  it('replays events missed during a disconnect (FR-RT-7)', async () => {
    const s = await connect(owner);
    const firstEnv = nextEvent(s, 'issue.created');
    await s.emitWithAck('subscribe', { projectId, name: 'Ada' });

    // Create one issue while connected to learn a sequence number.
    await request(app.getHttpServer())
      .post('/v1/issues')
      .set(auth(owner))
      .send({ projectId, title: 'before disconnect' })
      .expect(201);
    const lastSeq = (await firstEnv).seq as number;

    // Disconnect, then create another issue the client can't have seen.
    s.disconnect();
    const missedIssue = await request(app.getHttpServer())
      .post('/v1/issues')
      .set(auth(owner))
      .send({ projectId, title: 'while offline' })
      .expect(201);

    // Reconnect with our cursor — the missed event must be replayed.
    const s2 = await connect(owner);
    const replayed = nextEvent(s2, 'issue.created');
    await s2.emitWithAck('subscribe', { projectId, name: 'Ada', lastSeq });

    const env = await replayed;
    expect(env.data.id).toBe(missedIssue.body.id);
    expect(env.seq).toBeGreaterThan(lastSeq);
  });

  it('edits the description with optimistic concurrency (FR-RT-5)', async () => {
    const first = await request(app.getHttpServer())
      .patch(`/v1/issues/${issueId}/description`)
      .set(auth(owner))
      .send({ body: 'first draft', baseVersion: 0 })
      .expect(200);
    expect(first.body.descriptionVersion).toBe(1);

    // A second edit from the now-stale base version is rejected.
    await request(app.getHttpServer())
      .patch(`/v1/issues/${issueId}/description`)
      .set(auth(member))
      .send({ body: 'conflicting', baseVersion: 0 })
      .expect(409);
  });
});
