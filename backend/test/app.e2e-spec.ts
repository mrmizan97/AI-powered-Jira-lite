import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startTestApp } from './support/e2e';

/**
 * Integration/e2e test against REAL Postgres + Redis via Testcontainers
 * (SRS: NFR-TEST-1). Requires Docker. Boots the app, checks the health endpoint
 * covers DB, Redis and the queue (NFR-REL-3), and tears everything down.
 */
describe('App (e2e)', () => {
  let app: INestApplication;
  let stop: () => Promise<void>;

  beforeAll(async () => {
    ({ app, stop } = await startTestApp());
  }, 180000);

  afterAll(async () => {
    await stop?.();
  });

  it('/health (GET) reports DB, Redis and the queue are up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.info.database.status).toBe('up');
    expect(res.body.info.redis.status).toBe('up');
    expect(res.body.info.queue.status).toBe('up');
  });

  it('/ (GET) returns API info', async () => {
    const res = await request(app.getHttpServer()).get('/').expect(200);
    expect(res.body.name).toBe('Flowboard API');
  });
});
