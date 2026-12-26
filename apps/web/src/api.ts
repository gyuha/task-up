import { MutationCache, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showToast } from './toast';

export type User = { id: number; email: string; name: string; color: string };
/** 내 계정과 관리자 화면에서 받는 사용자 정보 */
export type Account = User & {
  role: 'admin' | 'member'; status: 'pending' | 'active' | 'disabled' | 'deleted'; createdAt: string; lastActiveAt: string | null;
};
export type Workspace = { name: string; requireApproval: boolean; allowSignup: boolean };
export type SpaceRole = 'admin' | 'editor' | 'viewer';
export type Status = { id: number; name: string; color: string; type: 'open' | 'active' | 'done' | 'closed'; position: number };
export type Tag = { id: number; name: string; color: string };
export type TaskList = { id: number; code: string; spaceId: number; name: string; taskCount: number };
export type FieldType = 'text' | 'number' | 'dropdown' | 'checkbox' | 'date' | 'url';
export type FieldOption = { id: number; name: string; color: string };
/** 텍스트·URL·날짜는 문자열, 숫자, 체크박스는 불리언, 드롭다운은 선택지 id */
export type FieldValue = string | number | boolean;
export type CustomField = { id: number; name: string; type: FieldType; options: FieldOption[]; position: number };
export type Space = {
  id: number; name: string; color: string; icon: string; statuses: Status[]; lists: TaskList[]; tags: Tag[]; fields: CustomField[];
  /** 내 역할. 워크스페이스 관리자는 모든 Space의 관리자다. */
  myRole: SpaceRole;
  members: { userId: number; role: SpaceRole }[];
  /** 태스크 ID 접두어(대문자). 정하면 바꿀 수 없고, 접두어가 생기기 전의 Space는 null */
  prefix: string | null;
};

export type TaskFields = {
  title: string;
  statusId: number;
  priority: number | null;
  startDate: string | null;
  dueDate: string | null;
  assigneeIds: number[];
  tagIds: number[];
};
/** fields는 필드 id → 값이다. 보낸 필드만 바뀌고, null이면 값을 지운다. */
export type Patch = Partial<TaskFields & { description: string; archived: boolean; fields: Record<number, FieldValue | null> }>;
/** 고치기 시작할 때 보고 있던 값. 서버가 그사이 바뀌었는지 확인하는 데 쓴다. */
export type Base = Partial<Pick<Patch, 'title' | 'description' | 'assigneeIds' | 'tagIds'>>;
export type Conflict = { id: number; field: 'title' | 'description'; mine: string; theirs: string };
export type Task = TaskFields & {
  id: number;
  /** 주소에 쓰는 6자리 코드 */
  code: string;
  /** 사람이 주고받는 ID(예: POT-123). 접두어가 없는 Space의 태스크는 null */
  key: string | null;
  listId: number;
  parentId: number | null;
  position: number;
  createdById: number;
  createdAt: string;
  hasDescription: boolean;
  attachmentCount: number;
  coverId: number | null;
  archived: boolean;
  fields: Record<number, FieldValue>;
  waitingOnIds: number[];
  /** 최근 24시간 안의 마지막 상태 변경. 목록으로 읽을 때만 있다. */
  statusChange?: { from: string; to: string; createdAt: string } | null;
  /** 끝나지 않은 태스크를 기다리는 중 */
  blocked: boolean;
};
export type TaskLink = Pick<Task, 'id' | 'key' | 'title' | 'statusId' | 'listId'>;
/** 주소와 복사에 쓰는 태스크 ID. 접두어가 있으면 POT-123, 없으면 예전 6자리 코드 */
export const taskRef = (task: { key: string | null; code: string }) => task.key ?? task.code;
export type Attachment = { id: number; name: string; mime: string; size: number; createdAt: string };
/** commentId가 null이면 설명에 단 반응이다. */
export type Reaction = { commentId: number | null; userId: number; emoji: string };
export type TaskDetail = Task & {
  description: string;
  attachments: Attachment[];
  comments: { id: number; userId: number; body: string; createdAt: string; editedAt: string | null }[];
  reactions: Reaction[];
  waitingOn: TaskLink[];
  blocking: TaskLink[];
  activities: { id: number; userId: number; field: string; from: string | null; to: string | null; createdAt: string }[];
  checklist: { id: number; title: string; done: boolean }[];
};

export type NotificationState = 'unread' | 'read' | 'archived';
/** comment가 null이면 상태 변경(from → to) 알림이다. */
export type Notification = {
  id: number; actorId: number; from: string | null; to: string | null; comment: string | null;
  read: boolean; archived: boolean; createdAt: string;
  task: Pick<Task, 'id' | 'key' | 'code' | 'title'>; listCode: string; spaceId: number;
};

/** 보낸 필드 값만 덮어쓰고 나머지는 그대로 둔다. */
function withPatch<T extends { fields: Task['fields'] }>(task: T, { fields, ...patch }: Patch): T {
  const next = { ...task.fields };
  for (const [id, value] of Object.entries(fields ?? {})) {
    if (value === null) delete next[Number(id)];
    else next[Number(id)] = value;
  }
  return { ...task, ...patch, fields: next };
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public conflict?: { field: Conflict['field']; current: string }) { super(message); }
}

export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api/${path}`, {
    method,
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => null);
    throw new ApiError(res.status, [error?.message ?? res.statusText].flat().join(', '), error?.conflict);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 5_000 } },
  mutationCache: new MutationCache({
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) queryClient.setQueryData(['me'], null);
      if (error instanceof ApiError && error.conflict) return; // 충돌 창이 대신 뜬다.
      showToast(error.message);
    },
  }),
});

export const useMe = () =>
  useQuery({
    queryKey: ['me'],
    queryFn: () => api<Account>('GET', 'auth/me').catch((e) => {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }),
  });
export const useUsers = () => useQuery({ queryKey: ['users'], queryFn: () => api<User[]>('GET', 'users') });
export const useWorkspace = () => useQuery({ queryKey: ['workspace'], queryFn: () => api<Workspace>('GET', 'settings') });
export const useAdminUsers = (enabled: boolean) => useQuery({ queryKey: ['admin-users'], queryFn: () => api<Account[]>('GET', 'admin/users'), enabled });
export const useSpaces = () => useQuery({ queryKey: ['spaces'], queryFn: () => api<Space[]>('GET', 'spaces') });
export const useTasks = (listId: number, enabled = true) =>
  useQuery({ queryKey: ['tasks', listId], queryFn: () => api<Task[]>('GET', `lists/${listId}/tasks`), enabled });
/** Space에 속한 모든 리스트의 태스크를 합친 목록 */
export const useSpaceTasks = (spaceId: number, enabled = true) =>
  useQuery({ queryKey: ['space-tasks', spaceId], queryFn: () => api<Task[]>('GET', `spaces/${spaceId}/tasks`), enabled });
export const useNotifications = (state: NotificationState, spaceId?: number) =>
  useQuery({
    queryKey: ['notifications', state, spaceId ?? null],
    queryFn: () => api<Notification[]>('GET', `notifications?state=${state}${spaceId ? `&spaceId=${spaceId}` : ''}`),
  });
export type Scope = { kind: 'list' | 'space'; id: number };
export const useTask = (id: number) =>
  useQuery({ queryKey: ['task', id], queryFn: () => api<TaskDetail>('GET', `tasks/${id}`) });

export const useSearch = (q: string) =>
  useQuery({ queryKey: ['search', q], queryFn: () => api<TaskLink[]>('GET', `tasks?q=${encodeURIComponent(q)}`), placeholderData: (previous) => previous });

/** 다른 변경이 아직 진행 중이면 옛 데이터를 읽게 되므로, 마지막 변경이 끝날 때만 다시 읽는다. */
const refresh = () => {
  if (queryClient.isMutating() <= 1) return queryClient.invalidateQueries();
};

/** 서버 상태를 바꾸는 호출. 끝나면 화면의 모든 데이터를 다시 읽는다. */
export function useSend() {
  return useMutation({
    mutationFn: ([method, path, body]: [method: string, path: string, body?: unknown]) => api<any>(method, path, body),
    onSettled: refresh,
  });
}

/** 목록 캐시를 먼저 바꿔 드래그와 편집이 즉시 보이게 하고, 실패하면 되돌린다. */
export function useTaskMutations(scope: Scope) {
  const client = useQueryClient();
  const key = [scope.kind === 'list' ? 'tasks' : 'space-tasks', scope.id];
  const [conflict, setConflict] = useState<Conflict | null>(null);
  // 한 사람이 빠르게 이어서 바꿀 때 서버에도 누른 순서대로 도착하게 한다.
  const serial = { id: `tasks-${scope.kind}-${scope.id}` };
  const optimistic = (change: (tasks: Task[]) => Task[]) => {
    void client.cancelQueries({ queryKey: key }, { revert: false });
    const previous = client.getQueryData<Task[]>(key);
    if (previous) client.setQueryData(key, change(previous));
    return { previous };
  };
  const onError = (_e: unknown, _v: unknown, context?: { previous?: Task[] }) => {
    if (context?.previous) client.setQueryData(key, context.previous);
  };

  const update = useMutation({
    mutationFn: ({ id, patch, base }: { id: number; patch: Patch; base: Base }) => api('PATCH', `tasks/${id}`, { ...patch, base }),
    onMutate: ({ id, patch }) => {
      const { description: _, ...summary } = patch;
      void client.cancelQueries({ queryKey: ['task', id] }, { revert: false });
      const detail = client.getQueryData<TaskDetail>(['task', id]);
      if (detail) client.setQueryData(['task', id], withPatch(detail, patch));
      return { ...optimistic((tasks) => tasks.map((t) => (t.id === id ? withPatch(t, summary) : t))), detail };
    },
    onError: (error, { id, patch }, context) => {
      onError(error, null, context);
      if (context?.detail) client.setQueryData(['task', id], context.detail);
      if (error instanceof ApiError && error.conflict) {
        const { field, current } = error.conflict;
        setConflict({ id, field, mine: patch[field]!, theirs: current });
      }
    },
    onSettled: refresh, scope: serial,
  });
  const move = useMutation({
    mutationFn: ({ id, ...body }: { id: number; statusId: number; afterId: number | null }) =>
      api('PATCH', `tasks/${id}/move`, body),
    onMutate: ({ id, statusId, afterId }) =>
      optimistic((tasks) => {
        const moved = { ...tasks.find((t) => t.id === id)!, statusId };
        const rest = tasks.filter((t) => t.id !== id);
        rest.splice(afterId === null ? 0 : rest.findIndex((t) => t.id === afterId) + 1, 0, moved);
        return rest;
      }),
    onError, onSettled: refresh, scope: serial,
  });
  return {
    conflict,
    clearConflict: () => setConflict(null),
    update: (id: number, patch: Patch, base: Base = {}) => {
      const seen = client.getQueryData<Task[]>(key)?.find((t) => t.id === id);
      update.mutate({
        id, patch,
        base: { ...base, ...(seen && patch.assigneeIds && { assigneeIds: seen.assigneeIds }), ...(seen && patch.tagIds && { tagIds: seen.tagIds }) },
      });
    },
    move: (id: number, statusId: number, afterId: number | null) => move.mutate({ id, statusId, afterId }),
  };
}
