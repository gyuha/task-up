import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'task-up-'));
process.env.DATA_DIR = dir;

let app: INestApplication;
let alice: ReturnType<typeof request.agent>;
let bob: ReturnType<typeof request.agent>;
let space: any;
let listId: number;
const status = (name: string) => space.statuses.find((s: any) => s.name === name).id as number;
const newTask = async (body: object) => (await alice.post(`/api/lists/${listId}/tasks`).send(body).expect(201)).body;
const uploads = () => readdirSync(join(dir, 'uploads')).length;

beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  app = await createApp();
  await app.init();
  alice = request.agent(app.getHttpServer());
  bob = request.agent(app.getHttpServer());
  await alice.post('/api/auth/register').send({ email: 'Alice@test.dev', password: 'password1', name: 'Alice' }).expect(201);
  await bob.post('/api/auth/register').send({ email: 'bob@test.dev', password: 'password1', name: 'Bob' }).expect(201);
  const pending = (await alice.get('/api/admin/users').expect(200)).body.find((u: any) => u.email === 'bob@test.dev');
  await alice.post(`/api/admin/users/${pending.id}/approve`).expect(204);
  await bob.post('/api/auth/login').send({ email: 'bob@test.dev', password: 'password1' }).expect(200);
  space = (await alice.get('/api/spaces').expect(200)).body[0];
  listId = space.lists[0].id;
  await alice.put(`/api/spaces/${space.id}/members/${pending.id}`).send({ role: 'editor' }).expect(204);
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true });
});

describe('인증', () => {
  it('미인증 요청을 모두 막는다', async () => {
    const anon = request(app.getHttpServer());
    for (const path of ['auth/me', 'users', 'spaces', `lists/${listId}/tasks`, 'tasks/1', 'attachments/1']) {
      await anon.get(`/api/${path}`).expect(401);
    }
    await anon.post(`/api/lists/${listId}/tasks`).send({ title: 'x' }).expect(401);
  });

  it('로그인, 로그아웃, 오류 응답이 맞고 비밀번호 해시를 노출하지 않는다', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/login').send({ email: 'alice@test.dev', password: 'wrong' }).expect(401);
    const res = await agent.post('/api/auth/login').send({ email: 'ALICE@test.dev', password: 'password1' }).expect(200);
    expect(Object.keys(res.body).sort()).toEqual(['color', 'createdAt', 'email', 'id', 'lastActiveAt', 'name', 'role', 'status']);
    expect(Object.keys((await agent.get('/api/users')).body[0])).not.toContain('passwordHash');
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
    await agent.post('/api/auth/register').send({ email: 'bob@test.dev', password: 'password1', name: 'B' }).expect(409);
    await agent.post('/api/auth/register').send({ email: 'c@test.dev', password: 'short', name: 'C' }).expect(400);
  });
});

describe('Space와 List', () => {
  it('생성, 이름 변경, 삭제가 된다', async () => {
    const { body } = await alice.post('/api/spaces').send({ name: 'Temp' }).expect(201);
    await alice.patch(`/api/spaces/${body.id}`).send({ name: 'Renamed' }).expect(204);
    await alice.patch(`/api/spaces/${body.id}`).send({ icon: 'rocket', color: '#112233' }).expect(204);
    await alice.patch(`/api/spaces/${body.id}`).send({ icon: 'not-an-icon' }).expect(400);
    const styled = (await alice.get('/api/spaces')).body.find((s: any) => s.id === body.id);
    expect(styled).toMatchObject({ name: 'Renamed', icon: 'rocket', color: '#112233' });
    const list = (await alice.post(`/api/spaces/${body.id}/lists`).send({ name: 'Sprint' }).expect(201)).body;
    await alice.patch(`/api/lists/${list.id}`).send({ name: 'Sprint 1' }).expect(204);
    const found = (await alice.get('/api/spaces')).body.find((s: any) => s.id === body.id);
    expect(found.name).toBe('Renamed');
    expect(found.statuses).toHaveLength(4);
    expect(found.lists.map((l: any) => l.name)).toEqual(['List', 'Sprint 1']);
    await alice.post(`/api/lists/${list.id}/tasks`).send({ title: 'gone' }).expect(201);
    await alice.delete(`/api/spaces/${body.id}`).expect(204);
    await alice.get(`/api/lists/${list.id}/tasks`).expect(404);
    await alice.delete(`/api/spaces/${body.id}`).expect(404);
  });
});

describe('Space 태스크 합치기', () => {
  it('Space의 모든 리스트의 태스크를 리스트 순서대로 합쳐 돌려준다', async () => {
    const { body: sp } = await alice.post('/api/spaces').send({ name: 'Merge' }).expect(201);
    const first = (await alice.get('/api/spaces')).body.find((s: any) => s.id === sp.id).lists[0];
    const second = (await alice.post(`/api/spaces/${sp.id}/lists`).send({ name: 'Second' }).expect(201)).body;
    const add = (id: number, title: string) => alice.post(`/api/lists/${id}/tasks`).send({ title }).expect(201);
    await add(second.id, 'b1');
    await add(first.id, 'a1');
    await add(first.id, 'a2');
    const merged = (await alice.get(`/api/spaces/${sp.id}/tasks`).expect(200)).body;
    expect(merged.map((t: any) => t.title)).toEqual(['a1', 'a2', 'b1']);
    expect(merged.map((t: any) => t.listId)).toEqual([first.id, first.id, second.id]);
    // 다른 Space의 태스크는 섞이지 않는다.
    expect(merged.map((t: any) => t.title)).not.toContain('gone');
    await alice.get('/api/spaces/999999/tasks').expect(404);
    await request(app.getHttpServer()).get(`/api/spaces/${sp.id}/tasks`).expect(401);
    await alice.delete(`/api/spaces/${sp.id}`).expect(204);
  });
});

describe('상태 편집', () => {
  it('상태는 Space마다 따로라서 한 Space를 고쳐도 다른 Space와 새 Space는 그대로다', async () => {
    const make = async (name: string) => (await alice.post('/api/spaces').send({ name }).expect(201)).body;
    const [one, two] = [await make('One'), await make('Two')];
    const statuses = async (id: number) => (await alice.get('/api/spaces')).body.find((s: any) => s.id === id).statuses;
    expect((await statuses(one.id)).map((s: any) => s.name)).toEqual(['할일', '진행중', '완료', '종료']);
    const [todo] = await statuses(one.id);
    await alice.patch(`/api/statuses/${todo.id}`).send({ name: '백로그' }).expect(204);
    await alice.post(`/api/spaces/${one.id}/statuses`).send({ name: '검토', color: '#ff0000', type: 'active' }).expect(201);
    expect((await statuses(one.id)).map((s: any) => s.name)).toEqual(['백로그', '진행중', '검토', '완료', '종료']);
    expect((await statuses(two.id)).map((s: any) => s.name)).toEqual(['할일', '진행중', '완료', '종료']);
    const three = await make('Three');
    expect((await statuses(three.id)).map((s: any) => s.name)).toEqual(['할일', '진행중', '완료', '종료']);
    for (const id of [one.id, two.id, three.id]) await alice.delete(`/api/spaces/${id}`).expect(204);
  });

  it('만들고, 바꾸고, 순서를 옮기고, 태스크를 잃지 않고 지운다', async () => {
    const { body } = await alice.post('/api/spaces').send({ name: 'Flow' }).expect(201);
    const find = async () => (await alice.get('/api/spaces')).body.find((s: any) => s.id === body.id);
    const names = async () => (await find()).statuses.map((s: any) => s.name);
    const review = (await alice.post(`/api/spaces/${body.id}/statuses`).send({ name: '검토', color: '#ff0000', type: 'active' }).expect(201)).body;
    expect(await names()).toEqual(['할일', '진행중', '검토', '완료', '종료']);
    await alice.patch(`/api/statuses/${review.id}`).send({ name: '리뷰', color: '#00ff00', position: 1 }).expect(204);
    expect(await names()).toEqual(['할일', '리뷰', '진행중', '완료', '종료']);
    await alice.patch(`/api/statuses/${review.id}`).send({ position: 99 }).expect(204);
    expect((await names())[2]).toBe('리뷰');

    const { statuses, lists } = await find();
    const [first, hold] = statuses;
    const add = async (title: string, statusId: number) => (await alice.post(`/api/lists/${lists[0].id}/tasks`).send({ title, statusId }).expect(201)).body;
    await add('a', hold.id); await add('b', review.id); await add('c', review.id);
    await alice.delete(`/api/statuses/${review.id}`).expect(400);
    await alice.delete(`/api/statuses/${review.id}?moveTo=${review.id}`).expect(400);
    await alice.delete(`/api/statuses/${review.id}?moveTo=${status('할일')}`).expect(400);
    await alice.delete(`/api/statuses/${first.id}?moveTo=${hold.id}`).expect(400);
    await alice.delete(`/api/statuses/${review.id}?moveTo=${hold.id}`).expect(204);
    const tasks = (await alice.get(`/api/lists/${lists[0].id}/tasks`)).body;
    expect(tasks.map((t: any) => [t.title, t.statusId])).toEqual([['a', hold.id], ['b', hold.id], ['c', hold.id]]);

    await alice.post(`/api/spaces/${body.id}/statuses`).send({ name: '할일', color: '#ff0000', type: 'active' }).expect(400);
    await alice.post(`/api/spaces/${body.id}/statuses`).send({ name: 'x', color: '#ff0000', type: 'closed' }).expect(400);
    await alice.delete(`/api/spaces/${body.id}`).expect(204);
  });
});

describe('태스크', () => {
  it('모든 필드를 저장하고 활동을 기록한다', async () => {
    const [a, b] = (await alice.get('/api/users')).body;
    const tag = (await alice.post(`/api/spaces/${space.id}/tags`).send({ name: 'site', color: '#ffeb08' }).expect(201)).body;
    const task = await newTask({ title: '  결제 연동 ' });
    expect(task.title).toBe('결제 연동');
    await bob.patch(`/api/tasks/${task.id}`).send({
      statusId: status('진행중'), priority: 1, startDate: '2026-12-17', dueDate: '2026-12-20',
      assigneeIds: [a.id, b.id], tagIds: [tag.id], description: '설명',
    }).expect(200);
    await alice.patch(`/api/tasks/${task.id}`).send({ assigneeIds: [b.id], priority: null }).expect(200);
    const saved = (await alice.get(`/api/tasks/${task.id}`)).body;
    expect(saved).toMatchObject({
      statusId: status('진행중'), priority: null, startDate: '2026-12-17', dueDate: '2026-12-20',
      assigneeIds: [b.id], tagIds: [tag.id], description: '설명',
    });
    const log = saved.activities.map((x: any) => [x.field, x.from, x.to, x.userId]);
    expect(log).toContainEqual(['status', '할일', '진행중', b.id]);
    expect(log).toContainEqual(['priority', null, 'Urgent', b.id]);
    expect(log).toContainEqual(['assignees', 'Alice', null, a.id]);
  });

  it('잘못된 값을 거부하고 아무것도 바꾸지 않는다', async () => {
    const other = (await alice.post('/api/spaces').send({ name: 'Other' })).body;
    const foreign = (await alice.get('/api/spaces')).body.find((s: any) => s.id === other.id).statuses[0].id;
    const task = await newTask({ title: 'valid', dueDate: '2026-12-10' });
    const bad = [
      { title: ' ' }, { priority: 5 }, { dueDate: '2026-02-30' }, { dueDate: 'tomorrow' }, { startDate: '2026-12-11' },
      { statusId: foreign }, { assigneeIds: [999] }, { tagIds: [999] }, { createdById: 2 }, { title: null },
    ];
    for (const body of bad) await alice.patch(`/api/tasks/${task.id}`).send(body).expect(400);
    const after = (await alice.get(`/api/tasks/${task.id}`)).body;
    expect(after).toMatchObject({ title: 'valid', dueDate: '2026-12-10', startDate: null, priority: null });
    expect(after.activities).toHaveLength(1);
    await alice.get('/api/tasks/99999').expect(404);
  });

  it('상태를 옮기고 순서를 유지한다', async () => {
    const hold = status('종료');
    const [x, y, z] = [await newTask({ title: 'x', statusId: hold }), await newTask({ title: 'y', statusId: hold }), await newTask({ title: 'z' })];
    const order = async () =>
      (await alice.get(`/api/lists/${listId}/tasks`)).body.filter((t: any) => t.statusId === hold).map((t: any) => t.title);
    await alice.patch(`/api/tasks/${z.id}/move`).send({ statusId: hold, afterId: x.id }).expect(204);
    expect(await order()).toEqual(['x', 'z', 'y']);
    await alice.patch(`/api/tasks/${y.id}/move`).send({ statusId: hold, afterId: null }).expect(204);
    expect(await order()).toEqual(['y', 'x', 'z']);
  });

  it('서브태스크, 체크리스트, 댓글을 다룬다', async () => {
    const parent = await newTask({ title: 'parent' });
    const child = await newTask({ title: 'child', parentId: parent.id });
    await alice.post(`/api/lists/${listId}/tasks`).send({ title: 'deep', parentId: child.id }).expect(400);
    const item = (await alice.post(`/api/tasks/${parent.id}/checklist`).send({ title: 'check' }).expect(201)).body;
    await alice.patch(`/api/checklist/${item.id}`).send({ done: true }).expect(204);
    const comment = (await alice.post(`/api/tasks/${parent.id}/comments`).send({ body: '안녕' }).expect(201)).body;
    await bob.delete(`/api/comments/${comment.id}`).expect(403);
    const saved = (await alice.get(`/api/tasks/${parent.id}`)).body;
    expect(saved.checklist[0]).toMatchObject({ title: 'check', done: true });
    expect(saved.comments[0].body).toBe('안녕');
    await alice.delete(`/api/comments/${comment.id}`).expect(204);
    await alice.delete(`/api/tasks/${parent.id}`).expect(204);
    await alice.get(`/api/tasks/${child.id}`).expect(404);
  });
});

describe('종속, 이동, 보관, 댓글 수정', () => {
  const read = async (id: number) => (await alice.get(`/api/tasks/${id}`).expect(200)).body;

  it('종속을 연결하고 끊으며, 순환과 잘못된 대상을 거부한다', async () => {
    const [a, b, c] = [await newTask({ title: 'dep a' }), await newTask({ title: 'dep b' }), await newTask({ title: 'dep c' })];
    const wait = (from: number, on: number) => alice.post(`/api/tasks/${from}/dependencies`).send({ dependsOnId: on });
    await wait(a.id, b.id).expect(204);
    await wait(a.id, b.id).expect(204);
    await wait(b.id, c.id).expect(204);
    for (const [from, on] of [[a.id, a.id], [b.id, a.id], [c.id, a.id], [a.id, 99999]]) await wait(from, on).expect(400);
    expect(await read(a.id)).toMatchObject({ blocked: true, waitingOn: [{ id: b.id, title: 'dep b' }], blocking: [] });
    expect(await read(b.id)).toMatchObject({ waitingOn: [{ id: c.id }], blocking: [{ id: a.id }] });
    await alice.patch(`/api/tasks/${b.id}`).send({ statusId: status('완료') }).expect(200);
    expect((await read(a.id)).blocked).toBe(false);
    await alice.delete(`/api/tasks/${a.id}/dependencies/${b.id}`).expect(204);
    await alice.delete(`/api/tasks/${a.id}/dependencies/${b.id}`).expect(404);
    expect((await read(a.id)).waitingOn).toEqual([]);
    await alice.delete(`/api/tasks/${c.id}`).expect(204);
    expect((await read(b.id)).waitingOn).toEqual([]);
    expect((await alice.get('/api/tasks?q=DEP')).body.map((t: any) => t.title)).toEqual(['dep b', 'dep a']);
  });

  it('다른 Space의 리스트로 옮겨도 서브태스크, 상태, 태그, 담당자가 따라간다', async () => {
    const { body } = await alice.post('/api/spaces').send({ name: 'Target' }).expect(201);
    const find = async () => (await alice.get('/api/spaces')).body.find((s: any) => s.id === body.id);
    const target = await find();
    const custom = (await alice.post(`/api/spaces/${space.id}/statuses`).send({ name: '이곳만의 상태', color: '#123456', type: 'done' }).expect(201)).body;
    const tag = (await alice.post(`/api/spaces/${space.id}/tags`).send({ name: 'moving', color: '#ffeb08' }).expect(201)).body;
    const [me] = (await alice.get('/api/users')).body;
    const parent = await newTask({ title: 'move me', statusId: status('진행중'), tagIds: [tag.id], assigneeIds: [me.id] });
    const child = await newTask({ title: 'child', parentId: parent.id, statusId: custom.id, tagIds: [tag.id] });
    const to = target.lists[0].id;
    await alice.patch(`/api/tasks/${child.id}/list`).send({ listId: to }).expect(400);
    await alice.patch(`/api/tasks/${parent.id}/list`).send({ listId: 99999 }).expect(400);
    await alice.patch(`/api/tasks/${parent.id}/list`).send({ listId: to }).expect(204);
    const after = await find();
    expect(after.tags.map((t: any) => t.name)).toEqual(['moving']);
    const moved = (await alice.get(`/api/lists/${to}/tasks`)).body;
    const id = (name: string) => after.statuses.find((s: any) => s.name === name).id;
    expect(moved.find((t: any) => t.id === parent.id)).toMatchObject({ statusId: id('진행중'), tagIds: [after.tags[0].id], assigneeIds: [me.id] });
    expect(moved.find((t: any) => t.id === child.id)).toMatchObject({ statusId: id('완료'), tagIds: [after.tags[0].id], parentId: parent.id });
    expect((await alice.get(`/api/lists/${listId}/tasks`)).body.some((t: any) => [parent.id, child.id].includes(t.id))).toBe(false);
    expect((await read(parent.id)).activities.at(-1)).toMatchObject({ field: 'list', to: 'List' });
    await alice.delete(`/api/spaces/${body.id}`).expect(204);
  });

  it('보관하면 개수와 막힘에서 빠지고 복원된다', async () => {
    const count = async () => (await alice.get('/api/spaces')).body.find((s: any) => s.id === space.id).lists[0].taskCount;
    const [a, b] = [await newTask({ title: 'arch a' }), await newTask({ title: 'arch b' })];
    await alice.post(`/api/tasks/${a.id}/dependencies`).send({ dependsOnId: b.id }).expect(204);
    const before = await count();
    await alice.patch(`/api/tasks/${b.id}`).send({ archived: true }).expect(200);
    expect(await count()).toBe(before - 1);
    expect((await read(a.id)).blocked).toBe(false);
    expect((await alice.get('/api/tasks?q=arch b')).body).toEqual([]);
    await alice.patch(`/api/tasks/${b.id}`).send({ archived: false }).expect(200);
    expect(await count()).toBe(before);
    expect((await read(a.id)).blocked).toBe(true);
  });

  it('댓글은 쓴 사람만 고치고, 고친 표시를 남긴다', async () => {
    const task = await newTask({ title: 'c' });
    const comment = (await alice.post(`/api/tasks/${task.id}/comments`).send({ body: '처음' }).expect(201)).body;
    await bob.patch(`/api/comments/${comment.id}`).send({ body: 'x' }).expect(403);
    await alice.patch(`/api/comments/${comment.id}`).send({ body: ' ' }).expect(400);
    await alice.patch(`/api/comments/${comment.id}`).send({ body: '처음' }).expect(204);
    expect((await read(task.id)).comments[0].editedAt).toBeNull();
    await alice.patch(`/api/comments/${comment.id}`).send({ body: '수정' }).expect(204);
    const [saved] = (await read(task.id)).comments;
    expect(saved.body).toBe('수정');
    expect(Math.abs(Date.now() - Date.parse(saved.editedAt))).toBeLessThan(60_000);
  });
});

describe('사용자 필드', () => {
  const read = async (id: number) => (await alice.get(`/api/tasks/${id}`).expect(200)).body;
  const fieldsOf = async (spaceId: number) => (await alice.get('/api/spaces')).body.find((s: any) => s.id === spaceId).fields;
  const add = async (spaceId: number, body: object) => (await alice.post(`/api/spaces/${spaceId}/fields`).send(body).expect(201)).body;

  it('종류별로 값을 저장하고, 잘못된 값은 아무것도 바꾸지 않고 거부한다', async () => {
    const { body: sp } = await alice.post('/api/spaces').send({ name: 'Fields' }).expect(201);
    const list = (await alice.get('/api/spaces')).body.find((s: any) => s.id === sp.id).lists[0].id;
    const [note, cost, stage, done, due, link] = [
      await add(sp.id, { name: '메모', type: 'text' }), await add(sp.id, { name: '비용', type: 'number' }),
      await add(sp.id, { name: '단계', type: 'dropdown', options: [{ name: '설계', color: '#ff0000' }, { name: '개발', color: '#00ff00' }] }),
      await add(sp.id, { name: '검수', type: 'checkbox' }), await add(sp.id, { name: '마감', type: 'date' }), await add(sp.id, { name: '링크', type: 'url' }),
    ];
    expect((await fieldsOf(sp.id)).map((f: any) => f.name)).toEqual(['메모', '비용', '단계', '검수', '마감', '링크']);
    const [design, dev] = stage.options;
    expect(design.id).not.toBe(dev.id);
    const task = (await alice.post(`/api/lists/${list}/tasks`).send({ title: 't', fields: { [note.id]: '첫 메모', [cost.id]: 12.5 } }).expect(201)).body;
    expect(task.fields).toEqual({ [note.id]: '첫 메모', [cost.id]: 12.5 });
    const patch = (fields: object) => alice.patch(`/api/tasks/${task.id}`).send({ fields });
    await patch({ [stage.id]: dev.id, [done.id]: true, [due.id]: '2026-12-31', [link.id]: 'https://example.com/a' }).expect(200);
    await patch({ [cost.id]: null }).expect(200);
    await patch({ [note.id]: '' }).expect(200);
    const saved = await read(task.id);
    expect(saved.fields).toEqual({ [stage.id]: dev.id, [done.id]: true, [due.id]: '2026-12-31', [link.id]: 'https://example.com/a' });
    expect((await alice.get(`/api/lists/${list}/tasks`)).body[0].fields).toEqual(saved.fields);
    const log = saved.activities.map((x: any) => [x.field, x.from, x.to]);
    expect(log).toContainEqual(['custom:단계', null, '개발']);
    expect(log).toContainEqual(['custom:비용', '12.5', null]);
    expect(log).toContainEqual(['custom:검수', null, 'checked']);

    const bad = [
      { [cost.id]: '12' }, { [cost.id]: null, [done.id]: 'yes' }, { [stage.id]: 999 }, { [stage.id]: 'dev' }, { [due.id]: '2026-02-30' },
      { [link.id]: 'javascript:alert(1)' }, { [note.id]: 'x'.repeat(2001) }, { 999: 'x' }, { abc: 'x' }, { [done.id]: 1 },
    ];
    for (const fields of bad) await patch(fields).expect(400);
    expect(await read(task.id)).toMatchObject({ fields: saved.fields });
    await alice.patch(`/api/tasks/${task.id}`).send({ fields: 'x' }).expect(400);
    await alice.post(`/api/lists/${list}/tasks`).send({ title: 'bad', fields: { [cost.id]: 'x' } }).expect(400);
    expect((await alice.get(`/api/lists/${list}/tasks`)).body).toHaveLength(1);
    // 다른 Space의 필드는 쓸 수 없다.
    const other = await add(space.id, { name: '다른 곳', type: 'text' });
    await patch({ [other.id]: 'x' }).expect(400);
    await alice.delete(`/api/spaces/${sp.id}`).expect(204);
  });

  it('이름과 순서를 바꾸고, 선택지를 지우면 그 값도 지워지며, 필드를 지우면 값이 사라진다', async () => {
    const { body: own } = await alice.post('/api/spaces').send({ name: 'FieldEdit' }).expect(201);
    const ownList = (await alice.get('/api/spaces')).body.find((x: any) => x.id === own.id).lists[0].id;
    const newTask = async (body: object) => (await alice.post(`/api/lists/${ownList}/tasks`).send(body).expect(201)).body;
    const space = own;
    const f = await add(space.id, { name: '우선', type: 'dropdown', options: [{ name: 'A', color: '#111111' }, { name: 'B', color: '#222222' }] });
    const g = await add(space.id, { name: '비고', type: 'text' });
    await alice.post(`/api/spaces/${space.id}/fields`).send({ name: '우선', type: 'text' }).expect(400);
    await alice.post(`/api/spaces/${space.id}/fields`).send({ name: 'x', type: 'text', options: [{ name: 'a', color: '#111111' }] }).expect(400);
    await alice.post(`/api/spaces/${space.id}/fields`).send({ name: 'x', type: 'weird' }).expect(400);
    const [t1, t2] = [await newTask({ title: 'f1', fields: { [f.id]: f.options[0].id, [g.id]: 'keep' } }), await newTask({ title: 'f2', fields: { [f.id]: f.options[1].id } })];
    await alice.patch(`/api/fields/${f.id}`).send({ name: '우선순위', position: 0 }).expect(204);
    await alice.patch(`/api/fields/${g.id}`).send({ options: [] }).expect(400);
    await alice.patch(`/api/fields/${f.id}`).send({ name: '비고' }).expect(400);
    await alice.patch(`/api/fields/${f.id}`).send({ options: [{ id: 999, name: 'Z', color: '#111111' }] }).expect(400);
    expect((await fieldsOf(space.id)).map((x: any) => x.name).slice(0, 2)).toEqual(['우선순위', '비고']);
    // B만 남기고 이름을 바꾸고, 새 선택지를 더한다.
    await alice.patch(`/api/fields/${f.id}`).send({ options: [{ id: f.options[1].id, name: 'B2', color: '#222222' }, { name: 'C', color: '#333333' }] }).expect(204);
    const after = (await fieldsOf(space.id)).find((x: any) => x.id === f.id);
    expect(after.options.map((o: any) => o.name)).toEqual(['B2', 'C']);
    expect(after.options[1].id).toBeGreaterThan(f.options[1].id);
    expect((await read(t1.id)).fields).toEqual({ [g.id]: 'keep' });
    expect((await read(t2.id)).fields).toEqual({ [f.id]: f.options[1].id });
    await alice.delete(`/api/fields/${g.id}`).expect(204);
    await alice.delete(`/api/fields/${g.id}`).expect(404);
    expect((await read(t1.id)).fields).toEqual({});
    await alice.delete(`/api/fields/${f.id}`).expect(204);
    await alice.delete(`/api/spaces/${own.id}`).expect(204);
  });

  it('다른 Space로 옮기면 이름과 종류가 같은 필드로 값이 따라간다', async () => {
    const { body: to } = await alice.post('/api/spaces').send({ name: 'FieldTarget' }).expect(201);
    const target = (await alice.get('/api/spaces')).body.find((s: any) => s.id === to.id);
    const [memo, kind, lost] = [
      await add(space.id, { name: '이사 메모', type: 'text' }),
      await add(space.id, { name: '이사 종류', type: 'dropdown', options: [{ name: '가', color: '#111111' }, { name: '나', color: '#222222' }] }),
      await add(space.id, { name: '이사 비용', type: 'number' }),
    ];
    const newMemo = await add(to.id, { name: '이사 메모', type: 'text' });
    const newKind = await add(to.id, { name: '이사 종류', type: 'dropdown', options: [{ name: '나', color: '#999999' }] });
    await add(to.id, { name: '이사 비용', type: 'text' }); // 이름은 같지만 종류가 달라 잇지 않는다.
    const parent = await newTask({ title: 'mover', fields: { [memo.id]: '따라와', [kind.id]: kind.options[1].id, [lost.id]: 5 } });
    const child = await newTask({ title: 'mover child', parentId: parent.id, fields: { [kind.id]: kind.options[0].id, [memo.id]: '하위' } });
    await alice.patch(`/api/tasks/${parent.id}/list`).send({ listId: target.lists[0].id }).expect(204);
    expect((await read(parent.id)).fields).toEqual({ [newMemo.id]: '따라와', [newKind.id]: newKind.options[0].id });
    expect((await read(child.id)).fields).toEqual({ [newMemo.id]: '하위' }); // '가'는 대상에 없는 선택지
    await alice.delete(`/api/spaces/${to.id}`).expect(204);
  });
});

describe('첨부', () => {
  it('한글 이름을 보존하고, 위험한 형식은 내려받게 하며, 삭제 시 파일도 지운다', async () => {
    const task = await newTask({ title: 'files' });
    const sub = await newTask({ title: 'sub', parentId: task.id });
    const png = (await alice.post(`/api/tasks/${task.id}/attachments`)
      .attach('file', Buffer.from('png'), { filename: '도면.png', contentType: 'image/png' }).expect(201)).body;
    const html = (await alice.post(`/api/tasks/${sub.id}/attachments`)
      .attach('file', Buffer.from('<script>1</script>'), { filename: 'a.html', contentType: 'text/html' }).expect(201)).body;
    expect(png).toMatchObject({ name: '도면.png', mime: 'image/png', size: 3 });
    expect(png.file).toBeUndefined();
    const listed = (await alice.get(`/api/lists/${listId}/tasks`)).body.find((t: any) => t.id === task.id);
    expect(listed).toMatchObject({ attachmentCount: 1, coverId: png.id });
    const shown = await alice.get(`/api/attachments/${png.id}`).expect(200);
    expect(shown.headers['content-type']).toBe('image/png');
    const risky = await alice.get(`/api/attachments/${html.id}`).expect(200);
    expect(risky.headers['content-type']).toBe('application/octet-stream');
    expect(risky.headers['content-disposition']).toContain('attachment');
    expect(uploads()).toBe(2);
    await alice.delete(`/api/tasks/${task.id}`).expect(204);
    expect(uploads()).toBe(0);
    await alice.post('/api/tasks/99999/attachments').attach('file', Buffer.from('x'), 'x.txt').expect(404);
    expect(uploads()).toBe(0);
  });

  it('영상은 본문에 바로 재생되게 내려 주고(구간 요청 포함), 표지로 쓰지 않는다', async () => {
    const task = await newTask({ title: 'video' });
    const video = (await alice.post(`/api/tasks/${task.id}/attachments`)
      .attach('file', Buffer.from('0123456789'), { filename: '시연.mp4', contentType: 'video/mp4' }).expect(201)).body;
    const shown = await alice.get(`/api/attachments/${video.id}`).expect(200);
    expect(shown.headers['content-type']).toBe('video/mp4');
    expect(shown.headers['content-disposition']).toContain('inline');
    const part = await alice.get(`/api/attachments/${video.id}`).set('Range', 'bytes=2-5').expect(206);
    expect(part.headers['content-range']).toBe('bytes 2-5/10');
    const listed = (await alice.get(`/api/lists/${listId}/tasks`)).body.find((t: any) => t.id === task.id);
    expect(listed).toMatchObject({ attachmentCount: 1, coverId: null });
    await alice.delete(`/api/tasks/${task.id}`).expect(204);
  });
});

describe('주소용 코드', () => {
  it('예전에 만든 5자리 코드로도 태스크가 열린다', async () => {
    const { DataSource } = await import('typeorm');
    const task = await newTask({ title: 'legacy-code' });
    await app.get(DataSource).query('UPDATE task SET code = ? WHERE id = ?', ['ab1cd', task.id]);
    expect((await alice.get('/api/tasks/ab1cd').expect(200)).body.id).toBe(task.id);
    await alice.get('/api/tasks/ab1cdx').expect(404);
  });

  it('리스트와 태스크는 6자리 영문자·숫자 코드를 갖고, 코드로도 태스크를 연다', async () => {
    const task = await newTask({ title: 'coded' });
    const sub = await newTask({ title: 'coded-sub', parentId: task.id });
    expect(task.code).toMatch(/^(?=.*[a-z])[a-z0-9]{6}$/);
    expect(sub.code).toMatch(/^(?=.*[a-z])[a-z0-9]{6}$/);
    expect(sub.code).not.toBe(task.code);
    const spaces = (await alice.get('/api/spaces').expect(200)).body;
    const list = spaces.flatMap((s: any) => s.lists).find((l: any) => l.id === listId);
    expect(list.code).toMatch(/^(?=.*[a-z])[a-z0-9]{6}$/);
    const byCode = (await alice.get(`/api/tasks/${task.code}`).expect(200)).body;
    expect(byCode).toMatchObject({ id: task.id, code: task.code, title: 'coded' });
    expect((await alice.get(`/api/tasks/${task.id}`).expect(200)).body.code).toBe(task.code);
    await alice.get('/api/tasks/zzzzz').expect(404);
    await alice.get('/api/tasks/abc').expect(404);
    const listed = (await alice.get(`/api/lists/${listId}/tasks`)).body.find((t: any) => t.id === task.id);
    expect(listed.code).toBe(task.code);
    await alice.delete(`/api/tasks/${task.id}`).expect(204);
  });
});

describe('코드 이전', () => {
  it('코드가 없던 기존 리스트와 태스크에 시작할 때 코드를 채운다', async () => {
    const { DataSource } = await import('typeorm');
    const { CodeBackfill } = await import('../src/app.js');
    const task = await newTask({ title: 'legacy' });
    const db = app.get(DataSource);
    await db.query('UPDATE task SET code = NULL');
    await db.query('UPDATE task_list SET code = NULL');
    await app.get(CodeBackfill).onApplicationBootstrap();
    const nulls = await db.query('SELECT (SELECT COUNT(*) FROM task WHERE code IS NULL) AS t, (SELECT COUNT(*) FROM task_list WHERE code IS NULL) AS l');
    expect(nulls[0]).toEqual({ t: 0, l: 0 });
    const filled = (await alice.get(`/api/tasks/${task.id}`).expect(200)).body;
    expect(filled.code).toMatch(/^(?=.*[a-z])[a-z0-9]{6}$/);
    const codes = await db.query('SELECT code FROM task UNION ALL SELECT code FROM task_list');
    expect(new Set(codes.map((c: any) => c.code)).size).toBe(codes.length);
  });
});

describe('가입 승인과 관리', () => {
  const guest = () => request.agent(app.getHttpServer());
  const signup = (email: string) => guest().post('/api/auth/register').send({ email, password: 'password1', name: email.split('@')[0] });

  it('첫 가입자는 관리자이고 이후 가입자는 승인 전까지 로그인하지 못한다', async () => {
    expect((await alice.get('/api/auth/me')).body).toMatchObject({ role: 'admin', status: 'active' });
    expect((await bob.get('/api/auth/me')).body).toMatchObject({ role: 'member', status: 'active' });
    const res = await signup('wait@test.dev').expect(201);
    expect(res.body).toEqual({ pending: true });
    expect(res.headers['set-cookie']).toBeUndefined();
    const login = await guest().post('/api/auth/login').send({ email: 'wait@test.dev', password: 'password1' }).expect(403);
    expect(login.body.message).toMatch(/approval/);
    await guest().post('/api/auth/login').send({ email: 'wait@test.dev', password: 'wrong-pass' }).expect(401);
    expect((await alice.get('/api/users')).body.map((u: any) => u.email)).not.toContain('wait@test.dev');
  });

  it('관리자가 가입을 닫으면 사용자가 있을 때 가입을 막는다', async () => {
    await bob.patch('/api/settings').send({ allowSignup: false }).expect(403); // 관리자만 바꾼다
    await alice.patch('/api/settings').send({ allowSignup: false }).expect(200);
    expect((await alice.get('/api/settings')).body).toMatchObject({ allowSignup: false });
    try {
      const res = await signup('closed@test.dev').expect(403);
      expect(res.body.message).toMatch(/closed/);
      await signup('alice@test.dev').expect(403); // 이미 있는 이메일인지도 알려 주지 않는다
      expect((await alice.get('/api/admin/users')).body.map((u: any) => u.email)).not.toContain('closed@test.dev');
      await guest().post('/api/auth/login').send({ email: 'bob@test.dev', password: 'password1' }).expect(200); // 로그인은 그대로
    } finally {
      await alice.patch('/api/settings').send({ allowSignup: true }).expect(200);
    }
    await signup('closed@test.dev').expect(201); // 다시 열면 가입된다
    const row = (await alice.get('/api/admin/users')).body.find((u: any) => u.email === 'closed@test.dev');
    await alice.delete(`/api/admin/users/${row.id}`).expect(204);
  });

  it('관리자만 승인하고 승인 뒤에는 로그인할 수 있다', async () => {
    const list = (await alice.get('/api/admin/users').expect(200)).body;
    const wait = list.find((u: any) => u.email === 'wait@test.dev');
    expect(wait.status).toBe('pending');
    expect(Object.keys(wait)).not.toContain('passwordHash');
    await bob.get('/api/admin/users').expect(403);
    await bob.post(`/api/admin/users/${wait.id}/approve`).expect(403);
    await alice.post(`/api/admin/users/${wait.id}/approve`).expect(204);
    await alice.post(`/api/admin/users/${wait.id}/approve`).expect(400);
    await guest().post('/api/auth/login').send({ email: 'wait@test.dev', password: 'password1' }).expect(200);
    expect((await alice.get('/api/users')).body.map((u: any) => u.email)).toContain('wait@test.dev');
  });

  it('거절은 대기 중인 신청만 지운다', async () => {
    await signup('nope@test.dev').expect(201);
    const list = (await alice.get('/api/admin/users')).body;
    const nope = list.find((u: any) => u.email === 'nope@test.dev');
    await bob.delete(`/api/admin/users/${nope.id}`).expect(403);
    await alice.delete(`/api/admin/users/${nope.id}`).expect(204);
    expect((await alice.get('/api/admin/users')).body.map((u: any) => u.email)).not.toContain('nope@test.dev');
    await alice.delete(`/api/admin/users/${list.find((u: any) => u.email === 'bob@test.dev').id}`).expect(400);
  });

  it('비활성화된 사용자만 소프트 삭제: 목록·로그인에서 빠진다', async () => {
    const erin = guest();
    await signup('erin@test.dev').expect(201);
    const find = async (email: string) => (await alice.get('/api/admin/users')).body.find((u: any) => u.email === email);
    const id = (await find('erin@test.dev')).id;
    await alice.post(`/api/admin/users/${id}/approve`).expect(204);
    await alice.delete(`/api/admin/users/${id}/account`).expect(400); // 활성 사용자는 삭제 불가
    await alice.patch(`/api/admin/users/${id}`).send({ status: 'disabled' }).expect(204);
    await erin.delete(`/api/admin/users/${id}/account`).expect(401);
    await alice.delete(`/api/admin/users/${id}/account`).expect(204);
    expect(await find('erin@test.dev')).toBeUndefined();
    expect((await alice.get('/api/users')).body.map((u: any) => u.email)).not.toContain('erin@test.dev');
    await guest().post('/api/auth/login').send({ email: 'erin@test.dev', password: 'password1' }).expect(401);
  });

  it('역할 변경, 비활성화(세션 종료), 다시 활성화, 자기 자신 보호', async () => {
    const carol = guest();
    await signup('carol@test.dev').expect(201);
    const find = async (email: string) => (await alice.get('/api/admin/users')).body.find((u: any) => u.email === email);
    const id = (await find('carol@test.dev')).id;
    await alice.patch(`/api/admin/users/${id}`).send({ status: 'disabled' }).expect(400); // 승인 전
    await alice.post(`/api/admin/users/${id}/approve`).expect(204);
    await carol.post('/api/auth/login').send({ email: 'carol@test.dev', password: 'password1' }).expect(200);
    await carol.get('/api/spaces').expect(200);

    await alice.patch(`/api/admin/users/${id}`).send({ role: 'admin' }).expect(204);
    await carol.get('/api/admin/users').expect(200);
    await alice.patch(`/api/admin/users/${id}`).send({ role: 'member' }).expect(204);
    await carol.get('/api/admin/users').expect(403);

    await alice.patch(`/api/admin/users/${id}`).send({ status: 'disabled' }).expect(204);
    await carol.get('/api/spaces').expect(401);
    const blocked = await guest().post('/api/auth/login').send({ email: 'carol@test.dev', password: 'password1' }).expect(403);
    expect(blocked.body.message).toMatch(/disabled/);
    expect((await alice.get('/api/users')).body.find((u: any) => u.email === 'carol@test.dev').status).toBe('disabled');
    await alice.patch(`/api/admin/users/${id}`).send({ status: 'active' }).expect(204);
    await guest().post('/api/auth/login').send({ email: 'carol@test.dev', password: 'password1' }).expect(200);

    const me = (await alice.get('/api/auth/me')).body.id;
    await alice.patch(`/api/admin/users/${me}`).send({ role: 'member' }).expect(400);
    await alice.patch(`/api/admin/users/${id}`).send({ role: 'owner' }).expect(400);
  });

  it('설정: 누구나 읽고 관리자만 바꾸며, 승인을 끄면 바로 가입된다', async () => {
    expect((await bob.get('/api/settings').expect(200)).body).toEqual({ name: 'Task Up', requireApproval: true, allowSignup: true });
    await bob.patch('/api/settings').send({ name: 'Hacked' }).expect(403);
    await alice.patch('/api/settings').send({ name: '' }).expect(400);
    expect((await alice.patch('/api/settings').send({ name: 'Acme', requireApproval: false }).expect(200)).body).toEqual({ name: 'Acme', requireApproval: false, allowSignup: true });
    const open = await signup('open@test.dev').expect(201);
    expect(open.body.status).toBe('active');
    expect(open.headers['set-cookie']).toBeDefined();
    await alice.patch('/api/settings').send({ name: 'Task Up', requireApproval: true }).expect(200);
  });

  it('프로필과 비밀번호를 바꾸면 다른 세션은 끊긴다', async () => {
    await signup('dave@test.dev').expect(201);
    const id = (await alice.get('/api/admin/users')).body.find((u: any) => u.email === 'dave@test.dev').id;
    await alice.post(`/api/admin/users/${id}/approve`).expect(204);
    const a = guest();
    const b = guest();
    for (const g of [a, b]) await g.post('/api/auth/login').send({ email: 'dave@test.dev', password: 'password1' }).expect(200);
    expect((await a.patch('/api/auth/me').send({ name: 'David', color: '#e5484d' }).expect(200)).body).toMatchObject({ name: 'David', color: '#e5484d' });
    await a.patch('/api/auth/me').send({ color: 'red' }).expect(400);
    await a.post('/api/auth/password').send({ current: 'nope-nope', next: 'password2' }).expect(400);
    await a.post('/api/auth/password').send({ current: 'password1', next: 'password2' }).expect(204);
    await a.get('/api/auth/me').expect(200);
    await b.get('/api/auth/me').expect(401);
    await guest().post('/api/auth/login').send({ email: 'dave@test.dev', password: 'password1' }).expect(401);
    await guest().post('/api/auth/login').send({ email: 'dave@test.dev', password: 'password2' }).expect(200);
  });

  it('태그 이름 변경과 삭제', async () => {
    const sp = (await alice.post('/api/spaces').send({ name: 'Tags' }).expect(201)).body;
    const t1 = (await alice.post(`/api/spaces/${sp.id}/tags`).send({ name: 'a', color: '#e5484d' }).expect(201)).body;
    const t2 = (await alice.post(`/api/spaces/${sp.id}/tags`).send({ name: 'b', color: '#3e63dd' }).expect(201)).body;
    await alice.patch(`/api/tags/${t1.id}`).send({ name: 'b' }).expect(400);
    await alice.patch(`/api/tags/${t1.id}`).send({ name: 'alpha', color: '#40b8a0' }).expect(204);
    await alice.patch('/api/tags/999999').send({ name: 'x' }).expect(404);
    const read = async () => (await alice.get('/api/spaces')).body.find((s: any) => s.id === sp.id).tags;
    expect(await read()).toMatchObject([{ name: 'alpha', color: '#40b8a0' }, { name: 'b' }]);
    await alice.delete(`/api/tags/${t2.id}`).expect(204);
    await alice.delete(`/api/tags/${t2.id}`).expect(404);
    expect((await read()).map((t: any) => t.name)).toEqual(['alpha']);
  });
});

describe('Space별 접근 권한', () => {
  const guest = () => request.agent(app.getHttpServer());
  const spacesOf = async (who: ReturnType<typeof request.agent>) => (await who.get('/api/spaces').expect(200)).body;
  let carol: ReturnType<typeof request.agent>;
  let carolId: number;
  let bobId: number;
  let mine: any;

  it('만든 사람이 그 Space의 관리자가 되고, 워크스페이스 관리자는 모든 Space의 관리자다', async () => {
    bobId = (await bob.get('/api/auth/me')).body.id;
    mine = (await bob.post('/api/spaces').send({ name: 'Bob Space' }).expect(201)).body;
    const seen = (await spacesOf(bob)).find((s: any) => s.id === mine.id);
    expect(seen).toMatchObject({ myRole: 'admin', members: [{ userId: bobId, role: 'admin' }] });
    expect((await spacesOf(alice)).find((s: any) => s.id === mine.id)).toMatchObject({ myRole: 'admin' });
    // bob은 alice의 기본 Space에서는 편집자다.
    expect((await spacesOf(bob)).find((s: any) => s.id === space.id)).toMatchObject({ myRole: 'editor' });
  });

  it('멤버가 아니면 Space와 그 안의 태스크가 보이지 않는다(존재 여부도 알리지 않는다)', async () => {
    carol = guest();
    await carol.post('/api/auth/register').send({ email: 'dora@test.dev', password: 'password1', name: 'Dora' }).expect(201);
    carolId = (await alice.get('/api/admin/users')).body.find((u: any) => u.email === 'dora@test.dev').id;
    await alice.post(`/api/admin/users/${carolId}/approve`).expect(204);
    await carol.post('/api/auth/login').send({ email: 'dora@test.dev', password: 'password1' }).expect(200);
    const list = mine.lists?.[0] ?? (await spacesOf(bob)).find((s: any) => s.id === mine.id).lists[0];
    const task = (await bob.post(`/api/lists/${list.id}/tasks`).send({ title: '비밀 작업' }).expect(201)).body;
    expect(await spacesOf(carol)).toEqual([]);
    await carol.get(`/api/lists/${list.id}/tasks`).expect(404);
    await carol.get(`/api/spaces/${mine.id}/tasks`).expect(404);
    await carol.get(`/api/tasks/${task.id}`).expect(404);
    await carol.get(`/api/tasks/${task.code}`).expect(404);
    expect((await carol.get('/api/tasks?q=비밀')).body).toEqual([]);
    expect((await bob.get('/api/tasks?q=비밀')).body.map((t: any) => t.title)).toEqual(['비밀 작업']);
    await carol.patch(`/api/tasks/${task.id}`).send({ title: 'x' }).expect(404);
  });

  it('보기 전용은 읽기만, 편집자는 태스크까지, 설정과 멤버는 관리자만 바꾼다', async () => {
    const full = (await spacesOf(bob)).find((s: any) => s.id === mine.id);
    const list = full.lists[0];
    const task = (await bob.get(`/api/lists/${list.id}/tasks`)).body[0];
    await bob.put(`/api/spaces/${mine.id}/members/${carolId}`).send({ role: 'viewer' }).expect(204);
    // 보기 전용
    expect((await carol.get(`/api/lists/${list.id}/tasks`).expect(200)).body).toHaveLength(1);
    await carol.get(`/api/tasks/${task.id}`).expect(200);
    await carol.post(`/api/lists/${list.id}/tasks`).send({ title: '못 만듦' }).expect(403);
    await carol.patch(`/api/tasks/${task.id}`).send({ title: '못 고침' }).expect(403);
    await carol.patch(`/api/tasks/${task.id}/move`).send({ statusId: full.statuses[1].id, afterId: null }).expect(403);
    await carol.post(`/api/tasks/${task.id}/comments`).send({ body: '못 씀' }).expect(403);
    await carol.post(`/api/tasks/${task.id}/checklist`).send({ title: '못 함' }).expect(403);
    await carol.delete(`/api/tasks/${task.id}`).expect(403);
    // 편집자
    await bob.put(`/api/spaces/${mine.id}/members/${carolId}`).send({ role: 'editor' }).expect(204);
    const made = (await carol.post(`/api/lists/${list.id}/tasks`).send({ title: '편집자가 만듦' }).expect(201)).body;
    await carol.patch(`/api/tasks/${made.id}`).send({ title: '편집자가 고침' }).expect(200);
    await carol.post(`/api/tasks/${made.id}/comments`).send({ body: '댓글' }).expect(201);
    await carol.delete(`/api/tasks/${made.id}`).expect(204);
    // 설정과 멤버는 관리자만
    await carol.post(`/api/spaces/${mine.id}/statuses`).send({ name: '검토', color: '#ff0000', type: 'active' }).expect(403);
    await carol.post(`/api/spaces/${mine.id}/lists`).send({ name: '새 리스트' }).expect(403);
    await carol.post(`/api/spaces/${mine.id}/tags`).send({ name: 'tag', color: '#ff0000' }).expect(403);
    await carol.patch(`/api/spaces/${mine.id}`).send({ name: '이름' }).expect(403);
    await carol.delete(`/api/spaces/${mine.id}`).expect(403);
    await carol.put(`/api/spaces/${mine.id}/members/${bobId}`).send({ role: 'viewer' }).expect(403);
    await bob.post(`/api/spaces/${mine.id}/statuses`).send({ name: '검토', color: '#ff0000', type: 'active' }).expect(201);
  });

  it('마지막 관리자는 내릴 수도 뺄 수도 없고, 멤버를 빼면 바로 접근이 끊긴다', async () => {
    await bob.put(`/api/spaces/${mine.id}/members/${bobId}`).send({ role: 'editor' }).expect(403);
    await bob.delete(`/api/spaces/${mine.id}/members/${bobId}`).expect(403);
    await bob.put(`/api/spaces/${mine.id}/members/${carolId}`).send({ role: 'admin' }).expect(204);
    await bob.put(`/api/spaces/${mine.id}/members/${bobId}`).send({ role: 'editor' }).expect(204);
    await alice.put(`/api/spaces/${mine.id}/members/${bobId}`).send({ role: 'admin' }).expect(204); // 워크스페이스 관리자는 관리할 수 있다
    await bob.put(`/api/spaces/${mine.id}/members/99999`).send({ role: 'editor' }).expect(404);
    await bob.put(`/api/spaces/${mine.id}/members/${carolId}`).send({ role: 'owner' }).expect(400);
    await bob.delete(`/api/spaces/${mine.id}/members/${carolId}`).expect(204);
    expect((await spacesOf(carol)).map((s: any) => s.id)).not.toContain(mine.id);
    await carol.get(`/api/spaces/${mine.id}/tasks`).expect(404);
    await alice.delete(`/api/spaces/${mine.id}`).expect(204);
  });
});

describe('Space 접두어와 태스크 ID', () => {
  const makeSpace = (body: object) => alice.post('/api/spaces').send(body);
  const listsOf = async (id: number) => (await alice.get('/api/spaces')).body.find((s: any) => s.id === id).lists;

  it('접두어는 대문자 2~6자만 되고, 다른 Space와 겹치면 안 된다', async () => {
    for (const prefix of ['p', 'po', 'POt', 'P', 'TOOLONGX', 'P1T', 'PO-T', '']) await makeSpace({ name: 'x', prefix }).expect(400);
    const ok = (await makeSpace({ name: 'Pot', prefix: 'POT' }).expect(201)).body;
    expect(ok.prefix).toBe('POT');
    await makeSpace({ name: 'Dup', prefix: 'POT' }).expect(409);
    await alice.delete(`/api/spaces/${ok.id}`).expect(204);
  });

  it('태스크는 접두어-번호(POT-1, POT-2…)로 만들어지고, 리스트·하위 태스크와 상관없이 번호가 이어진다', async () => {
    const sp = (await makeSpace({ name: 'Serial', prefix: 'SER' }).expect(201)).body;
    const [first] = await listsOf(sp.id);
    const second = (await alice.post(`/api/spaces/${sp.id}/lists`).send({ name: 'Two' }).expect(201)).body;
    const add = async (listId: number, body: object) => (await alice.post(`/api/lists/${listId}/tasks`).send(body).expect(201)).body;
    const a = await add(first.id, { title: 'a' });
    const b = await add(second.id, { title: 'b' });
    const sub = await add(first.id, { title: 'sub', parentId: a.id });
    expect([a.key, b.key, sub.key]).toEqual(['SER-1', 'SER-2', 'SER-3']);
    // 지워도 번호는 다시 쓰지 않는다.
    await alice.delete(`/api/tasks/${sub.id}`).expect(204);
    expect((await add(first.id, { title: 'c' })).key).toBe('SER-4');
    // ID로 열린다(소문자도 된다). 목록에도 key가 들어 있다.
    expect((await alice.get('/api/tasks/SER-2').expect(200)).body.id).toBe(b.id);
    expect((await alice.get('/api/tasks/ser-2').expect(200)).body.id).toBe(b.id);
    await alice.get('/api/tasks/SER-99').expect(404);
    expect((await alice.get(`/api/lists/${first.id}/tasks`)).body.map((t: any) => t.key)).toEqual(['SER-1', 'SER-4']);
    // 검색은 ID로도 찾는다.
    expect((await alice.get('/api/tasks?q=ser-2')).body.map((t: any) => t.title)).toEqual(['b']);
    await alice.delete(`/api/spaces/${sp.id}`).expect(204);
  });

  it('접두어는 만든 뒤 바꿀 수 없다', async () => {
    const sp = (await makeSpace({ name: 'Fixed', prefix: 'FIX' }).expect(201)).body;
    await alice.patch(`/api/spaces/${sp.id}`).send({ prefix: 'NEW' }).expect(400);
    await alice.patch(`/api/spaces/${sp.id}`).send({ name: 'Renamed' }).expect(204);
    await alice.post(`/api/spaces/${sp.id}/prefix`).send({ prefix: 'NEW' }).expect(409);
    expect((await spacesBody(sp.id)).prefix).toBe('FIX');
    await alice.delete(`/api/spaces/${sp.id}`).expect(204);
  });

  const spacesBody = async (id: number) => (await alice.get('/api/spaces')).body.find((s: any) => s.id === id);

  it('접두어가 없던 Space는 한 번 정할 수 있고, 있던 태스크는 만든 순서대로 번호를 받는다', async () => {
    const sp = (await makeSpace({ name: 'Legacy' }).expect(201)).body;
    const [list] = await listsOf(sp.id);
    const t1 = (await alice.post(`/api/lists/${list.id}/tasks`).send({ title: 'old 1' }).expect(201)).body;
    const t2 = (await alice.post(`/api/lists/${list.id}/tasks`).send({ title: 'old 2' }).expect(201)).body;
    expect([t1.key, t2.key]).toEqual([null, null]);
    await bob.post(`/api/spaces/${sp.id}/prefix`).send({ prefix: 'OLD' }).expect(404); // 멤버가 아니면 보이지도 않는다
    await alice.post(`/api/spaces/${sp.id}/prefix`).send({ prefix: 'old' }).expect(400);
    await alice.post(`/api/spaces/${sp.id}/prefix`).send({ prefix: 'OLD' }).expect(204);
    expect((await alice.get(`/api/tasks/${t1.id}`)).body.key).toBe('OLD-1');
    expect((await alice.get(`/api/tasks/${t2.id}`)).body.key).toBe('OLD-2');
    const t3 = (await alice.post(`/api/lists/${list.id}/tasks`).send({ title: 'new' }).expect(201)).body;
    expect(t3.key).toBe('OLD-3');
    await alice.post(`/api/spaces/${sp.id}/prefix`).send({ prefix: 'ANY' }).expect(409);
    await alice.delete(`/api/spaces/${sp.id}`).expect(204);
  });

  it('다른 Space로 옮기면 그 Space의 새 ID를 받고, 예전 ID로도 계속 열린다', async () => {
    const [from, to] = [(await makeSpace({ name: 'From', prefix: 'FRM' }).expect(201)).body, (await makeSpace({ name: 'To', prefix: 'TOO' }).expect(201)).body];
    const [fromList] = await listsOf(from.id);
    const [toList] = await listsOf(to.id);
    const moved = (await alice.post(`/api/lists/${fromList.id}/tasks`).send({ title: 'mover' }).expect(201)).body;
    expect(moved.key).toBe('FRM-1');
    await alice.patch(`/api/tasks/${moved.id}/list`).send({ listId: toList.id }).expect(204);
    expect((await alice.get(`/api/tasks/${moved.id}`)).body.key).toBe('TOO-1');
    expect((await alice.get('/api/tasks/FRM-1').expect(200)).body.id).toBe(moved.id); // 예전 ID
    expect((await alice.get('/api/tasks/TOO-1').expect(200)).body.id).toBe(moved.id);
    // 같은 Space 안에서 옮기면 ID는 그대로다.
    const other = (await alice.post(`/api/spaces/${to.id}/lists`).send({ name: 'Other' }).expect(201)).body;
    await alice.patch(`/api/tasks/${moved.id}/list`).send({ listId: other.id }).expect(204);
    expect((await alice.get(`/api/tasks/${moved.id}`)).body.key).toBe('TOO-1');
    for (const id of [from.id, to.id]) await alice.delete(`/api/spaces/${id}`).expect(204);
  });
});

describe('Space 접두어 중복', () => {
  it('같은 접두어로 동시에 만들어도 하나만 만들어지고 나머지는 409다(500이 아니다)', async () => {
    const results = await Promise.all(Array.from({ length: 4 }, (_, i) => alice.post('/api/spaces').send({ name: `Race ${i}`, prefix: 'RCE' })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    const made = (await alice.get('/api/spaces')).body.filter((s: any) => s.prefix === 'RCE');
    expect(made).toHaveLength(1);
    // 접두어를 나중에 정하는 쪽도 같은 규칙이다.
    const late = (await alice.post('/api/spaces').send({ name: 'Late' }).expect(201)).body;
    await alice.post(`/api/spaces/${late.id}/prefix`).send({ prefix: 'RCE' }).expect(409);
    await alice.delete(`/api/spaces/${late.id}`).expect(204);
    await alice.delete(`/api/spaces/${made[0].id}`).expect(204);
    // 지우면 그 접두어를 다시 쓸 수 있다.
    const again = (await alice.post('/api/spaces').send({ name: 'Again', prefix: 'RCE' }).expect(201)).body;
    await alice.delete(`/api/spaces/${again.id}`).expect(204);
  });
});

describe('최근 상태 변경 표시', () => {
  it('24시간 안에 바뀐 마지막 상태만 목록에 담는다', async () => {
    const { DataSource } = await import('typeorm');
    const db = app.get(DataSource);
    const task = await newTask({ title: '최근 상태', statusId: status('할일') });
    const read = async (path: string) => (await alice.get(`/api/${path}/tasks`).expect(200)).body.find((t: any) => t.id === task.id).statusChange;
    expect(await read(`lists/${listId}`)).toBeNull();
    await alice.patch(`/api/tasks/${task.id}`).send({ title: '제목만 바꿈' }).expect(200);
    expect(await read(`lists/${listId}`)).toBeNull();
    await alice.patch(`/api/tasks/${task.id}`).send({ statusId: status('진행중') }).expect(200);
    await alice.patch(`/api/tasks/${task.id}`).send({ statusId: status('할일') }).expect(200);
    for (const path of [`lists/${listId}`, `spaces/${space.id}`]) expect(await read(path)).toMatchObject({ from: '진행중', to: '할일' });
    const age = (hours: number) => db.query(`UPDATE activity SET createdAt = datetime('now', '-${hours} hours') WHERE taskId = ${task.id}`);
    await age(23);
    expect(await read(`lists/${listId}`)).toMatchObject({ to: '할일' });
    await age(25);
    expect(await read(`lists/${listId}`)).toBeNull();
  });
});

describe('이모지 반응', () => {
  it('설명과 댓글에 따로 달고 떼며, 같은 이모지는 한 사람이 한 번만 단다', async () => {
    const task = await newTask({ title: '반응' });
    const { body: comment } = await alice.post(`/api/tasks/${task.id}/comments`).send({ body: '댓글' }).expect(201);
    const [onTask, onComment] = [`/api/tasks/${task.id}/reactions`, `/api/comments/${comment.id}/reactions`];
    const read = async () => (await alice.get(`/api/tasks/${task.id}`).expect(200)).body.reactions.map((r: any) => [r.commentId, r.userId, r.emoji]);
    const [aliceId, bobId] = [(await alice.get('/api/auth/me')).body.id, (await bob.get('/api/auth/me')).body.id];

    await Promise.all([1, 2, 3].map(() => alice.put(onTask).send({ emoji: '👍', on: true }).expect(204)));
    await Promise.all([1, 2].map(() => bob.put(onComment).send({ emoji: '👍', on: true }).expect(204)));
    await alice.put(onComment).send({ emoji: '🇰🇷', on: true }).expect(204);
    expect(await read()).toEqual([[null, aliceId, '👍'], [comment.id, bobId, '👍'], [comment.id, aliceId, '🇰🇷']]);

    // 남의 반응은 떼어지지 않고, 설명과 댓글의 같은 이모지는 서로 다르다.
    await alice.put(onComment).send({ emoji: '👍', on: false }).expect(204);
    await alice.put(onTask).send({ emoji: '👍', on: false }).expect(204);
    expect(await read()).toEqual([[comment.id, bobId, '👍'], [comment.id, aliceId, '🇰🇷']]);

    for (const emoji of ['', 'a', '1', '👍👍', '👍 좋아요']) await alice.put(onTask).send({ emoji, on: true }).expect(400);
    await alice.delete(`/api/comments/${comment.id}`).expect(204);
    expect(await read()).toEqual([]);
    await alice.put(onComment).send({ emoji: '👍', on: true }).expect(404);
  });

  it('보기 전용 멤버는 반응을 달 수 없다', async () => {
    const task = await newTask({ title: '보기 전용' });
    const bobId = (await bob.get('/api/auth/me')).body.id;
    await alice.put(`/api/spaces/${space.id}/members/${bobId}`).send({ role: 'viewer' }).expect(204);
    await bob.put(`/api/tasks/${task.id}/reactions`).send({ emoji: '👍', on: true }).expect(403);
    await alice.put(`/api/spaces/${space.id}/members/${bobId}`).send({ role: 'editor' }).expect(204);
  });
});
