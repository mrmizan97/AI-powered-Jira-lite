import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { RedisService } from '../src/core/redis/redis.service';
import { startTestApp } from './support/e2e';

/**
 * M3 acceptance: the platform plumbing actually works end to end (SRS: FR-PLAT-1/4,
 * NFR-REL-2/3). A real action enqueues an audit event, the BullMQ worker persists
 * it, and an Admin can read it back — scoped to their org. Plus a Redis cache
 * round-trip. Runs against real Postgres + Redis via Testcontainers.
 */
describe('Platform plumbing (e2e)', () => {
  let app: INestApplication;
  let stop: () => Promise<void>;

  let aOwner: string;
  let aMember: string;
  let bOwner: string;
  let issueId: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  /** Poll the audit endpoint until the worker has processed our event. */
  const waitForAudit = async (token: string, action: string) => {
    for (let i = 0; i < 40; i++) {
      const res = await request(app.getHttpServer())
        .get(`/v1/audit?action=${action}`)
        .set(auth(token));
      if (res.status === 200 && res.body.length > 0) return res.body;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`audit event "${action}" never appeared`);
  };

  beforeAll(async () => {
    ({ app, stop } = await startTestApp());

    const a = await request(app.getHttpServer())
      .post('/v1/auth/signup')
      .send({ email: 'ada@a.com', password: 'password123', name: 'Ada', orgName: 'Org A' })
      .expect(201);
    aOwner = a.body.accessToken;

    const b = await request(app.getHttpServer())
      .post('/v1/auth/signup')
      .send({ email: 'bob@b.com', password: 'password123', name: 'Bob', orgName: 'Org B' })
      .expect(201);
    bOwner = b.body.accessToken;

    const invite = await request(app.getHttpServer())
      .post('/v1/invites')
      .set(auth(aOwner))
      .send({ email: 'mia@a.com', role: 'member' })
      .expect(201);
    const accepted = await request(app.getHttpServer())
      .post('/v1/invites/accept')
      .send({ token: invite.body.token, name: 'Mia', password: 'password123' })
      .expect(200);
    aMember = accepted.body.accessToken;

    const team = await request(app.getHttpServer())
      .post('/v1/teams')
      .set(auth(aOwner))
      .send({ name: 'Platform' })
      .expect(201);
    const project = await request(app.getHttpServer())
      .post('/v1/projects')
      .set(auth(aOwner))
      .send({ name: 'Web', key: 'WEB', teamId: team.body.id })
      .expect(201);

    const issue = await request(app.getHttpServer())
      .post('/v1/issues')
      .set(auth(aOwner))
      .send({ projectId: project.body.id, title: 'Audit me' })
      .expect(201);
    issueId = issue.body.id;
  }, 180000);

  afterAll(async () => {
    await stop?.();
  });

  it('processes the audit job and an Admin can read the event back (FR-PLAT-1/4)', async () => {
    const entries = await waitForAudit(aOwner, 'issue.created');
    const entry = entries.find((e: { targetId: string }) => e.targetId === issueId);
    expect(entry).toBeDefined();
    expect(entry.action).toBe('issue.created');
    expect(entry.actorId).toBeTruthy();
    expect(entry.metadata.title).toBe('Audit me');
  });

  it('RBAC: a Member cannot read the audit log', async () => {
    await request(app.getHttpServer())
      .get('/v1/audit')
      .set(auth(aMember))
      .expect(403);
  });

  it('ISOLATION: Org B sees none of Org A audit events', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/audit')
      .set(auth(bOwner))
      .expect(200);
    expect(res.body).toHaveLength(0);
  });

  it('Redis cache round-trips a value (NFR-REL-3 infra)', async () => {
    const redis = app.get(RedisService);
    await redis.set('e2e:greeting', { hello: 'world' }, 60);
    expect(await redis.get('e2e:greeting')).toEqual({ hello: 'world' });
    expect(await redis.ping()).toBe(true);
  });

  it('delivers an assignment notification to the assignee (FR-RT-6)', async () => {
    const members = await request(app.getHttpServer())
      .get('/v1/members')
      .set(auth(aOwner))
      .expect(200);
    const miaMembershipId = members.body.find(
      (m: { user: { email: string } }) => m.user.email === 'mia@a.com',
    ).id;

    await request(app.getHttpServer())
      .patch(`/v1/issues/${issueId}`)
      .set(auth(aOwner))
      .send({ assigneeId: miaMembershipId })
      .expect(200);

    // Delivery is async via the worker — poll the assignee's notifications.
    let assigned: { type: string; issueId: string } | undefined;
    for (let i = 0; i < 40 && !assigned; i++) {
      const res = await request(app.getHttpServer())
        .get('/v1/notifications')
        .set(auth(aMember))
        .expect(200);
      assigned = res.body.find((n: { type: string }) => n.type === 'assigned');
      if (!assigned) await new Promise((r) => setTimeout(r, 250));
    }
    expect(assigned).toBeDefined();
    expect(assigned!.issueId).toBe(issueId);
  });

  it('keeps notifications private — Org B sees none', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/notifications')
      .set(auth(bOwner))
      .expect(200);
    expect(res.body).toHaveLength(0);
  });
});
