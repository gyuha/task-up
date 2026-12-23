import { BadRequestException, Body, Controller, Get, Injectable, OnModuleDestroy, OnModuleInit, Put } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsString } from 'class-validator';
import { Repository } from 'typeorm';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import { CurrentUser } from './auth.js';
import { docRoot, editMap, toJson, type Json } from './docs-sync.js';
import { OffidiaDoc, User } from './entities.js';
import { Live } from './live.js';

const DOC_ROW_ID = 1;
const SAVE_DELAY = 300;
const MAX_CURSOR = 2000;

class SaveOffidiaDocDto {
  @IsString() content: string;
}

/** received: 받은 변경 수, saved: 그중 저장했다고 알린 수. */
type Client = { id: number; user: Pick<User, 'id' | 'name' | 'color'>; cursor: unknown; received: number; saved: number };

/**
 * 문서는 메모리의 Yjs 문서가 원본이고, 바뀌면 잠시 모아 DB에 JSON과 함께 저장한다.
 * 연결(/api/docs/live)의 이진 메시지는 Yjs 변경, 글자 메시지는 커서와 저장 확인이다.
 */
@Injectable()
export class DocsService implements OnModuleInit, OnModuleDestroy {
  private doc = new Y.Doc();
  private rev = 0;
  private updatedAt: Date | null = null;
  private updatedById: number | null = null;
  private content: string | null = null;
  private dirty = false;
  private timer: NodeJS.Timeout | undefined;
  private saving: Promise<void> = Promise.resolve();
  private clients = new Map<WebSocket, Client>();
  private nextId = 1;

  constructor(
    @InjectRepository(OffidiaDoc) private docs: Repository<OffidiaDoc>,
    @InjectRepository(User) private users: Repository<User>,
    live: Live,
  ) {
    live.acceptDocs = (ws, userId) => void this.accept(ws, userId).catch(() => ws.terminate());
  }

  async onModuleInit() {
    const row = await this.docs.findOneBy({ id: DOC_ROW_ID });
    if (row) {
      Object.assign(this, { rev: row.rev, updatedAt: row.updatedAt, updatedById: row.updatedById, content: row.content });
      if (row.state) Y.applyUpdate(this.doc, row.state);
      // 상태가 없던 때나 이전 버전으로 되돌린 동안 저장한 내용은 content에만 있다.
      this.replace(JSON.parse(row.content));
      // 화면이 보기 전에 상태를 저장해야 서버를 다시 켠 뒤에도 같은 문서로 합쳐진다.
      if (!row.state || !Buffer.from(Y.encodeStateAsUpdate(this.doc)).equals(row.state)) {
        await this.docs.update(DOC_ROW_ID, { state: Buffer.from(Y.encodeStateAsUpdate(this.doc)) });
      }
    }
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      for (const ws of this.clients.keys()) if (ws !== origin) this.send(ws, update);
      this.dirty = true;
      this.scheduleSave();
    });
  }

  async onModuleDestroy() {
    await this.flush();
  }

  private replace(content: Json) {
    const root = docRoot(this.doc);
    this.doc.transact(() => editMap(root, toJson(root), content));
  }

  private send(ws: WebSocket, message: Uint8Array | object) {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(message instanceof Uint8Array ? message : JSON.stringify(message));
  }

  private scheduleSave(delay = SAVE_DELAY) {
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      void this.flush().catch((e) => { console.error('Docs save failed', e); this.scheduleSave(5000); });
    }, delay);
  }

  /** 겹쳐 저장하지 않도록 앞선 저장이 끝난 뒤 한다. */
  private flush() {
    this.saving = this.saving.catch(() => {}).then(async () => {
      const received = [...this.clients].map(([ws, client]) => ({ ws, client, count: client.received }));
      if (this.dirty) {
        this.dirty = false;
        const next = { content: JSON.stringify(toJson(docRoot(this.doc))), rev: this.rev + 1, updatedAt: new Date() };
        try {
          await this.docs.save({ id: DOC_ROW_ID, ...next, state: Buffer.from(Y.encodeStateAsUpdate(this.doc)), updatedById: this.updatedById });
        } catch (e) {
          this.dirty = true;
          throw e;
        }
        Object.assign(this, next);
      }
      for (const { ws, client, count } of received) {
        if (client.saved === count) continue;
        client.saved = count;
        this.send(ws, { type: 'saved', count });
      }
    });
    return this.saving;
  }

  private async accept(ws: WebSocket, userId: number) {
    const user = await this.users.findOneByOrFail({ id: userId });
    if (ws.readyState !== WebSocket.OPEN) return;
    const client: Client = { id: this.nextId++, user: { id: user.id, name: user.name, color: user.color }, cursor: null, received: 0, saved: 0 };
    const cursorOf = (c: Client) => ({ type: 'cursor', id: c.id, user: c.user, cursor: c.cursor });
    const tellOthers = () => { for (const other of this.clients.keys()) if (other !== ws) this.send(other, cursorOf(client)); };

    ws.on('message', (data: Buffer, binary: boolean) => {
      if (binary) {
        client.received++;
        this.updatedById = user.id;
        try { Y.applyUpdate(this.doc, data, ws); } catch { return ws.close(1003); }
        return this.scheduleSave();
      }
      if (data.length > MAX_CURSOR) return;
      try { client.cursor = JSON.parse(data.toString()); } catch { return; }
      tellOthers();
    });
    ws.on('close', () => {
      this.clients.delete(ws);
      client.cursor = null;
      tellOthers();
    });

    this.send(ws, Y.encodeStateAsUpdate(this.doc));
    for (const other of this.clients.values()) if (other.cursor) this.send(ws, cursorOf(other));
    this.clients.set(ws, client);
  }

  async getDocument() {
    if (this.dirty) await this.flush();
    return { content: this.content, rev: this.rev, updatedAt: this.updatedAt?.toISOString() ?? null };
  }

  /** 스킬 등 외부에서 문서를 통째로 저장한다. 열려 있는 화면에는 달라진 곳만 전해진다. */
  async saveDocument(content: string, user: User) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new BadRequestException('Invalid Offidia document JSON');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new BadRequestException('Offidia document must be a JSON object');
    }
    this.updatedById = user.id;
    this.replace(parsed as Json);
    this.dirty = true;
    await this.flush();
    return { rev: this.rev, updatedAt: this.updatedAt!.toISOString() };
  }
}

@Controller('docs')
export class DocsController {
  constructor(private service: DocsService) {}

  @Get('document')
  getDocument() {
    return this.service.getDocument();
  }

  @Put('document')
  saveDocument(@Body() dto: SaveOffidiaDocDto, @CurrentUser() user: User) {
    return this.service.saveDocument(dto.content, user);
  }
}
