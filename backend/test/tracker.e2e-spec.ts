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
import { Activity } from '../src/tracker/entities/activity.entity';
import { Comment } from '../src/tracker/entities/comment.entity';
import { Issue } from '../src/tracker/entities/issue.entity';
import { IssueLabel } from '../src/tracker/entities/issue-label.entity';
import { Label } from '../src/tracker/entities/label.entity';
import { Project } from '../src/tracker/entities/project.entity';
import { InitIdentity1718800000000 } from '../src/core/database/migrations/1718800000000-InitIdentity';
import { InitTracker1718900000000 } from '../src/core/database/migrations/1718900000000-InitTracker';

/**
 * M2 acceptance: the core tracker — projects, issues, the board, comments, labels,
 * the activity trail — AND that none of it leaks across orgs (SRS: FR-CORE-1..7,
 * NFR-SEC-1). Runs against a real Postgres via Testcontainers with the real
 * migrations.
 */
describe('Tracker (e2e)', () => {
  let app: INestApplication;
  let pg: StartedPostgreSqlContainer;

  // Org A owner + a plain member; Org B owner.
  let aAccess: string;
  let aMemberAccess: string;
  let bAccess: string;

  let aTeamId: string;
  let aProjectId: string;
  let aLabelId: string;
  let aIssueId: string;
  let aMembershipId: string;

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

    const migrationDs = new DataSource({
      ...buildDataSourceOptions(process.env),
      entities: [
        Organization,
        User,
        Membership,
        Team,
        TeamMember,
        Invite,
        RefreshToken,
        Project,
        Issue,
        Label,
        IssueLabel,
        Comment,
        Activity,
      ],
      migrations: [InitIdentity1718800000000, InitTracker1718900000000],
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

    // --- Sign up two orgs; invite + accept a member into Org A. ---
    const a = await request(app.getHttpServer())
      .post('/v1/auth/signup')
      .send({ email: 'ada@a.com', password: 'password123', name: 'Ada', orgName: 'Org A' })
      .expect(201);
    aAccess = a.body.accessToken;

    const b = await request(app.getHttpServer())
      .post('/v1/auth/signup')
      .send({ email: 'bob@b.com', password: 'password123', name: 'Bob', orgName: 'Org B' })
      .expect(201);
    bAccess = b.body.accessToken;

    const invite = await request(app.getHttpServer())
      .post('/v1/invites')
      .set(auth(aAccess))
      .send({ email: 'mia@a.com', role: 'member' })
      .expect(201);
    const accepted = await request(app.getHttpServer())
      .post('/v1/invites/accept')
      .send({ token: invite.body.token, name: 'Mia', password: 'password123' })
      .expect(200);
    aMemberAccess = accepted.body.accessToken;

    // A team to own the project.
    const team = await request(app.getHttpServer())
      .post('/v1/teams')
      .set(auth(aAccess))
      .send({ name: 'Platform' })
      .expect(201);
    aTeamId = team.body.id;
  }, 180000);

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('Owner creates a project; key is echoed back', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/projects')
      .set(auth(aAccess))
      .send({ name: 'Web App', key: 'WEB', teamId: aTeamId })
      .expect(201);
    aProjectId = res.body.id;
    expect(res.body.key).toBe('WEB');
    expect(res.body.orgId).toBeDefined();
  });

  it('rejects a duplicate project key in the same org', async () => {
    await request(app.getHttpServer())
      .post('/v1/projects')
      .set(auth(aAccess))
      .send({ name: 'Another', key: 'WEB', teamId: aTeamId })
      .expect(400);
  });

  it('RBAC: a Member cannot create a project', async () => {
    await request(app.getHttpServer())
      .post('/v1/projects')
      .set(auth(aMemberAccess))
      .send({ name: 'Nope', key: 'NOPE', teamId: aTeamId })
      .expect(403);
  });

  it('Owner creates a label', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/labels')
      .set(auth(aAccess))
      .send({ name: 'bug', color: '#e74c3c' })
      .expect(201);
    aLabelId = res.body.id;
  });

  it('a Member can create an issue (with a label) — it lands in Todo', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/issues')
      .set(auth(aMemberAccess))
      .send({
        projectId: aProjectId,
        title: 'Checkout button does nothing on mobile',
        priority: 'high',
        labelIds: [aLabelId],
      })
      .expect(201);
    aIssueId = res.body.id;
    expect(res.body.status).toBe('todo');
    expect(res.body.position).toBeGreaterThan(0);
    expect(res.body.labels).toHaveLength(1);
  });

  it('records a "created" entry in the activity trail', async () => {
    const res = await request(app.getHttpServer())
      .get(`/v1/issues/${aIssueId}/activity`)
      .set(auth(aAccess))
      .expect(200);
    expect(res.body[0].field).toBe('created');
  });

  it('updating the status logs an old→new activity entry', async () => {
    await request(app.getHttpServer())
      .patch(`/v1/issues/${aIssueId}`)
      .set(auth(aMemberAccess))
      .send({ status: 'in_progress' })
      .expect(200);

    const res = await request(app.getHttpServer())
      .get(`/v1/issues/${aIssueId}/activity`)
      .set(auth(aAccess))
      .expect(200);
    const statusChange = res.body.find((a: { field: string }) => a.field === 'status');
    expect(statusChange.oldValue).toBe('todo');
    expect(statusChange.newValue).toBe('in_progress');
  });

  it('moves an issue to another column with a new position (FR-CORE-4)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/v1/issues/${aIssueId}/move`)
      .set(auth(aMemberAccess))
      .send({ status: 'in_review', position: 2500.5 })
      .expect(200);
    expect(res.body.status).toBe('in_review');
    expect(res.body.position).toBe(2500.5);
  });

  it('assigns the issue to a member', async () => {
    const members = await request(app.getHttpServer())
      .get('/v1/members')
      .set(auth(aAccess))
      .expect(200);
    aMembershipId = members.body[0].id;

    const res = await request(app.getHttpServer())
      .patch(`/v1/issues/${aIssueId}`)
      .set(auth(aAccess))
      .send({ assigneeId: aMembershipId })
      .expect(200);
    expect(res.body.assigneeId).toBe(aMembershipId);
  });

  it('filters issues by status, label, and free text', async () => {
    const byStatus = await request(app.getHttpServer())
      .get(`/v1/issues?projectId=${aProjectId}&status=in_review`)
      .set(auth(aAccess))
      .expect(200);
    expect(byStatus.body).toHaveLength(1);

    const byLabel = await request(app.getHttpServer())
      .get(`/v1/issues?projectId=${aProjectId}&labelId=${aLabelId}`)
      .set(auth(aAccess))
      .expect(200);
    expect(byLabel.body).toHaveLength(1);

    const byText = await request(app.getHttpServer())
      .get(`/v1/issues?projectId=${aProjectId}&q=checkout`)
      .set(auth(aAccess))
      .expect(200);
    expect(byText.body).toHaveLength(1);

    const noMatch = await request(app.getHttpServer())
      .get(`/v1/issues?projectId=${aProjectId}&q=zzz-nope`)
      .set(auth(aAccess))
      .expect(200);
    expect(noMatch.body).toHaveLength(0);
  });

  it('comments on an issue', async () => {
    await request(app.getHttpServer())
      .post(`/v1/issues/${aIssueId}/comments`)
      .set(auth(aMemberAccess))
      .send({ body: 'Reproduced on iOS Safari.' })
      .expect(201);
    const res = await request(app.getHttpServer())
      .get(`/v1/issues/${aIssueId}/comments`)
      .set(auth(aAccess))
      .expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].body).toContain('iOS Safari');
  });

  // --- Isolation: Org B must never see or touch Org A's tracker data ---

  it('ISOLATION: Org B cannot list Org A projects', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/projects')
      .set(auth(bAccess))
      .expect(200);
    expect(res.body).toHaveLength(0);
  });

  it("ISOLATION: Org B gets 404 fetching Org A's issue by id", async () => {
    await request(app.getHttpServer())
      .get(`/v1/issues/${aIssueId}`)
      .set(auth(bAccess))
      .expect(404);
  });

  it('ISOLATION: Org B cannot move Org A issue', async () => {
    await request(app.getHttpServer())
      .patch(`/v1/issues/${aIssueId}/move`)
      .set(auth(bAccess))
      .send({ status: 'done', position: 10 })
      .expect(404);
  });

  it("ISOLATION: Org B's issue list for Org A's project id is empty", async () => {
    const res = await request(app.getHttpServer())
      .get(`/v1/issues?projectId=${aProjectId}`)
      .set(auth(bAccess))
      .expect(200);
    expect(res.body).toHaveLength(0);
  });

  it('requires authentication (deny-by-default)', async () => {
    await request(app.getHttpServer()).get('/v1/projects').expect(401);
    await request(app.getHttpServer()).get('/v1/issues').expect(401);
  });
});
