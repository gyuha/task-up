import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'task-up-docs-'));
process.env.DATA_DIR = dir;
const { createApp } = await import('../src/app.js');

describe('Offidia Docs API', () => {
  let app: INestApplication;
  let agent: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    app = await createApp();
    await app.init();
    agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/register').send({
      email: 'docs@test.local',
      name: 'Docs User',
      password: 'password123',
    }).expect(201);
    await agent.post('/api/auth/login').send({
      email: 'docs@test.local',
      password: 'password123',
    }).expect(200);
  });

  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('returns empty document initially and persists Offidia JSON', async () => {
    const empty = await agent.get('/api/docs/document').expect(200);
    expect(empty.body).toEqual({ content: null, rev: 0, updatedAt: null });

    const sampleDoc = JSON.stringify({
      format: 'offidia/notes',
      version: 1,
      docId: 'test-doc-1',
      title: 'Workspace Notes',
      home: 'p1',
      pages: [{ id: 'p1', title: 'Home', icon: '', parent: null, blocks: [] }],
      assets: {},
    });

    const saved = await agent.put('/api/docs/document').send({ content: sampleDoc }).expect(200);
    expect(saved.body.rev).toBe(1);
    expect(typeof saved.body.updatedAt).toBe('string');

    const loaded = await agent.get('/api/docs/document').expect(200);
    expect(loaded.body.rev).toBe(1);
    expect(loaded.body.content).toBe(sampleDoc);

    const updated = await agent.put('/api/docs/document').send({ content: sampleDoc }).expect(200);
    expect(updated.body.rev).toBe(2);
  });

  it('rejects invalid JSON', async () => {
    await agent.put('/api/docs/document').send({ content: '{not-json' }).expect(400);
    await agent.put('/api/docs/document').send({ content: '[]' }).expect(400);
  });
});
