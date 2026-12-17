import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'task-up-docs-'));
process.env.DATA_DIR = dir;

let app: INestApplication;
let alice: ReturnType<typeof request.agent>;
let bob: ReturnType<typeof request.agent>;
const doc = (text: string) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const create = async (body: object = {}) => (await alice.post('/api/docs/pages').send(body).expect(201)).body;
const tree = async () => (await alice.get('/api/docs/pages').expect(200)).body as { id: number; parentId: number | null; title: string }[];

beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  app = await createApp();
  await app.init();
  alice = request.agent(app.getHttpServer());
  bob = request.agent(app.getHttpServer());
  await alice.post('/api/auth/register').send({ email: 'alice@test.dev', password: 'password1', name: 'Alice' }).expect(201);
  await bob.post('/api/auth/register').send({ email: 'bob@test.dev', password: 'password1', name: 'Bob' }).expect(201);
  const pending = (await alice.get('/api/admin/users')).body.find((u: any) => u.email === 'bob@test.dev');
  await alice.post(`/api/admin/users/${pending.id}/approve`).expect(204);
  await bob.post('/api/auth/login').send({ email: 'bob@test.dev', password: 'password1' }).expect(200);
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true });
});

describe('Docs 페이지', () => {
  it('로그인해야 쓸 수 있다', async () => {
    await request(app.getHttpServer()).get('/api/docs/pages').expect(401);
    await request(app.getHttpServer()).post('/api/docs/pages').send({}).expect(401);
  });

  it('만들고 트리로 읽고, 숫자 id와 5자리 코드로 연다', async () => {
    const parent = await create({ title: '부모', icon: '📘' });
    const child = await create({ title: '자식', parentId: parent.id });
    expect(parent.code).toMatch(/^(?=.*[a-z])[a-z0-9]{5}$/);
    expect((await alice.get(`/api/docs/pages/${parent.code}`).expect(200)).body.title).toBe('부모');
    expect((await alice.get(`/api/docs/pages/${child.id}`).expect(200)).body.parentId).toBe(parent.id);
    expect((await tree()).filter((p) => [parent.id, child.id].includes(p.id)).map((p) => p.title)).toEqual(['부모', '자식']);
    await alice.post('/api/docs/pages').send({ parentId: 99999 }).expect(404);
    await alice.get('/api/docs/pages/zzzzz').expect(404);
  });

  it('내용 저장은 버전 번호로 충돌을 알리고, 다른 사용자도 볼 수 있다', async () => {
    const page = await create({ title: '문서' });
    const saved = (await alice.patch(`/api/docs/pages/${page.id}`).send({ content: doc('안녕'), rev: page.rev }).expect(200)).body;
    expect(saved.rev).toBe(page.rev + 1);
    const stale = await bob.patch(`/api/docs/pages/${page.id}`).send({ content: doc('밥'), rev: page.rev }).expect(409);
    expect(stale.body.conflict.content).toBe(doc('안녕'));
    await bob.patch(`/api/docs/pages/${page.id}`).send({ content: doc('밥'), rev: saved.rev }).expect(200);
    expect((await alice.get(`/api/docs/pages/${page.id}`)).body.content).toBe(doc('밥'));
    await alice.patch(`/api/docs/pages/${page.id}`).send({ font: 'comic' }).expect(400);
    await alice.patch(`/api/docs/pages/${page.id}`).send({ title: '새 제목', icon: '🔥', cover: 'c:blue', font: 'serif', fullWidth: true }).expect(200);
    expect((await alice.get(`/api/docs/pages/${page.id}`)).body).toMatchObject({ title: '새 제목', icon: '🔥', cover: 'c:blue', font: 'serif', fullWidth: true });
  });

  it('순서를 옮기고, 자기 자손 아래로는 옮기지 못한다', async () => {
    const [a, b, c] = [await create({ title: 'A' }), await create({ title: 'B' }), await create({ title: 'C' })];
    const order = async () => (await tree()).filter((p) => [a.id, b.id, c.id].includes(p.id) && p.parentId === null).map((p) => p.title);
    await alice.patch(`/api/docs/pages/${c.id}/move`).send({ parentId: null, afterId: a.id }).expect(204);
    expect(await order()).toEqual(['A', 'C', 'B']);
    await alice.patch(`/api/docs/pages/${c.id}/move`).send({ parentId: null, afterId: null }).expect(204);
    expect((await order())[0]).toBe('C');
    await alice.patch(`/api/docs/pages/${b.id}/move`).send({ parentId: a.id }).expect(204);
    await alice.patch(`/api/docs/pages/${a.id}/move`).send({ parentId: b.id }).expect(400);
    await alice.patch(`/api/docs/pages/${a.id}/move`).send({ parentId: a.id }).expect(400);
  });

  it('복제는 하위 페이지까지 복사한다', async () => {
    const parent = await create({ title: '원본', content: doc('본문') });
    await create({ title: '하위', parentId: parent.id });
    const copy = (await alice.post(`/api/docs/pages/${parent.id}/duplicate`).expect(201)).body;
    expect(copy.title).toBe('원본 (copy)');
    expect(copy.code).not.toBe(parent.code);
    const all = await tree();
    expect(all.filter((p) => p.parentId === copy.id).map((p) => p.title)).toEqual(['하위']);
    const order = all.filter((p) => p.parentId === parent.parentId).map((p) => p.id);
    expect(order.indexOf(copy.id)).toBe(order.indexOf(parent.id) + 1);
  });

  it('휴지통: 하위 페이지와 함께 가고, 복원하고, 영구 삭제한다', async () => {
    const parent = await create({ title: '삭제할 부모' });
    const child = await create({ title: '삭제할 자식', parentId: parent.id });
    await alice.delete(`/api/docs/pages/${parent.id}`).expect(204);
    expect((await tree()).some((p) => [parent.id, child.id].includes(p.id))).toBe(false);
    await alice.get(`/api/docs/pages/${child.id}`).expect(404);
    const trash = (await alice.get('/api/docs/trash')).body;
    expect(trash.map((t: any) => t.id)).toContain(parent.id);
    expect(trash.map((t: any) => t.id)).not.toContain(child.id);
    await alice.post(`/api/docs/trash/${child.id}/restore`).expect(404); // 대표 페이지만 복원한다
    await alice.post(`/api/docs/trash/${parent.id}/restore`).expect(204);
    expect((await tree()).filter((p) => [parent.id, child.id].includes(p.id))).toHaveLength(2);
    await alice.delete(`/api/docs/pages/${parent.id}`).expect(204);
    await alice.delete(`/api/docs/trash/${parent.id}`).expect(204);
    expect((await alice.get('/api/docs/trash')).body.map((t: any) => t.id)).not.toContain(parent.id);
  });

  it('부모가 휴지통에 있으면 자식은 맨 위로 복원된다', async () => {
    const parent = await create({ title: 'P' });
    const child = await create({ title: 'C', parentId: parent.id });
    await alice.delete(`/api/docs/pages/${child.id}`).expect(204);
    await alice.delete(`/api/docs/pages/${parent.id}`).expect(204);
    await alice.post(`/api/docs/trash/${child.id}/restore`).expect(204);
    expect((await tree()).find((p) => p.id === child.id)!.parentId).toBeNull();
  });

  it('즐겨찾기는 사용자별이다', async () => {
    const page = await create({ title: '즐겨찾기' });
    await alice.put(`/api/docs/pages/${page.id}/favorite`).expect(204);
    expect((await alice.get('/api/docs/favorites')).body).toContain(page.id);
    expect((await bob.get('/api/docs/favorites')).body).not.toContain(page.id);
    await alice.delete(`/api/docs/pages/${page.id}/favorite`).expect(204);
    expect((await alice.get('/api/docs/favorites')).body).not.toContain(page.id);
  });

  it('검색은 제목, 본문, 자소 검색, 행 속성을 찾는다', async () => {
    await create({ title: '온라인 회의록', content: doc('주간 점검') });
    await create({ title: '메모', content: doc('프로젝트 일정 공유') });
    const find = async (q: string) => (await alice.get('/api/docs/search').query({ q })).body as { title: string; where: string }[];
    expect((await find('회의')).map((r) => r.title)).toContain('온라인 회의록');
    expect((await find('ㅇㄹㅇ')).map((r) => r.title)).toContain('온라인 회의록');
    const hit = (await find('일정 공유')).find((r) => r.title === '메모')!;
    expect(hit.where).toBe('text');
    expect(await find('   ')).toEqual([]);
  });

  it('댓글, 답글, 해결, 삭제 권한', async () => {
    const page = await create({ title: '댓글 문서' });
    const c = (await alice.post(`/api/docs/pages/${page.id}/comments`).send({ body: doc('첫') }).expect(201)).body;
    const r = (await bob.post(`/api/docs/pages/${page.id}/comments`).send({ body: doc('답'), parentId: c.id }).expect(201)).body;
    await bob.post(`/api/docs/pages/${page.id}/comments`).send({ body: doc('깊은 답'), parentId: r.id }).expect(400);
    await bob.patch(`/api/docs/comments/${c.id}`).send({ body: doc('남의 글') }).expect(400);
    await bob.patch(`/api/docs/comments/${c.id}`).send({ resolved: true }).expect(204);
    expect((await alice.get(`/api/docs/pages/${page.id}/comments`)).body.find((x: any) => x.id === c.id).resolved).toBe(true);
    await bob.delete(`/api/docs/comments/${c.id}`).expect(400);
    await alice.delete(`/api/docs/comments/${c.id}`).expect(204);
    expect((await alice.get(`/api/docs/pages/${page.id}/comments`)).body).toEqual([]); // 답글도 함께 지운다
  });

  it('버전 기록을 남기고 되돌린다', async () => {
    const page = await create({ title: '버전', content: doc('1판') });
    await alice.patch(`/api/docs/pages/${page.id}`).send({ content: doc('2판') }).expect(200); // 처음 고치기 전 상태가 남는다
    const versions = (await alice.get(`/api/docs/pages/${page.id}/versions`)).body;
    expect(versions).toHaveLength(1);
    expect((await alice.get(`/api/docs/pages/${page.id}/versions/${versions[0].id}`)).body.content).toBe(doc('1판'));
    await alice.post(`/api/docs/pages/${page.id}/versions`).expect(204); // 지금(2판) 저장
    await alice.post(`/api/docs/pages/${page.id}/versions/${versions[0].id}/restore`).expect(204);
    expect((await alice.get(`/api/docs/pages/${page.id}`)).body.content).toBe(doc('1판'));
    expect((await alice.get(`/api/docs/pages/${page.id}/versions`)).body.length).toBeGreaterThanOrEqual(2);
  });

  it('템플릿으로 저장하고 지운다', async () => {
    const page = await create({ title: '양식', icon: '📝', content: doc('양식 본문') });
    const t = (await alice.post('/api/docs/templates').send({ name: '내 양식', pageId: page.id }).expect(201)).body;
    expect((await bob.get('/api/docs/templates')).body.find((x: any) => x.id === t.id)).toMatchObject({ name: '내 양식', icon: '📝', content: doc('양식 본문') });
    await alice.delete(`/api/docs/templates/${t.id}`).expect(204);
    await alice.delete(`/api/docs/templates/${t.id}`).expect(404);
  });

  it('파일을 올리고 내려받는다', async () => {
    const page = await create({ title: '파일' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const up = (await alice.post(`/api/docs/pages/${page.id}/files`).attach('file', png, { filename: 'a.png', contentType: 'image/png' }).expect(201)).body;
    expect(up.url).toBe(`/api/docs/files/${up.id}`);
    const res = await bob.get(up.url).expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    const html = await alice.post(`/api/docs/pages/${page.id}/files`).attach('file', Buffer.from('<script>1</script>'), { filename: 'x.html', contentType: 'text/html' }).expect(201);
    const got = await alice.get(html.body.url).expect(200);
    expect(got.headers['content-disposition']).toMatch(/^attachment/);
    await request(app.getHttpServer()).get(up.url).expect(401);
  });
});

describe('Docs 데이터베이스', () => {
  it('기본 속성과 표 뷰로 만들어지고, 행은 그 안의 페이지다', async () => {
    const db = await create({ title: '할 일', kind: 'database' });
    expect(db.db.props.map((p: any) => p.type)).toEqual(['status', 'date']);
    expect(db.db.views).toHaveLength(1);
    const row = await create({ title: '행 1', parentId: db.id, props: { status: 's2' } });
    expect(row.inDb).toBe(true);
    expect((await tree()).some((p) => p.id === row.id)).toBe(false); // 트리에는 행이 나오지 않는다
    const rows = (await alice.get(`/api/docs/pages/${db.id}/rows`).expect(200)).body;
    expect(rows).toHaveLength(1);
    expect(rows[0].props).toEqual({ status: 's2' });
    await create({ kind: 'database', parentId: db.id }).catch(() => undefined);
    await alice.post('/api/docs/pages').send({ kind: 'database', parentId: db.id }).expect(400);
    await alice.patch(`/api/docs/pages/${row.id}/move`).send({ parentId: null }).expect(400);
  });

  it('속성 값은 합쳐 저장하고 null이면 지운다', async () => {
    const db = await create({ kind: 'database' });
    const row = await create({ parentId: db.id, props: { a: 1, b: 'x' } });
    await alice.patch(`/api/docs/pages/${row.id}`).send({ props: { a: null, c: true } }).expect(200);
    expect((await alice.get(`/api/docs/pages/${row.id}`)).body.props).toEqual({ b: 'x', c: true });
  });

  it('정의는 검증하고, 일반 페이지에는 쓸 수 없다', async () => {
    const db = await create({ kind: 'database' });
    const next = { props: [...db.db.props, { id: 'tags', name: 'Tags', type: 'multi_select', options: [{ id: 'o1', name: 'x', color: 'red' }] }], views: [...db.db.views, { id: 'v2', name: 'Board', type: 'board', groupBy: 'status' }] };
    await alice.patch(`/api/docs/pages/${db.id}`).send({ db: next }).expect(200);
    expect((await alice.get(`/api/docs/pages/${db.id}`)).body.db.views).toHaveLength(2);
    await alice.patch(`/api/docs/pages/${db.id}`).send({ db: { props: [{ id: 'x', name: 'x', type: 'nope' }], views: next.views } }).expect(400);
    await alice.patch(`/api/docs/pages/${db.id}`).send({ db: { props: next.props, views: [] } }).expect(400);
    await alice.patch(`/api/docs/pages/${db.id}`).send({ db: { props: [...next.props, { ...next.props[0] }], views: next.views } }).expect(400);
    const page = await create({ title: '일반' });
    await alice.patch(`/api/docs/pages/${page.id}`).send({ db: next }).expect(400);
  });

  it('행의 속성 값도 검색된다', async () => {
    const db = await create({ kind: 'database' });
    await create({ parentId: db.id, title: '', props: { memo: '독특한값문자열' } });
    const found = (await alice.get('/api/docs/search').query({ q: '독특한값' })).body;
    expect(found.some((r: any) => r.where === 'property')).toBe(true);
  });

  it('데이터베이스를 휴지통에 보내면 행도 함께 간다', async () => {
    const db = await create({ kind: 'database' });
    const row = await create({ parentId: db.id });
    await alice.delete(`/api/docs/pages/${db.id}`).expect(204);
    await alice.get(`/api/docs/pages/${row.id}`).expect(404);
    await alice.post(`/api/docs/trash/${db.id}/restore`).expect(204);
    expect((await alice.get(`/api/docs/pages/${db.id}/rows`)).body).toHaveLength(1);
  });

  it('행은 같은 데이터베이스 안에서 순서를 바꿀 수 있고, 한꺼번에 만들고 고친다', async () => {
    const db = await create({ kind: 'database' });
    const a = await create({ parentId: db.id, title: 'A' });
    const b = await create({ parentId: db.id, title: 'B' });
    await alice.patch(`/api/docs/pages/${b.id}/move`).send({ parentId: db.id, afterId: null }).expect(204);
    expect((await alice.get(`/api/docs/pages/${db.id}/rows`)).body.map((r: any) => r.title)).toEqual(['B', 'A']);
    const other = await create({ kind: 'database' });
    await alice.patch(`/api/docs/pages/${a.id}/move`).send({ parentId: other.id }).expect(400);

    const res = await alice.post(`/api/docs/pages/${db.id}/rows/bulk`).send({ rows: [{ title: 'C', props: { n: 3 } }, { id: a.id, title: 'A2', props: { n: 1 } }, { id: 99999, title: 'x' }] }).expect(201);
    expect(res.body).toEqual({ created: 1, updated: 1 });
    const rows = (await alice.get(`/api/docs/pages/${db.id}/rows`)).body;
    expect(rows.map((r: any) => r.title)).toEqual(['B', 'A2', 'C']);
    expect(rows.find((r: any) => r.title === 'C').props).toEqual({ n: 3 });
    const page = await create({ title: '일반' });
    await alice.post(`/api/docs/pages/${page.id}/rows/bulk`).send({ rows: [] }).expect(400);
  });
});
