import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'task-up-cc-'));
process.env.DATA_DIR = dir;

let app: INestApplication;
let alice: ReturnType<typeof request.agent>;
let bob: ReturnType<typeof request.agent>;
let ids: number[];
let space: any;
let listId: number;
const newTask = async (body: object) => (await alice.post(`/api/lists/${listId}/tasks`).send(body).expect(201)).body;
const read = async (id: number) => (await alice.get(`/api/tasks/${id}`).expect(200)).body;

beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  alice = request.agent(app.getHttpServer());
  bob = request.agent(app.getHttpServer());
  await alice.post('/api/auth/register').send({ email: 'alice@test.dev', password: 'password1', name: 'Alice' }).expect(201);
  await bob.post('/api/auth/register').send({ email: 'bob@test.dev', password: 'password1', name: 'Bob' }).expect(201);
  const pending = (await alice.get('/api/admin/users').expect(200)).body.find((u: any) => u.email === 'bob@test.dev');
  await alice.post(`/api/admin/users/${pending.id}/approve`).expect(204);
  await bob.post('/api/auth/login').send({ email: 'bob@test.dev', password: 'password1' }).expect(200);
  ids = (await alice.get('/api/users')).body.map((u: any) => u.id);
  space = (await alice.get('/api/spaces').expect(200)).body[0];
  listId = space.lists[0].id;
  await alice.put(`/api/spaces/${space.id}/members/${pending.id}`).send({ role: 'editor' }).expect(204);
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true });
});

describe('동시 쓰기', () => {
  it('같은 태스크의 서로 다른 필드를 동시에 바꿔도 모두 남는다', async () => {
    for (let round = 0; round < 10; round++) {
      const task = await newTask({ title: 'race' });
      const patches = [{ title: 'renamed' }, { priority: 2 }, { dueDate: '2026-12-20' }, { description: 'text' }, { statusId: space.statuses[3].id }, { assigneeIds: ids }];
      const results = await Promise.all(patches.map((p, i) => (i % 2 ? alice : bob).patch(`/api/tasks/${task.id}`).send(p)));
      expect(results.map((r) => r.status)).toEqual(patches.map(() => 200));
      expect(await read(task.id)).toMatchObject(Object.assign({}, ...patches));
    }
  });

  it('동시에 만들고 옮겨도 순서 번호가 겹치지 않는다', async () => {
    const statusId = space.statuses[1].id;
    const made = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? alice : bob).post(`/api/lists/${listId}/tasks`).send({ title: `t${i}`, statusId })));
    expect(made.map((r) => r.status)).toEqual(made.map(() => 201));
    const moves = await Promise.all(made.map((r, i) => (i % 2 ? alice : bob).patch(`/api/tasks/${r.body.id}/move`).send({ statusId, afterId: null })));
    expect(moves.map((r) => r.status)).toEqual(moves.map(() => 204));
    const column = (await alice.get(`/api/lists/${listId}/tasks`)).body.filter((t: any) => t.statusId === statusId);
    expect(column.map((t: any) => t.position)).toEqual(column.map((_: any, i: number) => i + 1));
  });
});

describe('오래된 화면에서 저장', () => {
  it('담당자와 태그는 각자 더하고 뺀 것만 합친다', async () => {
    const task = await newTask({ title: 'merge', assigneeIds: [ids[0]] });
    await alice.patch(`/api/tasks/${task.id}`).send({ assigneeIds: [], base: { assigneeIds: [ids[0]] } }).expect(200);
    await bob.patch(`/api/tasks/${task.id}`).send({ assigneeIds: ids, base: { assigneeIds: [ids[0]] } }).expect(200);
    expect((await read(task.id)).assigneeIds).toEqual([ids[1]]);
  });

  it('남이 바꾼 제목과 설명은 덮어쓰지 않고 409로 현재 값을 알린다', async () => {
    const task = await newTask({ title: 'old', description: 'old' });
    for (const field of ['title', 'description']) {
      await alice.patch(`/api/tasks/${task.id}`).send({ [field]: 'alice', base: { [field]: 'old' } }).expect(200);
      const { body } = await bob.patch(`/api/tasks/${task.id}`).send({ [field]: 'bob', base: { [field]: 'old' } }).expect(409);
      expect(body.conflict).toEqual({ field, current: 'alice' });
      await bob.patch(`/api/tasks/${task.id}`).send({ [field]: 'alice', base: { [field]: 'old' } }).expect(200);
      await bob.patch(`/api/tasks/${task.id}`).send({ [field]: 'bob', base: { [field]: 'alice' } }).expect(200);
    }
    expect(await read(task.id)).toMatchObject({ title: 'bob', description: 'bob' });
  });

  it('기준 태스크가 다른 열로 갔으면 맨 뒤로 옮긴다', async () => {
    const [from, to] = [space.statuses[0].id, space.statuses[2].id];
    const [gone, last, moved] = [await newTask({ title: 'gone', statusId: from }), await newTask({ title: 'last', statusId: to }), await newTask({ title: 'moved', statusId: from })];
    await alice.patch(`/api/tasks/${moved.id}/move`).send({ statusId: to, afterId: gone.id }).expect(204);
    const column = (await alice.get(`/api/lists/${listId}/tasks`)).body.filter((t: any) => t.statusId === to);
    expect(column.map((t: any) => t.id)).toEqual([last.id, moved.id]);
  });
});

describe('실시간 연결', () => {
  const login = async (email: string) =>
    (await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'password1' })).headers['set-cookie'][0].split(';')[0];
  const url = () => `ws://127.0.0.1:${app.getHttpServer().address().port}/api/live`;
  const open = async (cookie: string) => {
    const ws = new WebSocket(url(), { headers: { cookie } });
    const messages: any[] = [];
    ws.on('message', (d) => messages.push(JSON.parse(d.toString())));
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    return { ws, messages, changes: () => messages.filter((m) => m.type === 'change'), users: () => messages.findLast((m) => m.type === 'presence')?.users };
  };
  const refused = (path: string, headers: object) =>
    new Promise((resolve) => new WebSocket(url() + path, { headers: { ...headers } }).on('unexpected-response', (_req, res) => resolve(res.statusCode)).on('error', () => {}));

  it('로그인하지 않았거나 다른 사이트에서 온 연결을 거부한다', async () => {
    const cookie = await login('alice@test.dev');
    expect(await refused('', {})).toBe(401);
    expect(await refused('', { cookie: 'taskup_session=nope' })).toBe(401);
    expect(await refused('', { cookie, origin: 'https://evil.example' })).toBe(403);
    expect(await refused('x', { cookie })).toBe(404);
  });

  it('모든 종류의 변경을 알리고, 실패한 요청은 알리지 않는다', async () => {
    const task = await newTask({ title: 'live' });
    const c = await open(await login('bob@test.dev'));
    const expectChange = async (call: PromiseLike<any>, change: object) => {
      const before = c.changes().length;
      const res = await call;
      expect(res.status).toBeLessThan(300);
      await expect.poll(() => c.changes().slice(before)).toEqual([{ type: 'change', ...change }]);
      return res.body;
    };
    const taskId = task.id;
    await expectChange(alice.post(`/api/lists/${listId}/tasks`).send({ title: 'n' }), { listId });
    await expectChange(alice.patch(`/api/tasks/${taskId}`).send({ priority: 1 }), { listId, taskId });
    await expectChange(alice.patch(`/api/tasks/${taskId}/move`).send({ statusId: task.statusId, afterId: null }), { listId, taskId });
    const comment = await expectChange(alice.post(`/api/tasks/${taskId}/comments`).send({ body: 'hi' }), { taskId });
    await expectChange(alice.delete(`/api/comments/${comment.id}`), { taskId });
    const item = await expectChange(alice.post(`/api/tasks/${taskId}/checklist`).send({ title: 'c' }), { taskId });
    await expectChange(alice.patch(`/api/checklist/${item.id}`).send({ done: true }), { taskId });
    await expectChange(alice.delete(`/api/checklist/${item.id}`), { taskId });
    const file = await expectChange(alice.post(`/api/tasks/${taskId}/attachments`).attach('file', Buffer.from('x'), 'x.txt'), { listId, taskId });
    await expectChange(alice.delete(`/api/attachments/${file.id}`), {});
    await expectChange(alice.post(`/api/spaces/${space.id}/tags`).send({ name: 'live', color: '#ffffff' }), {});
    const field = await expectChange(alice.post(`/api/spaces/${space.id}/fields`).send({ name: 'live', type: 'text' }), {});
    await expectChange(alice.patch(`/api/fields/${field.id}`).send({ name: 'live2' }), {});
    await expectChange(alice.delete(`/api/fields/${field.id}`), {});
    const list = await expectChange(alice.post(`/api/spaces/${space.id}/lists`).send({ name: 'L' }), {});
    await expectChange(alice.patch(`/api/lists/${list.id}`).send({ name: 'L2' }), {});
    await expectChange(alice.delete(`/api/lists/${list.id}`), {});
    await expectChange(alice.delete(`/api/tasks/${taskId}`), {});
    const before = c.changes().length;
    await alice.patch(`/api/tasks/${taskId}`).send({ priority: 1 }).expect(404);
    await expectChange(alice.post(`/api/lists/${listId}/tasks`).send({ title: 'after' }), { listId });
    expect(c.changes()).toHaveLength(before + 1);
    c.ws.close();
  });

  it('누가 어디를 보고 편집하는지 알리고, 나가거나 로그아웃하면 뺀다', async () => {
    const [a, b] = [await open(await login('alice@test.dev')), await open(await login('bob@test.dev'))];
    b.ws.send('not json');
    b.ws.send(JSON.stringify({ listId, taskId: 7, editing: 'title', extra: 1 }));
    await expect.poll(a.users).toEqual([
      { userId: ids[0], listId: null, taskId: null, editing: null }, { userId: ids[1], listId, taskId: 7, editing: 'title' },
    ]);
    b.ws.send(JSON.stringify({ listId: '<x>', editing: '<script>' }));
    await expect.poll(() => a.users()[1]).toEqual({ userId: ids[1], listId: null, taskId: null, editing: null });
    b.ws.terminate();
    await expect.poll(a.users).toHaveLength(1);
    const cookie = await login('bob@test.dev');
    const c = await open(cookie);
    const closed = new Promise((resolve) => c.ws.once('close', resolve));
    await request(app.getHttpServer()).post('/api/auth/logout').set('Cookie', cookie).expect(204);
    await closed;
    a.ws.close();
  });
});
