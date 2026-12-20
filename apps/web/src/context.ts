import { createContext, useContext } from 'react';
import type { useViewSettings } from './viewSettings';
import type { Base, Patch, Space, Status, Task, TaskList, User } from './api';

type ListContext = {
  space: Space;
  /** 태스크를 만들고 고칠 수 있는 역할(편집자·관리자)인가 */
  canEdit: boolean;
  /** Space 설정(상태·필드·태그·리스트·멤버)을 바꿀 수 있는 관리자인가 */
  isAdmin: boolean;
  /** 리스트 화면이면 그 리스트, Space 화면(하위 리스트를 합친 보기)이면 null */
  list: TaskList | null;
  /** 이 화면이 보여 주는 Space의 리스트들 */
  lists: TaskList[];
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
  /** listId를 주지 않으면 리스트 화면은 그 리스트에, Space 화면은 첫 리스트에 만든다. */
  create: (body: Patch & { title: string; parentId?: number }, listId?: number) => Promise<unknown>;
};

export const ListCtx = createContext<ListContext | null>(null);
export const useList = () => useContext(ListCtx)!;
