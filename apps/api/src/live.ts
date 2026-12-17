import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

/** 무엇이 바뀌었는지만 알린다. 내용은 각 화면이 다시 읽는다. 둘 다 없으면 전체가 바뀐 것이다. */
export type Change = { listId?: number; taskId?: number };

const EDITABLE = ['title', 'description', 'comment'];
type Place = { listId: number | null; taskId: number | null; editing: string | null };
type Client = { userId: number; session: string; alive: boolean; place: Place };
type Identify = (cookies: string | undefined) => Promise<{ userId: number; session: string } | null>;

const idOrNull = (value: unknown) => (Number.isInteger(value) ? (value as number) : null);

@Injectable()
export class Live implements OnApplicationBootstrap, OnModuleDestroy {
  private server = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  private clients = new Map<WebSocket, Client>();
  private timer: NodeJS.Timeout;
  /** 순환 의존을 피하려고 AuthService가 채운다. */
  identify: Identify;

  constructor(private host: HttpAdapterHost) {}

  onApplicationBootstrap() {
    const http: Server = this.host.httpAdapter.getHttpServer();
    http.on('upgrade', async (req, socket, head) => {
      socket.on('error', () => socket.destroy());
      const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      if (req.url !== '/api/live') return refuse('404 Not Found');
      // 브라우저는 다른 사이트에서도 쿠키를 실어 WebSocket을 열 수 있으므로 출처를 확인한다.
      const { origin, host } = req.headers;
      if (origin && URL.parse(origin)?.host !== host) return refuse('403 Forbidden');
      const who = await this.identify(req.headers.cookie).catch(() => null);
      if (!who) return refuse('401 Unauthorized');
      this.server.handleUpgrade(req, socket, head, (ws) => this.accept(ws, who));
    });
    // 조용히 끊긴 연결을 찾아 접속자 표시에서 뺀다.
    this.timer = setInterval(() => {
      for (const [ws, client] of this.clients) {
        if (!client.alive) { ws.terminate(); continue; }
        client.alive = false;
        ws.ping();
      }
    }, 30_000);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
    for (const ws of this.clients.keys()) ws.terminate();
  }

  private accept(ws: WebSocket, who: { userId: number; session: string }) {
    const client: Client = { ...who, alive: true, place: { listId: null, taskId: null, editing: null } };
    this.clients.set(ws, client);
    ws.on('pong', () => { client.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { this.clients.delete(ws); this.sendPresence(); });
    ws.on('message', (data) => {
      let place: Partial<Place> | null;
      try { place = JSON.parse(data.toString()); } catch { return; }
      client.place = {
        listId: idOrNull(place?.listId), taskId: idOrNull(place?.taskId),
        editing: EDITABLE.includes(place?.editing as string) ? place!.editing! : null,
      };
      this.sendPresence();
    });
    this.sendPresence();
  }

  private send(message: object) {
    const text = JSON.stringify(message);
    for (const ws of this.clients.keys()) if (ws.readyState === WebSocket.OPEN) ws.send(text);
  }

  private sendPresence() {
    this.send({ type: 'presence', users: [...this.clients.values()].map(({ userId, place }) => ({ userId, ...place })) });
  }

  changed(change: Change = {}) {
    this.send({ type: 'change', ...change });
  }

  disconnect(session: string) {
    for (const [ws, client] of this.clients) if (client.session === session) ws.close();
  }
}
