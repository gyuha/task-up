import * as Y from 'yjs';
import { docRoot, editMap, toJson, type Json } from '../../../api/src/docs-sync';
import type { SaveState } from './store';
import type { OffidiaDoc } from './types';

const LOCAL = 'local';
const REMOTE = 'remote';
const CURSOR_DELAY = 50;

export type Cursor = { anchor: Y.RelativePosition; head: Y.RelativePosition };
type Peer = { id: number; user: { id: number; name: string; color: string }; cursor: Cursor };
type Handlers = { onDoc: () => void; onState: (state: SaveState) => void };

/** 이 화면이 가진 공동 편집 문서. 고치면 바뀐 부분만 서버로 보내고, 남의 변경을 받아 합친다. */
export class Collab {
  readonly doc = new Y.Doc();
  private root = docRoot(this.doc);
  /** 내가 고친 것만 되돌린다. */
  private history = new Y.UndoManager(this.root, { trackedOrigins: new Set([LOCAL]) });
  private socket: WebSocket | null = null;
  private sent = 0;
  synced = false;

  json = () => toJson(this.root);

  edit(next: OffidiaDoc, newStep: boolean) {
    if (newStep) this.history.stopCapturing();
    this.doc.transact(() => editMap(this.root, this.json(), next as unknown as Json), LOCAL);
  }

  undo() { this.history.undo(); }
  redo() { this.history.redo(); }

  connect({ onDoc, onState }: Handlers) {
    let stopped = false;
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout>;
    const send = (update: Uint8Array) => {
      if (!this.synced || this.socket?.readyState !== WebSocket.OPEN) return;
      this.socket.send(update as Uint8Array<ArrayBuffer>);
      this.sent++;
      onState('saving');
    };
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin !== REMOTE) send(update);
      if (this.synced) onDoc();
    };
    this.doc.on('update', onUpdate);

    const open = () => {
      const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/docs/live`);
      ws.binaryType = 'arraybuffer';
      this.socket = ws;
      this.sent = 0;
      let first = true;
      ws.onmessage = (e) => {
        if (typeof e.data === 'string') {
          const message = JSON.parse(e.data);
          if (message.type === 'cursor') this.setPeer(message);
          else if (message.count === this.sent) onState('saved');
          return;
        }
        const update = new Uint8Array(e.data);
        Y.applyUpdate(this.doc, update, REMOTE);
        if (!first) return;
        // 첫 메시지는 서버의 문서 전체다. 끊긴 동안 고친 것이 있으면 그 차이만 보낸다.
        first = false;
        attempts = 0;
        this.synced = true;
        onDoc();
        onState('saved');
        const missing = Y.diffUpdate(Y.encodeStateAsUpdate(this.doc), Y.encodeStateVectorFromUpdate(update));
        if (Y.decodeUpdate(missing).structs.length || this.offline) send(missing);
        this.offline = false;
        this.sendCursor();
      };
      ws.onclose = () => {
        if (stopped) return;
        this.offline = this.synced;
        this.peers = [];
        this.notify();
        onState('error');
        retry = setTimeout(open, Math.min(1000 * 2 ** attempts++, 15_000) * (0.5 + Math.random() / 2));
      };
    };
    open();
    return () => {
      stopped = true;
      clearTimeout(retry);
      this.doc.off('update', onUpdate);
      this.socket?.close();
    };
  }
  /** 끊긴 적이 있으면 지운 내용만 남았을 수도 있으므로 차이를 꼭 보낸다. */
  private offline = false;

  // ---- 커서 ----

  peers: Peer[] = [];
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private notify() { this.listeners.forEach((l) => l()); }

  private setPeer({ id, user, cursor }: { id: number; user: Peer['user']; cursor: { anchor: unknown; head: unknown } | null }) {
    const others = this.peers.filter((p) => p.id !== id);
    this.peers = cursor
      ? [...others, { id, user, cursor: { anchor: Y.createRelativePositionFromJSON(cursor.anchor), head: Y.createRelativePositionFromJSON(cursor.head) } }]
      : others;
    this.notify();
  }

  private cursor: Cursor | null = null;
  private owner: unknown = null;
  private cursorTimer: ReturnType<typeof setTimeout> | undefined;
  private sentCursor = 'null';

  /** owner: 커서를 가진 입력칸. 다른 칸으로 옮긴 뒤 늦게 온 이전 칸의 해제는 무시한다. */
  setCursor(owner: unknown, cursor: Cursor | null) {
    if (!cursor && this.owner !== owner) return;
    this.owner = owner;
    this.cursor = cursor;
    this.cursorTimer ??= setTimeout(() => {
      this.cursorTimer = undefined;
      if (JSON.stringify(this.cursor) !== this.sentCursor) this.sendCursor();
    }, CURSOR_DELAY);
  }

  private sendCursor() {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.sentCursor = JSON.stringify(this.cursor);
    this.socket.send(this.sentCursor);
  }

  // ---- 문서에서 글 찾기 ----

  private page(pageId: string) {
    return (this.root.get('pages[]') as Y.Map<Y.Map<unknown>> | undefined)?.get(pageId);
  }

  private block(pageId: string, blockId: string) {
    return (this.page(pageId)?.get('blocks[]') as Y.Map<Y.Map<unknown>> | undefined)?.get(blockId);
  }

  textAt(pageId: string, key: string, blockId?: string) {
    const text = (blockId ? this.block(pageId, blockId) : this.page(pageId))?.get(key);
    return text instanceof Y.Text ? text : undefined;
  }

  /** 단순 표의 줄. 칸 번호를 주면 그 칸의 글이다. */
  cellAt(pageId: string, blockId: string, row: number): Y.Array<Y.Text> | undefined;
  cellAt(pageId: string, blockId: string, row: number, col: number): Y.Text | undefined;
  cellAt(pageId: string, blockId: string, row: number, col?: number) {
    const cells = (this.block(pageId, blockId)?.get('rows') as Y.Array<Y.Array<Y.Text>> | undefined)?.get(row);
    return col === undefined ? cells : cells?.get(col);
  }

  /** 표에 줄이나 칸이 끼어들어도 입력 중이던 칸이 그대로 이어지도록 위치 대신 쓰는 key */
  private keys = new WeakMap<object, string>();
  private nextKey = 0;
  keyOf(type: object | undefined, fallback: number) {
    if (!type) return String(fallback);
    if (!this.keys.has(type)) this.keys.set(type, `k${this.nextKey++}`);
    return this.keys.get(type)!;
  }
}
