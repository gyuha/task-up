import { matchesText } from './hangul';
import {
  Archive, ArrowUpDown, CircleDashed, Settings2, CalendarDays, ChartGantt, CircleCheck, Layers, List, ListChecks, ListFilter, Plus, SquareChartGantt, SquareKanban, Table2, X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Navigate, NavLink, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type TaskDetail, useSend, useSpaces, useTaskMutations, useTasks, useUsers, type User } from './api';
import { ListCtx } from './context';
import { CreateTaskDialog } from './CreateTask';
import { ConflictDialog } from './ConflictDialog';
import { FieldEditor } from './FieldEditor';
import { Menu, MenuItem } from './fields';
import { FilterPanel } from './FilterPanel';
import { useI18n } from './i18n';
import { usePlace } from './live';
import { Viewers } from './Presence';
import { TaskModal } from './TaskModal';
import { StatusEditor } from './StatusEditor';
import { Avatar, Popover } from './ui';
import { COLUMNS, fieldColumn, GROUPS, isActive, matches, NO_FILTERS, SORTS, useViewSettings, type GroupBy, type SortBy } from './viewSettings';
import { BoardView } from './views/BoardView';
import { CalendarView } from './views/CalendarView';
import { GanttView } from './views/GanttView';
import { ListView } from './views/ListView';
import { TableView } from './views/TableView';
import { TimelineView } from './views/TimelineView';

const VIEWS = {
  list: { label: 'List', icon: List, color: '#838383', component: ListView },
  board: { label: 'Board', icon: SquareKanban, color: '#3e63dd', component: BoardView },
  table: { label: 'Table', icon: Table2, color: '#30915b', component: TableView },
  calendar: { label: 'Calendar', icon: CalendarDays, color: '#f76b15', component: CalendarView },
  gantt: { label: 'Gantt', icon: ChartGantt, color: '#e5484d', component: GanttView },
  timeline: { label: 'Timeline', icon: SquareChartGantt, color: '#f76b15', component: TimelineView },
};

/** 주소의 리스트는 5자리 코드다(예전 숫자 id 주소도 열린다). */
export function ListPage({ me }: { me: User }) {
  const { listId: key } = useParams();
  const spaces = useSpaces();
  if (!spaces.data) return null;
  const list = spaces.data.flatMap((s) => s.lists).find((l) => l.code === key || String(l.id) === key);
  if (!list) return <Navigate to="/" replace />;
  return <ListContent key={list.id} me={me} listId={list.id} />;
}

function ListContent({ me, listId }: { me: User; listId: number }) {
  const { t } = useI18n();
  const sortLabel = (k: SortBy) => k === 'manual' ? t('sort_manual') : k === 'title' ? t('name') : t(`col_${k}`);
  const { view } = useParams();
  const [params, setParams] = useSearchParams();
  const spaces = useSpaces();
  const users = useUsers();
  const tasks = useTasks(listId);
  const client = useQueryClient();
  const taskParam = params.get('task');
  const opened = useRef<{ param: string | null; id: number | null }>({ param: null, id: null });
  // 이 리스트에 없는 태스크의 코드(다른 리스트에서 연 주소)만 서버에 묻는다.
  const byCode = useQuery({
    queryKey: ['task-by-code', taskParam],
    queryFn: () => api<TaskDetail>('GET', `tasks/${taskParam}`),
    enabled: Boolean(taskParam) && !/^\d+$/.test(taskParam!) && opened.current.param !== taskParam && !tasks.data?.some((t) => t.code === taskParam),
  });
  const send = useSend();
  const { update, move, conflict, clearConflict } = useTaskMutations(listId);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [viewSettings, setView] = useViewSettings(listId);
  const [showClosed, setShowClosed] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editingStatuses, setEditingStatuses] = useState(false);
  const [editingFields, setEditingFields] = useState(false);

  usePlace('listId', listId);

  const active = VIEWS[view as keyof typeof VIEWS];
  const space = spaces.data?.find((s) => s.lists.some((l) => l.id === listId));
  const list = space?.lists.find((l) => l.id === listId);
  if (!active || (spaces.data && !spaces.isFetching && !list) || (tasks.error instanceof ApiError && tasks.error.status === 404)) return <Navigate to="/" replace />;
  if (!space || !list || !users.data || !tasks.data) return null;

  // 지워진 필드의 열은 건너뛴다.
  const settings = { ...viewSettings, columns: viewSettings.columns.filter((c) => c in COLUMNS || space.fields.some((f) => fieldColumn(f.id) === c)) };
  const statusOf = (id: number) => space.statuses.find((s) => s.id === id) ?? space.statuses[0]; // 방금 지워진 상태일 수 있다.
  const statuses = space.statuses.filter((s) => showClosed || s.type !== 'closed');
  const query = (params.get('q') ?? '').trim().toLowerCase();
  const shown = tasks.data.filter((t) => showArchived || !t.archived);
  const visible = shown.filter((t) =>
    t.parentId === null && statuses.some((s) => s.id === t.statusId)
    && matchesText(t.title, query)
    && matches(t, filters));

  /** 주소에는 태스크의 5자리 코드를 쓴다. 이 리스트에 없는 태스크(멘션·종속 등)는 코드를 서버에서 읽어 온다. */
  const setTask = (id: number | null) => {
    const put = (code: string | null) => setParams((p) => { code === null ? p.delete('task') : p.set('task', code); return p; });
    if (id === null) return put(null);
    const known = tasks.data.find((t) => t.id === id)?.code ?? client.getQueryData<TaskDetail>(['task', id])?.code;
    if (known) return put(known);
    void api<TaskDetail>('GET', `tasks/${id}`).then((t) => put(t.code), () => {});
  };
  const filterCount = filters.rules.filter(isActive).length;
  const isMine = (r: (typeof filters.rules)[number]) => r.field === 'assignee' && r.op === 'is' && r.values.length === 1 && r.values[0] === me.id;
  const onlyMe = filters.rules.some(isMine);
  // 한 번 찾은 id는 주소가 그대로인 동안 붙들어, 태스크가 지워져도 "없어졌다" 안내가 남게 한다.
  const found = taskParam ? (/^\d+$/.test(taskParam) ? Number(taskParam) : tasks.data.find((t) => t.code === taskParam)?.id ?? byCode.data?.id ?? null) : null;
  if (found !== null) opened.current = { param: taskParam, id: found };
  const openId = opened.current.param === taskParam ? opened.current.id : null;
  const View = active.component;

  return (
    <ListCtx.Provider
      value={{
        space, list, me, users: users.data, tasks: visible, allTasks: shown, statuses, statusOf, update, move, view: settings, setView,
        openTask: setTask,
        create: (body) => send.mutateAsync(['POST', `lists/${listId}/tasks`, body]),
      }}
    >
      <div className="crumbs">
        <span className="space-badge small" style={{ background: space.color }}>{space.name[0].toUpperCase()}</span>
        <span className="muted">{space.name}</span><span className="muted">/</span>
        <ListChecks size={15} /><b>{list.name}</b>
        <span className="grow" /><Viewers />
      </div>
      <nav className="tabs" aria-label="Views">
        {Object.entries(VIEWS).map(([key, { icon: Icon, color }]) => (
          <NavLink key={key} to={{ pathname: `/l/${list.code}/${key}`, search: query && `?q=${encodeURIComponent(query)}` }} className={key === view ? 'tab on' : 'tab'}>
            <span className="tab-icon" style={{ background: color }}><Icon size={10} strokeWidth={3} /></span>{t(`view_${key}`)}
          </NavLink>
        ))}
      </nav>
      <div className="toolbar">
        <div id="view-tools" className="view-tools">
          {view === 'board' && <span className="group-pill" title={t('groupedByStatus')}><Layers size={14} /> {t('col_status')}</span>}
          {view === 'list' && (
            <>
              <Popover label={t('groupBy')} className="group-pill" width={180} button={<><Layers size={14} /> {t(`col_${viewSettings.groupBy}`)}</>}>
                {(close) => (
                  <Menu title={t('groupBy')}>
                    {(Object.keys(GROUPS) as GroupBy[]).map((key) => (
                      <MenuItem key={key} selected={key === viewSettings.groupBy} onClick={() => { setView({ groupBy: key }); close(); }}>{t(`col_${key}`)}</MenuItem>
                    ))}
                  </Menu>
                )}
              </Popover>
              <Popover label={t('sortBy')} className={`text-tool ${viewSettings.sortBy === 'manual' ? '' : 'on'}`} width={180} button={<><ArrowUpDown size={13} /> {viewSettings.sortBy === 'manual' ? t('sort') : sortLabel(viewSettings.sortBy)}</>}>
                {(close) => (
                  <Menu title={t('sortBy')}>
                    {(Object.keys(SORTS) as SortBy[]).map((key) => (
                      <MenuItem key={key} selected={key === viewSettings.sortBy} onClick={() => { setView({ sortBy: key }); close(); }}>{sortLabel(key)}</MenuItem>
                    ))}
                  </Menu>
                )}
              </Popover>
            </>
          )}
        </div>
        <Popover
          label={t('filters')} width={380} className={`tool ${filterCount ? 'on' : ''}`}
          button={<><ListFilter size={15} />{filterCount > 0 && filterCount}</>}
        >
          {() => <FilterPanel filters={filters} setFilters={setFilters} />}
        </Popover>
        <button className={`tool ${showClosed ? 'on' : ''}`} aria-pressed={showClosed} aria-label={t('showClosed')} title={t('showClosed')} onClick={() => setShowClosed(!showClosed)}>
          <CircleCheck size={15} />{showClosed && <X size={12} />}
        </button>
        <button className={`tool ${showArchived ? 'on' : ''}`} aria-pressed={showArchived} aria-label={t('showArchived')} title={t('showArchived')} onClick={() => setShowArchived(!showArchived)}>
          <Archive size={15} />{showArchived && <X size={12} />}
        </button>
        <button
          className={`tool ${onlyMe ? 'on' : ''}`} aria-pressed={onlyMe} aria-label={t('assignedToMe')} title={t('assignedToMe')}
          onClick={() => setFilters((f) => ({
            ...f, rules: onlyMe ? f.rules.filter((r) => !isMine(r)) : [...f.rules, { field: 'assignee', op: 'is', values: [me.id] }],
          }))}
        >
          <Avatar user={me} size={16} />
        </button>
        <button className="tool" aria-label={t('editStatuses')} title={t('editStatuses')} onClick={() => setEditingStatuses(true)}><CircleDashed size={15} /></button>
        <button className="tool" aria-label={t('editFields')} title={t('editFields')} onClick={() => setEditingFields(true)}><Settings2 size={15} /></button>
        <span className="divider" />
        <button className="btn primary new-task" onClick={() => setCreating(true)}><Plus size={15} /> {t('task')}</button>
      </div>
      <div className="view"><View /></div>
      {editingFields && <FieldEditor spaceId={space.id} close={() => setEditingFields(false)} />}
      {editingStatuses && <StatusEditor spaceId={space.id} close={() => setEditingStatuses(false)} />}
      {creating && <CreateTaskDialog close={() => setCreating(false)} />}
      {openId && <TaskModal key={openId} id={openId} hold={conflict !== null} close={() => setTask(null)} />}
      {conflict && <ConflictDialog key={conflict.theirs} conflict={conflict} close={clearConflict} />}
    </ListCtx.Provider>
  );
}
