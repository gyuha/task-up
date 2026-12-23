import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import { docRoot, editMap, orderBetween, textOps, toJson, type Json } from '../src/docs-sync.js';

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

  /** 화면 한 개를 흉내 낸다. edit은 화면의 updateDoc과 같다. */
  async function open(cookie: string, doc = new Y.Doc()) {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const texts: any[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/docs/live`, { headers: { cookie } });
    let first: () => void;
    const ready = new Promise<void>((resolve, reject) => { first = resolve; ws.on('error', reject); });
    ws.on('message', (data: Buffer, binary) => {
      if (!binary) { texts.push(JSON.parse(data.toString())); return; }
      Y.applyUpdate(doc, data, 'remote');
      first();
    });
    doc.on('update', (update: Uint8Array, origin: unknown) => { if (origin !== 'remote') ws.send(update); });
    await ready;
    const json = () => toJson(docRoot(doc)) as any;
    const edit = (change: (draft: any) => void) => {
      const [prev, next] = [json(), json()];
      change(next);
      doc.transact(() => editMap(docRoot(doc), prev, next));
    };
    return { ws, doc, json, edit, texts };
  }

  it('두 사람이 같은 글을 동시에 고쳐도 둘 다 남고, 다시 켜도 이어진다', async () => {
    await app.listen(0, '127.0.0.1');
    const login = await agent.post('/api/auth/login').send({ email: 'docs@test.local', password: 'password123' }).expect(200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    await agent.put('/api/docs/document').send({ content: JSON.stringify({ title: 'N', home: 'p1', pages: [{ id: 'p1', title: 'Home', blocks: [{ id: 'b1', type: 'p', html: '가운데' }] }] }) }).expect(200);
    const [a, b] = [await open(cookie), await open(cookie)];

    a.edit((d) => { d.pages[0].blocks[0].html = '앞 가운데'; });
    b.edit((d) => { d.pages[0].blocks[0].html = '가운데 뒤'; });
    b.edit((d) => { d.pages[0].blocks.push({ id: 'b2', type: 'todo', html: '할 일' }); });
    a.ws.send(JSON.stringify({ anchor: 1 }));
    await expect.poll(() => a.json().pages[0].blocks.map((x: any) => x.html)).toEqual(['앞 가운데 뒤', '할 일']);
    await expect.poll(() => b.json()).toEqual(a.json());
    await expect.poll(() => b.texts).toContainEqual(expect.objectContaining({ type: 'cursor', user: expect.objectContaining({ name: 'Docs User' }), cursor: { anchor: 1 } }));
    await expect.poll(() => b.texts).toContainEqual({ type: 'saved', count: 2 });
    expect(JSON.parse((await agent.get('/api/docs/document')).body.content)).toEqual(a.json());

    // 외부에서 통째로 저장해도 열려 있는 화면에 전해진다.
    const whole = a.json();
    whole.pages[0].title = '바뀐 제목';
    await agent.put('/api/docs/document').send({ content: JSON.stringify(whole) }).expect(200);
    await expect.poll(() => b.json().pages[0].title).toBe('바뀐 제목');

    // 서버를 다시 켠 뒤 옛 화면의 변경을 받아도 내용이 두 벌이 되지 않는다.
    a.ws.close();
    b.ws.close();
    // 이전 버전으로 되돌린 동안에는 content만 바뀐다.
    const older = b.json();
    older.pages[0].icon = '📌';
    await app.get(DataSource).query('UPDATE offidia_doc SET content = ?', [JSON.stringify(older)]);
    await app.close();
    app = await createApp();
    await app.listen(0, '127.0.0.1');
    const offline = new Y.Doc();
    Y.applyUpdate(offline, Y.encodeStateAsUpdate(a.doc));
    const c = await open(cookie, offline);
    expect(c.json()).toEqual(older);
    c.edit((d) => { d.pages[0].blocks[1].html = '다시 만나 할 일'; });
    await expect.poll(() => c.texts).toContainEqual({ type: 'saved', count: 1 });
    const d = await open(cookie);
    expect(d.json().pages[0].blocks.map((x: any) => x.html)).toEqual(['앞 가운데 뒤', '다시 만나 할 일']);
    c.ws.close();
    d.ws.close();
  });

  it('로그인하지 않으면 공동 편집에 연결할 수 없다', async () => {
    await expect(open('')).rejects.toThrow('401');
  });
});

describe('문서 변환', () => {
  const load = (json: Json) => {
    const doc = new Y.Doc();
    editMap(docRoot(doc), {}, json);
    return doc;
  };
  const edit = (doc: Y.Doc, change: (draft: any) => void) => {
    const [prev, next] = [toJson(docRoot(doc)), toJson(docRoot(doc))];
    change(next);
    doc.transact(() => editMap(docRoot(doc), prev, next));
    expect(toJson(docRoot(doc))).toEqual(JSON.parse(JSON.stringify(next)));
  };
  /** 같은 문서에서 갈라진 두 사람의 편집을 합친다. */
  const merge = (json: Json, one: (d: any) => void, two: (d: any) => void) => {
    const a = load(json);
    const b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    edit(a, one);
    edit(b, two);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(toJson(docRoot(a))).toEqual(toJson(docRoot(b)));
    return toJson(docRoot(a)) as any;
  };
  const blocks = (...html: string[]) => ({ blocks: html.map((h, i) => ({ id: `b${i}`, html: h })) });

  it('블록을 옮기는 동안 그 안을 고쳐도 둘 다 남는다', () => {
    const merged = merge(blocks('가', '나', '다'), (d) => d.blocks.unshift(d.blocks.pop()), (d) => { d.blocks[2].html = '다라'; });
    expect(merged.blocks.map((b: any) => b.html)).toEqual(['다라', '가', '나']);
  });

  it('서식을 넣는 동안 쓴 글자가 서식 안에 남는다', () => {
    expect(merge(blocks('hello world'), (d) => { d.blocks[0].html = '<b>hello world</b>'; }, (d) => { d.blocks[0].html = 'hello big world'; }).blocks[0].html)
      .toBe('<b>hello big world</b>');
  });

  it('표의 다른 칸과 줄 추가를 합친다', () => {
    const table = { blocks: [{ id: 't', rows: [['a', 'b'], ['c', 'd']] }] };
    expect(merge(table, (d) => { d.blocks[0].rows[1][1] = 'dd'; }, (d) => { d.blocks[0].rows.splice(1, 0, ['x', 'y']); }).blocks[0].rows)
      .toEqual([['a', 'b'], ['x', 'y'], ['c', 'dd']]);
  });

  it('글 편집은 이모지를 가르지 않는다', () => {
    for (const [a, b] of [['😀', '😁'], ['a😀b', 'a😁b'], ['😀😀', '😀'], ['', '가'], ['<b>x</b>', 'x']]) {
      let out = a;
      for (const { at, del, ins } of textOps(a, b).reverse()) {
        expect(() => encodeURIComponent(ins)).not.toThrow();
        out = out.slice(0, at) + ins + out.slice(at + del);
      }
      expect(out).toBe(b);
    }
  });

  it('순서 키는 항상 두 키 사이에 온다', () => {
    const keys = [orderBetween('', '')];
    for (let i = 0; i < 3000; i++) {
      const at = i % 3 === 0 ? 0 : Math.floor(Math.random() * (keys.length + 1));
      const [low, high] = [keys[at - 1] ?? '', keys[at] ?? ''];
      const key = orderBetween(low, high);
      expect(key > low && (!high || key < high), `${low} < ${key} < ${high}`).toBe(true);
      keys.splice(at, 0, key);
    }
  });

  it('무작위 편집을 거쳐도 JSON과 같고, 갈라진 편집은 하나로 모인다', () => {
    const pick = (n: number) => Math.floor(Math.random() * n);
    let id = 0;
    const change = (d: any) => {
      const list = d.pages[pick(d.pages.length)].blocks;
      const block = list[pick(list.length)];
      [
        () => list.splice(pick(list.length + 1), 0, { id: `n${id++}${Math.random()}`, html: 'new', rows: [['1']] }),
        () => { if (list.length > 1) list.splice(pick(list.length), 1); },
        () => list.splice(pick(list.length), 0, ...list.splice(pick(list.length), 1)),
        () => { const at = pick(block.html.length + 1); block.html = block.html.slice(0, at) + 'x가'[pick(2)] + block.html.slice(at + pick(3)); },
        () => { block.rows = [...(block.rows ?? []), ['r', String(pick(9))]]; },
        () => { delete block.rows; },
        () => { block.checked = !block.checked; },
        () => { list.reverse(); },
      ][pick(8)]();
    };
    const start = { pages: [{ id: 'p1', ...blocks('하나', '둘', '셋') }, { id: 'p2', ...blocks('a<b>c</b>') }] };
    for (let round = 0; round < 60; round++) {
      const many = (d: any) => { for (let i = 0; i < 5; i++) change(d); };
      merge(start, many, many);
      const doc = load(start);
      for (let i = 0; i < 30; i++) edit(doc, change);
    }
  });
});
