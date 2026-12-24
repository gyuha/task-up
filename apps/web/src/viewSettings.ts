import { useState } from 'react';
import type { CustomField, Patch, Status, Task, User } from './api';
import { tr } from './i18n';
import { addDays, dueLabel, today, weekday } from './dates';

export const GROUPS = { status: 'Status', assignee: 'Assignee', priority: 'Priority', dueDate: 'Due date' };
export const SORTS = { manual: 'Manual', title: 'Name', dueDate: 'Due date', priority: 'Priority', createdAt: 'Date created' };
export const COLUMNS = { list: 'List', assignee: 'Assignee', dueDate: 'Due date', priority: 'Priority', status: 'Status', startDate: 'Start date', tags: 'Tags', createdAt: 'Date created' };
export type GroupBy = keyof typeof GROUPS;
export type SortBy = keyof typeof SORTS;
/** 기본 열이거나, 사용자 필드(`field:<id>`) */
export type Column = keyof typeof COLUMNS | `field:${number}`;
export const fieldColumn = (id: number): Column => `field:${id}`;
export const columnLabel = (column: Column, fields: CustomField[]) =>
  column in COLUMNS ? COLUMNS[column as keyof typeof COLUMNS] : fields.find((f) => fieldColumn(f.id) === column)?.name ?? ''; 

/** Timeline의 기간별 하루 너비(px). 넓은 것부터 둔다. */
export const TIME_FRAMES = { days7: 164, days14: 82, days: 50, weeks: 26, months: 12 };
export type TimeFrame = keyof typeof TIME_FRAMES;

/** collapsed는 Board에서 접어 둔 상태의 id */
type Settings = { groupBy: GroupBy; sortBy: SortBy; columns: Column[]; collapsed: number[]; timeFrame: TimeFrame };
const DEFAULTS: Settings = { groupBy: 'status', sortBy: 'manual', columns: ['assignee', 'dueDate', 'priority'], collapsed: [], timeFrame: 'days' };

/** 리스트별 보기 설정. 이 브라우저에만 저장한다. */
export function useViewSettings(id: number | string, defaults: Partial<Settings> = {}) {
  const key = `taskup:view:${id}`;
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULTS, ...defaults, ...JSON.parse(localStorage.getItem(key) ?? '{}') }));
  const change = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    localStorage.setItem(key, JSON.stringify(next));
    setSettings(next);
  };
  return [settings, change] as const;
}

/** 값이 없는 항목은 항상 뒤로 보낸다. */
export function sortTasks(tasks: Task[], by: SortBy) {
  if (by === 'manual') return tasks;
  return tasks.toSorted((a, b) => {
    const [x, y] = [a[by], b[by]];
    if (x === y) return a.id - b.id;
    if (x === null) return 1;
    if (y === null) return -1;
    return typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string);
  });
}

/** patch는 이 묶음에서 새 태스크를 만들거나 이 묶음으로 끌어 놓을 때 적용할 값이다. */
export type Group = { key: string; name: string; tasks: Task[]; patch: Patch; status?: Status; user?: User; priority?: number };

export function groupTasks(tasks: Task[], by: GroupBy, { statuses, users, priorities }: {
  statuses: Status[]; users: User[]; priorities: { value: number; label: string }[];
}): Group[] {
  const now = today();
  switch (by) {
    case 'status':
      return statuses.map((s) => ({ key: `s${s.id}`, name: s.name, status: s, patch: { statusId: s.id }, tasks: tasks.filter((t) => t.statusId === s.id) }));
    case 'assignee':
      return [
        ...users.map((u) => ({ key: `u${u.id}`, name: u.name, user: u, patch: { assigneeIds: [u.id] }, tasks: tasks.filter((t) => t.assigneeIds.includes(u.id)) })),
        { key: 'u0', name: 'Unassigned', patch: {}, tasks: tasks.filter((t) => !t.assigneeIds.length) },
      ];
    case 'priority':
      return [
        ...priorities.map((p) => ({ key: `p${p.value}`, name: p.label, priority: p.value, patch: { priority: p.value }, tasks: tasks.filter((t) => t.priority === p.value) })),
        { key: 'p0', name: 'No priority', patch: { priority: null }, tasks: tasks.filter((t) => !t.priority) },
      ];
    case 'dueDate': {
      const dated = tasks.filter((t) => t.dueDate).map((t) => t.dueDate!);
      const days = [...new Set(dated.filter((d) => d >= now))].sort();
      return [
        { key: 'd-', name: tr('overdue'), patch: {}, tasks: tasks.filter((t) => t.dueDate && t.dueDate < now) },
        ...days.map((d) => ({ key: `d${d}`, name: dueLabel(d), patch: { dueDate: d }, tasks: tasks.filter((t) => t.dueDate === d) })),
        { key: 'd0', name: tr('noDueDate'), patch: {}, tasks: tasks.filter((t) => !t.dueDate) },
      ];
    }
  }
}

export const FILTER_FIELDS = { status: 'Status', assignee: 'Assignee', priority: 'Priority', tag: 'Tag', dueDate: 'Due date' };
export type FilterField = keyof typeof FILTER_FIELDS;
export const FILTER_OPS = { is: 'is', isNot: 'is not', isSet: 'is set', isNotSet: 'is not set' };
export type FilterOp = keyof typeof FILTER_OPS;
export const DUE_RANGES = ['Overdue', 'Today', 'This week', 'Next 7 days'];
export type Rule = { field: FilterField; op: FilterOp; values: number[] };
export type Filters = { match: 'all' | 'any'; rules: Rule[] };
export const NO_FILTERS: Filters = { match: 'all', rules: [] };

/** 값을 아직 고르지 않은 조건은 걸러 내지 않는다. */
export const isActive = (r: Rule) => r.op === 'isSet' || r.op === 'isNotSet' || r.values.length > 0;

function valuesOf(task: Task, field: FilterField): number[] {
  switch (field) {
    case 'status': return [task.statusId];
    case 'assignee': return task.assigneeIds;
    case 'priority': return task.priority ? [task.priority] : [];
    case 'tag': return task.tagIds;
    case 'dueDate': {
      const [due, now] = [task.dueDate, today()];
      if (!due) return [];
      const sunday = addDays(now, -weekday(now));
      const hits = [due < now, due === now, due >= sunday && due <= addDays(sunday, 6), due >= now && due <= addDays(now, 7)];
      return hits.flatMap((hit, i) => (hit ? [i] : []));
    }
  }
}

export function matches(task: Task, { match, rules }: Filters) {
  const test = ({ field, op, values }: Rule) => {
    if (op === 'isSet' || op === 'isNotSet') {
      const set = field === 'dueDate' ? task.dueDate !== null : valuesOf(task, field).length > 0;
      return set === (op === 'isSet');
    }
    return values.some((v) => valuesOf(task, field).includes(v)) === (op === 'is');
  };
  const active = rules.filter(isActive);
  return !active.length || (match === 'all' ? active.every(test) : active.some(test));
}

export const toggle = <T,>(items: T[], item: T) => (items.includes(item) ? items.filter((x) => x !== item) : [...items, item]);
