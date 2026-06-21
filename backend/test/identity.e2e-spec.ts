import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startTestApp } from './support/e2e';

/**
 * M1 acceptance: tenancy, auth, RBAC, and — most importantly — that two orgs
 * cannot see or touch each other's data (SRS: NFR-SEC-1, FR-TEN-2/4/6).
 * Runs against real Postgres + Redis via Testcontainers, with the real migrations.
 */
describe('Identity & isolation (e2e)', () => {
  let app: INestApplication;
  let stop: () => Promise<void>;

  // Org A (owner) + Org B (owner) sessions, filled during setup.
  let aAccess: string;
  let aRefresh: string;
  let bAccess: string;
  let aTeamId: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ({ app, stop } = await startTestApp());
  }, 180000);

  afterAll(async () => {
    await stop?.();
  });

  it('signs up two orgs, each owner gets a token pair', async () => {
    const a = await request(app.getHttpServer())
      .post('/v1/auth/signup')
      .send({
        email: 'ada@a.com',
        password: 'password123',
        name: 'Ada',
        orgName: 'Org A',
      })
      .expect(201);
    expect(a.body.accessToken).toBeDefined();
    aAccess = a.body.accessToken;
    aRefresh = a.body.refreshToken;

    const b = await request(app.getHttpServer())
      .post('/v1/auth/signup')
      .send({
        email: 'bob@b.com',
        password: 'password123',
        name: 'Bob',
        orgName: 'Org B',
      })
      .expect(201);
    bAccess = b.body.accessToken;
  });

  it('rejects duplicate email signup', async () => {
    await request(app.getHttpServer())
      .post('/v1/auth/signup')
      .send({
        email: 'ada@a.com',
        password: 'password123',
        name: 'Ada',
        orgName: 'Dup',
      })
      .expect(409);
  });

  it('Owner can create a team in their org', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/teams')
      .set(auth(aAccess))
      .send({ name: 'Platform' })
      .expect(201);
    aTeamId = res.body.id;
    expect(res.body.orgId).toBeDefined();
  });

  it('ISOLATION: Org B cannot list Org A teams', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/teams')
      .set(auth(bAccess))
      .expect(200);
    expect(res.body).toHaveLength(0);
  });

  it("ISOLATION: Org B gets 404 (not 403) fetching Org A's team by id", async () => {
    await request(app.getHttpServer())
      .get(`/v1/teams/${aTeamId}`)
      .set(auth(bAccess))
      .expect(404);
  });

  it('ISOLATION: Org B cannot delete Org A team', async () => {
    await request(app.getHttpServer())
      .delete(`/v1/teams/${aTeamId}`)
      .set(auth(bAccess))
      .expect(404);
    // Still there for Org A.
    await request(app.getHttpServer())
      .get(`/v1/teams/${aTeamId}`)
      .set(auth(aAccess))
      .expect(200);
  });

  it('requires authentication (deny-by-default)', async () => {
    await request(app.getHttpServer()).get('/v1/teams').expect(401);
  });

  it('RBAC: a Member cannot create a team; an Owner can', async () => {
    // Invite a member into Org A and accept it.
    const invite = await request(app.getHttpServer())
      .post('/v1/invites')
      .set(auth(aAccess))
      .send({ email: 'mia@a.com', role: 'member' })
      .expect(201);

    const accepted = await request(app.getHttpServer())
      .post('/v1/invites/accept')
      .send({ token: invite.body.token, name: 'Mia', password: 'password123' })
      .expect(200);
    const memberAccess = accepted.body.accessToken;

    await request(app.getHttpServer())
      .post('/v1/teams')
      .set(auth(memberAccess))
      .send({ name: 'Should fail' })
      .expect(403);
  });

  it('single-use invite cannot be accepted twice', async () => {
    const invite = await request(app.getHttpServer())
      .post('/v1/invites')
      .set(auth(aAccess))
      .send({ email: 'leo@a.com', role: 'member' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/v1/invites/accept')
      .send({ token: invite.body.token, name: 'Leo', password: 'password123' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/v1/invites/accept')
      .send({ token: invite.body.token, name: 'Leo', password: 'password123' })
      .expect(400);
  });

  it('refresh rotates tokens and rejects reuse of the old one', async () => {
    const first = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refreshToken: aRefresh })
      .expect(200);
    expect(first.body.refreshToken).not.toBe(aRefresh);

    // Reusing the original (now rotated) refresh token must fail.
    await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refreshToken: aRefresh })
      .expect(401);
  });

  it('/auth/me returns the current user, org, and role', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set(auth(aAccess))
      .expect(200);
    expect(res.body.email).toBe('ada@a.com');
    expect(res.body.role).toBe('owner');
    expect(res.body.org.name).toBe('Org A');
  });
});
