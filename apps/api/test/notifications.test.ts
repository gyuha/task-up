import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { WebSocket } from 'ws';

const dir = mkdtempSync(join(tmpdir(), 'task-up-notifications-'));
process.env.DATA_DIR = dir;

type Agent = ReturnType<typeof request.agent>;
let app: INestApplication;
let owner: Agent; // 태스크를 만든다
let assignee: Agent;
let commenter: Agent;
let outsider: Agent; // Space 멤버지만 태스크와 무관하다
let space: any;
const ids: Record<string, number> = {};

const inbox = async (agent: Agent, query = 'state=unread') => (await agent.get(`/api/notifications?${query}`).expect(200)).body as any[];
const status = (name: string) => space.statuses.find((s: any) => s.name === name).id as number;
const newTask = async (body: object, listId = space.lists[0].id) => (await owner.post(`/api/lists/${listId}/tasks`).send(body).expect(201)).body;
const comment = (agent: Agent, taskId: number, body: string) => agent.post(`/api/tasks/${taskId}/comments`).send({ body }).expect(201);
/** 이 태스크로 받은 안 읽은 알림 */
const about = async (agent: Agent, taskId: number) => (await inbox(agent)).filter((n) => n.task.id === taskId);

beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  const signUp = async (name: string) => {
    const agent = request.agent(app.getHttpServer());
    const account = { email: `notify-${name}@test.dev`, password: 'password1' };
    await agent.post('/api/auth/register').send({ ...account, name }).expect(201);
    if (owner) {
      ids[name] = (await owner.get('/api/admin/users')).body.find((u: any) => u.email === account.email).id;
      await owner.post(`/api/admin/users/${ids[name]}/approve`).expect(204);
      await agent.post('/api/auth/login').send(account).expect(200);
      await owner.put(`/api/spaces/${space.id}/members/${ids[name]}`).send({ role: 'editor' }).expect(204);
    }
    return agent;
  };
  owner = await signUp('owner');
  space = (await owner.get('/api/spaces')).body[0];
  assignee = await signUp('assignee');
  commenter = await signUp('commenter');
  outsider = await signUp('outsider');
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true });
});

it('상태가 바뀌면 담당자·만든 사람·댓글 쓴 사람이 받고, 바꾼 본인과 무관한 사람은 받지 않는다', async () => {
  const task = await newTask({ title: '상태 알림', statusId: status('할일'), assigneeIds: [ids.assignee] });
  await comment(commenter, task.id, '참여합니다');
  const before = (await about(owner, task.id)).length;

  await assignee.patch(`/api/tasks/${task.id}`).send({ statusId: status('진행중') }).expect(200);
  expect(await about(owner, task.id)).toHaveLength(before + 1);
  expect((await about(commenter, task.id))[0]).toMatchObject({
    actorId: ids.assignee, from: '할일', to: '진행중', comment: null, read: false, archived: false,
    task: { id: task.id, title: '상태 알림' }, listCode: space.lists[0].code, spaceId: space.id,
  });
  expect((await about(assignee, task.id)).filter((n) => n.actorId === ids.assignee)).toEqual([]);
  expect(await about(outsider, task.id)).toEqual([]);

  // 상태가 아닌 변경이나 같은 상태로의 저장은 알리지 않는다.
  await owner.patch(`/api/tasks/${task.id}`).send({ title: '새 제목', statusId: status('진행중') }).expect(200);
  expect(await about(commenter, task.id)).toHaveLength(1);
  // 보드에서 끌어 옮긴 것도 상태 변경이다.
  await owner.patch(`/api/tasks/${task.id}/move`).send({ statusId: status('할일'), afterId: null }).expect(204);
  expect((await about(commenter, task.id))[0]).toMatchObject({ from: '진행중', to: '할일' });
});

it('댓글이 달리면 나머지 사람이 받고, 지운 댓글과 태스크의 알림은 사라진다', async () => {
  const task = await newTask({ title: '댓글 알림', assigneeIds: [ids.assignee] });
  await comment(commenter, task.id, '첫 댓글');
  expect((await about(owner, task.id)).map((n) => n.comment)).toEqual(['첫 댓글']);
  expect((await about(assignee, task.id)).map((n) => n.comment)).toEqual(['첫 댓글']);
  expect(await about(commenter, task.id)).toEqual([]);

  const { body: reply } = await comment(owner, task.id, '답변');
  expect((await about(commenter, task.id)).map((n) => n.comment)).toEqual(['답변']);
  await owner.delete(`/api/comments/${reply.id}`).expect(204);
  expect(await about(commenter, task.id)).toEqual([]);
  await owner.delete(`/api/tasks/${task.id}`).expect(204);
  expect(await about(assignee, task.id)).toEqual([]);
});

it('읽음과 보관을 바꾸고 되돌리며, 남의 알림은 건드릴 수 없다', async () => {
  const task = await newTask({ title: '읽음과 보관', assigneeIds: [ids.assignee] });
  await comment(owner, task.id, '확인해 주세요');
  const [{ id }] = await about(assignee, task.id);
  const where = async () => {
    const found = [];
    for (const state of ['unread', 'read', 'archived']) if ((await inbox(assignee, `state=${state}`)).some((n) => n.id === id)) found.push(state);
    return found;
  };
  const set = (body: object) => assignee.patch(`/api/notifications/${id}`).send(body).expect(204);
  expect(await where()).toEqual(['unread']);
  await set({ read: true });
  expect(await where()).toEqual(['read']);
  await set({ archived: true });
  expect(await where()).toEqual(['archived']);
  await set({ archived: false });
  expect(await where()).toEqual(['read']);
  await set({ read: false });
  expect(await where()).toEqual(['unread']);

  await owner.patch(`/api/notifications/${id}`).send({ read: true }).expect(404);
  await assignee.patch(`/api/notifications/${id}`).send({ userId: 1 }).expect(400);
  await assignee.get('/api/notifications?state=other').expect(400);
  await request(app.getHttpServer()).get('/api/notifications?state=unread').expect(401);
  expect(await where()).toEqual(['unread']);
});

it('Space로 거르고, 볼 수 없게 된 Space의 알림은 보이지 않는다', async () => {
  const { body: made } = await owner.post('/api/spaces').send({ name: '둘째' }).expect(201);
  const second = (await owner.get('/api/spaces')).body.find((s: any) => s.id === made.id);
  await owner.put(`/api/spaces/${second.id}/members/${ids.assignee}`).send({ role: 'viewer' }).expect(204);
  const task = await newTask({ title: '둘째 Space', assigneeIds: [ids.assignee] }, second.lists[0].id);
  await comment(owner, task.id, '다른 Space');

  expect((await inbox(assignee, `state=unread&spaceId=${second.id}`)).map((n) => n.task.id)).toEqual([task.id]);
  expect((await inbox(assignee, `state=unread&spaceId=${space.id}`)).some((n) => n.task.id === task.id)).toBe(false);
  expect(await about(assignee, task.id)).toHaveLength(1);
  await owner.delete(`/api/spaces/${second.id}/members/${ids.assignee}`).expect(204);
  expect(await about(assignee, task.id)).toEqual([]);
  expect(await inbox(assignee, `state=unread&spaceId=${second.id}`)).toEqual([]);
});

it('다른 Space로 옮기면서 상태가 바뀌어도 알린다', async () => {
  const { body: made } = await owner.post('/api/spaces').send({ name: '셋째' }).expect(201);
  const third = (await owner.get('/api/spaces')).body.find((s: any) => s.id === made.id);
  await owner.put(`/api/spaces/${third.id}/members/${ids.assignee}`).send({ role: 'editor' }).expect(204);
  await owner.post(`/api/spaces/${space.id}/statuses`).send({ name: '여기만 있는 상태', color: '#112233', type: 'active' }).expect(201);
  space = (await owner.get('/api/spaces')).body.find((s: any) => s.id === space.id);
  const task = await newTask({ title: '옮길 작업', statusId: status('여기만 있는 상태'), assigneeIds: [ids.assignee] });
  await owner.patch(`/api/tasks/${task.id}/list`).send({ listId: third.lists[0].id }).expect(204);
  const [found] = await about(assignee, task.id);
  expect(found).toMatchObject({ from: '여기만 있는 상태', spaceId: third.id, listCode: third.lists[0].code });
  expect(third.statuses.map((s: any) => s.name)).toContain(found.to);
});

it('보고 있던 목록만 한꺼번에 읽음·보관으로 바꾼다', async () => {
  const { body: made } = await owner.post('/api/spaces').send({ name: '넷째' }).expect(201);
  const fourth = (await owner.get('/api/spaces')).body.find((s: any) => s.id === made.id);
  await owner.put(`/api/spaces/${fourth.id}/members/${ids.assignee}`).send({ role: 'viewer' }).expect(204);
  const task = await newTask({ title: '한꺼번에', assigneeIds: [ids.assignee] }, fourth.lists[0].id);
  const here = async (state: string) => (await inbox(assignee, `state=${state}&spaceId=${fourth.id}`)).map((n) => n.comment);
  const all = (body: object, code = 204) => assignee.patch('/api/notifications').send({ spaceId: fourth.id, ...body }).expect(code);
  for (const body of ['하나', '둘', '셋']) await comment(owner, task.id, body);
  const elsewhere = (await inbox(assignee)).length - 3;
  const others = (await inbox(owner)).length;
  const upTo = (await inbox(assignee, `state=unread&spaceId=${fourth.id}`))[1].id;

  // 화면을 본 뒤에 온 '셋'은 남고, 다른 Space와 다른 사람의 알림은 그대로다.
  await all({ state: 'unread', upTo, read: true });
  expect(await here('unread')).toEqual(['셋']);
  expect(await here('read')).toEqual(['둘', '하나']);
  expect(await inbox(assignee)).toHaveLength(elsewhere + 1);
  expect(await inbox(owner)).toHaveLength(others);

  // 읽음 목록을 보관해도 안 읽은 것은 그대로다.
  await all({ state: 'read', upTo: upTo + 1000, archived: true });
  expect(await here('archived')).toEqual(['둘', '하나']);
  expect(await here('unread')).toEqual(['셋']);

  await all({ state: 'unread', upTo }, 400);
  await all({ state: 'unread', read: true }, 400);
  await owner.delete(`/api/spaces/${fourth.id}/members/${ids.assignee}`).expect(204);
  await assignee.patch('/api/notifications').send({ state: 'unread', upTo: upTo + 1000, archived: true }).expect(204);
  expect(await inbox(assignee)).toEqual([]);
  await owner.put(`/api/spaces/${fourth.id}/members/${ids.assignee}`).send({ role: 'viewer' }).expect(204);
  expect(await here('unread')).toEqual(['셋']); // 볼 수 없던 Space의 알림은 바뀌지 않았다.
});

it('실시간 신호는 알림을 받은 사람에게만 간다', async () => {
  const { port } = app.getHttpServer().address() as AddressInfo;
  const listen = async (name: string) => {
    const login = await request(app.getHttpServer()).post('/api/auth/login').send({ email: `notify-${name}@test.dev`, password: 'password1' });
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/live`, { headers: { cookie: (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0] } });
    const types: string[] = [];
    ws.on('message', (data) => types.push(JSON.parse(data.toString()).type));
    await new Promise((resolve) => ws.once('open', resolve));
    return { ws, types };
  };
  const [mine, other] = [await listen('assignee'), await listen('outsider')];
  const task = await newTask({ title: '실시간', assigneeIds: [ids.assignee] });
  await comment(owner, task.id, '도착');
  // 모두에게 가는 change가 뒤따라 오므로, 그것이 댓글과 생성 두 번 도착하면 앞선 신호도 다 온 것이다.
  await expect.poll(() => other.types.filter((t) => t === 'change').length).toBe(2);
  await expect.poll(() => mine.types.filter((t) => t === 'change').length).toBe(2);
  expect(mine.types).toContain('notification');
  expect(other.types).not.toContain('notification');
  mine.ws.close();
  other.ws.close();
});
