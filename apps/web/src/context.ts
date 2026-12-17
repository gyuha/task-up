import { createContext, useContext } from 'react';
import type { useViewSettings } from './viewSettings';
import type { Base, Patch, Space, Status, Task, TaskList, User } from './api';

type ListContext = {
  space: Space;
  list: TaskList;
  users: User[];
  me: User;
  /** 필터를 통과한 최상위 태스크 */
  tasks: Task[];
  /** 필터와 무관한 전체 태스크(서브태스크 포함, 보관된 것은 표시할 때만) */
  allTasks: Task[];
  /** 현재 보여 줄 상태(닫힘 표시 여부 반영) */
  statuses: Status[];
  statusOf: (id: number) => Status;
  view: ReturnType<typeof useViewSettings>[0];
  setView: ReturnType<typeof useViewSettings>[1];
  openTask: (id: number) => void;
  update: (id: number, patch: Patch, base?: Base) => void;
  move: (id: number, statusId: number, afterId: number | null) => void;
  create: (body: Patch & { title: string; parentId?: number }) => Promise<unknown>;
};

export const ListCtx = createContext<ListContext | null>(null);
export const useList = () => useContext(ListCtx)!;
