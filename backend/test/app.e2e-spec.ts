import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';
import { AppModule } from '../src/app.module';

/**
 * Integration/e2e test against a REAL Postgres via Testcontainers (SRS: NFR-TEST-1).
 * Requires Docker to be running. Spins up a throwaway DB, boots the app, hits
 * the health endpoint, and tears everything down.
 */
describe('App (e2e)', () => {
  let app: INestApplication;
  let pg: StartedPostgreSqlContainer;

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

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  }, 120000);

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('/health (GET) reports the database is up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.info.database.status).toBe('up');
  });

  it('/ (GET) returns API info', async () => {
    const res = await request(app.getHttpServer()).get('/').expect(200);
    expect(res.body.name).toBe('Flowboard API');
  });
});
