import { useEffect, useSyncExternalStore } from 'react';
import { queryClient } from './api';

export type Editing = 'title' | 'description' | 'comment';
type Place = { listId: number | null; taskId: number | null; editing: Editing | null };
type Presence = Place & { userId: number };

/** editing은 이 화면의 사용자가 편집 중인 항목이다. */
let state: { online: boolean; users: Presence[]; editing: Editing | null } = { online: true, users: [], editing: null };
const listeners = new Set<() => void>();
const setState = (patch: Partial<typeof state>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useLive = () => useSyncExternalStore(subscribe, () => state);

let socket: WebSocket | null = null;
let place: Place = { listId: null, taskId: null, editing: null };
const sendPlace = () => { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(place)); };

/** 댓글을 쓰다 제목을 고치는 것처럼 겹칠 수 있으므로, 끝난 것만 빼고 남은 값을 유지한다. */
const active: { [K in keyof Place]: NonNullable<Place[K]>[] } = { listId: [], taskId: [], editing: [] };
function syncPlace() {
  place = { listId: active.listId.at(-1) ?? null, taskId: active.taskId.at(-1) ?? null, editing: active.editing.at(-1) ?? null };
  if (state.editing !== place.editing) setState({ editing: place.editing });
  sendPlace();
}

/** 화면에 있는 동안 내 위치를 다른 사용자에게 알린다. */
export function usePlace<K extends keyof Place>(key: K, value: Place[K]) {
  useEffect(() => {
    if (value === null) return;
    const values = active[key] as Place[K][];
    values.push(value);
    syncPlace();
    return () => { values.splice(values.indexOf(value), 1); syncPlace(); };
  }, [key, value]);
}

type Change = { listId?: number; taskId?: number };
let pending: Change[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

/** 몰려오는 변경을 묶어 해당 데이터만 다시 읽는다. */
function changed(change: Change) {
  pending.push(change);
  timer ??= setTimeout(() => {
    const changes = pending;
    pending = [];
    timer = undefined;
    // 내 변경이 진행 중이면 그것이 끝날 때 전체를 다시 읽는다.
    if (queryClient.isMutating()) return;
    if (changes.some((c) => !c.listId && !c.taskId)) return void queryClient.invalidateQueries();
    const lists = new Set(changes.flatMap((c) => c.listId ?? []));
    const tasks = new Set(changes.flatMap((c) => c.taskId ?? []));
    if (lists.size) void queryClient.invalidateQueries({ queryKey: ['spaces'] });
    for (const id of lists) void queryClient.invalidateQueries({ queryKey: ['tasks', id] });
    for (const id of tasks) void queryClient.invalidateQueries({ queryKey: ['task', id] });
  }, 100);
}

/** 로그인해 있는 동안 연결을 유지한다. 끊기면 다시 잇고, 그사이 놓친 변경을 다시 읽는다. */
export function useConnection() {
  useEffect(() => {
    let attempts = 0;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout>;
    const connect = () => {
      const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/live`);
      socket = ws;
      ws.onopen = () => {
        attempts = 0;
        setState({ online: true });
        sendPlace();
        changed({});
      };
      ws.onmessage = (e) => {
        const message = JSON.parse(e.data);
        if (message.type === 'presence') setState({ users: message.users });
        else if (message.type === 'notification') void queryClient.invalidateQueries({ queryKey: ['notifications'] });
        else changed(message);
      };
      ws.onclose = () => {
        if (stopped) return;
        setState({ online: false, users: [] });
        // 서버가 다시 켜질 때 모두가 한꺼번에 몰리지 않도록 간격을 흩뜨린다.
        retry = setTimeout(connect, Math.min(1000 * 2 ** attempts++, 15_000) * (0.5 + Math.random() / 2));
      };
    };
    connect();
    return () => { stopped = true; clearTimeout(retry); socket?.close(); };
  }, []);
}
