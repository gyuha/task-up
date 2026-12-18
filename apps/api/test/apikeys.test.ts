import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'task-up-keys-'));
process.env.DATA_DIR = dir;
const { createApp } = await import('../src/app.js');

describe('API Keys & Bearer Auth', () => {
  let app: INestApplication;
  let agent: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    app = await createApp();
    await app.init();
    agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/register').send({
      email: 'mcp@test.local',
      name: 'MCP User',
      password: 'password123',
    }).expect(201);
  });

  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('issues, authenticates via Bearer & X-API-Key, lists, and revokes API keys', async () => {
    const created = await agent.post('/api/auth/api-keys').send({ name: 'Claude MCP' }).expect(201);
    expect(created.body.key).toMatch(/^tup_[0-9a-f]{48}$/);
    expect(created.body.prefix).toBe(created.body.key.slice(0, 12));

    // Authenticate without cookies using Authorization: Bearer
    const meBearer = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${created.body.key}`)
      .expect(200);
    expect(meBearer.body.email).toBe('mcp@test.local');

    // Authenticate using X-API-Key
    await request(app.getHttpServer())
      .get('/api/docs/document')
      .set('X-API-Key', created.body.key)
      .expect(200);

    // List keys (should not include raw key)
    const list = await agent.get('/api/auth/api-keys').expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].name).toBe('Claude MCP');
    expect(list.body[0].key).toBeUndefined();

    // Revoke key
    await agent.delete(`/api/auth/api-keys/${created.body.id}`).expect(204);

    // Revoked key should be rejected
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${created.body.key}`)
      .expect(401);
  });
});
