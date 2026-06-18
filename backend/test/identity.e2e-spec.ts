import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { buildDataSourceOptions } from '../src/core/database/data-source.options';
import { RefreshToken } from '../src/core/auth/entities/refresh-token.entity';
import { Invite } from '../src/identity/entities/invite.entity';
import { Membership } from '../src/identity/entities/membership.entity';
import { Organization } from '../src/identity/entities/organization.entity';
import { TeamMember } from '../src/identity/entities/team-member.entity';
import { Team } from '../src/identity/entities/team.entity';
import { User } from '../src/identity/entities/user.entity';
import { InitIdentity1718800000000 } from '../src/core/database/migrations/1718800000000-InitIdentity';

/**
 * M1 acceptance: tenancy, auth, RBAC, and — most importantly — that two orgs
 * cannot see or touch each other's data (SRS: NFR-SEC-1, FR-TEN-2/4/6).
 * Runs against a real Postgres via Testcontainers, with the real migration.
 */
describe('Identity & isolation (e2e)', () => {
  let app: INestApplication;
  let pg: StartedPostgreSqlContainer;
  let migrationDs: DataSource;

  // Org A (owner) + Org B (owner) sessions, filled during setup.
  let aAccess: string;
  let aRefresh: string;
  let bAccess: string;
  let aTeamId: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    pg = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('flowboard')
      .withUsername('flowboard')
      .withPassword('flowboard')
      .start();

    process.env.DB_HOST = pg.getHost();
    process.env.DB_PORT = String(pg.getMappedPort(5432));
    process.env.DB_USERNAME = pg.getUsername();
    process.env.DB_PASSWORD = pg.getPassword();
    process.env.DB_NAME = pg.getDatabase();
    process.env.JWT_ACCESS_SECRET = 'test-access-secret';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
    process.env.JWT_ACCESS_TTL = '15m';
    process.env.JWT_REFRESH_TTL = '7d';

    // Build the schema via the real migration.
    migrationDs = new DataSource({
      ...buildDataSourceOptions(process.env),
      entities: [
        Organization,
        User,
        Membership,
        Team,
        TeamMember,
        Invite,
        RefreshToken,
      ],
      migrations: [InitIdentity1718800000000],
    });
    await migrationDs.initialize();
    await migrationDs.runMigrations();
    await migrationDs.destroy();

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  }, 180000);

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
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
