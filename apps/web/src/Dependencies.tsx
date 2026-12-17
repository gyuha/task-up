import { CircleMinus, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useSearch, useSend, useSpaces, type Task, type TaskDetail, type TaskLink } from './api';
import { useList } from './context';
import { Menu, MenuItem } from './fields';
import { Popover, StatusIcon } from './ui';

export const BlockedIcon = ({ task }: { task: Task }) =>
  task.blocked ? <span className="blocked" role="img" aria-label="Blocked" title="Waiting on an unfinished task"><CircleMinus size={14} /></span> : null;

function LinkStatus({ link }: { link: TaskLink }) {
  const statuses = useSpaces().data?.find((s) => s.lists.some((l) => l.id === link.listId))?.statuses;
  const status = statuses?.find((s) => s.id === link.statusId);
  return status ? <StatusIcon status={status} statuses={statuses!} /> : null;
}

function TaskPicker({ label, exclude, pick }: { label: string; exclude: number[]; pick: (id: number) => void }) {
  return (
    <Popover label={label} className="dependency-add" width={320} button={<><Plus size={15} /> Add task</>}>
      {(close) => <TaskSearch exclude={exclude} pick={(id) => { pick(id); close(); }} />}
    </Popover>
  );
}

function TaskSearch({ exclude, pick }: { exclude: number[]; pick: (id: number) => void }) {
  const [query, setQuery] = useState('');
  const lists = useSpaces().data?.flatMap((s) => s.lists) ?? [];
  const found = useSearch(query.trim()).data?.filter((t) => !exclude.includes(t.id));
  return (
    <Menu title="Tasks">
      <input className="input" autoFocus aria-label="Find a task" placeholder="Search all lists..." value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="task-results">
        {found?.map((t) => (
          <MenuItem key={t.id} onClick={() => pick(t.id)}>
            <LinkStatus link={t} /><span className="grow ellipsis">{t.title}</span><span className="muted">{lists.find((l) => l.id === t.listId)?.name}</span>
          </MenuItem>
        ))}
        {found?.length === 0 && <p className="muted">No matching tasks.</p>}
      </div>
    </Menu>
  );
}

export function Dependencies({ task }: { task: TaskDetail }) {
  const { openTask } = useList();
  const send = useSend();
  const add = (from: number, on: number) => send.mutate(['POST', `tasks/${from}/dependencies`, { dependsOnId: on }]);
  const remove = (from: number, on: number) => send.mutate(['DELETE', `tasks/${from}/dependencies/${on}`]);
  const exclude = [task.id, ...task.waitingOn.map((t) => t.id), ...task.blocking.map((t) => t.id)];
  const group = (label: string, links: TaskLink[], pick: (id: number) => void, unlink: (id: number) => void) => (
    <section className="dependency-group" aria-label={label}>
      <h4>{label}</h4>
      {links.map((t) => (
        <div key={t.id} className="line" onClick={() => openTask(t.id)}>
          <LinkStatus link={t} /><span className="grow ellipsis">{t.title}</span>
          <button className="tool on-hover" aria-label={`Unlink ${t.title}`} onClick={(e) => { e.stopPropagation(); unlink(t.id); }}><X size={14} /></button>
        </div>
      ))}
      <TaskPicker label={`Add ${label.toLowerCase()} task`} exclude={exclude} pick={pick} />
    </section>
  );
  return (
    <section className="detail-section" aria-label="Dependencies">
      <h3>Dependencies</h3>
      {group('Waiting on', task.waitingOn, (id) => add(task.id, id), (id) => remove(task.id, id))}
      {group('Blocking', task.blocking, (id) => add(id, task.id), (id) => remove(id, task.id))}
    </section>
  );
}
