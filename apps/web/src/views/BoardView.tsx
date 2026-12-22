import { AlignLeft, Archive, Calendar, CheckCheck, ChevronLeft, CircleDashed, CircleUserRound, Ellipsis, Flag, IdCard, PanelLeftClose, Paperclip, Pencil, Plus, Tag, X } from 'lucide-react';
import { useState, type PointerEvent } from 'react';
import { useSend, type Status, type Task } from '../api';
import { BulkBar } from '../BulkBar';
import { useList } from '../context';
import { copyTaskId } from '../clipboard';
import { startTaskDrag } from '../taskDrag';
import { tr, trf, useI18n } from '../i18n';
import { BlockedIcon } from '../Dependencies';
import { InlineCreate } from '../CreateTask';
import { fieldSummary } from '../FieldInput';
import { AssigneeField, DateField, Menu, MenuItem, PriorityField, TagField } from '../fields';
import { StatusEditor } from '../StatusEditor';
import { NameDialog, Popover, StatusIcon, StatusPill } from '../ui';

type Selection = { selected: number[]; toggle: (id: number) => void; add: (ids: number[]) => void; remove: (ids: number[]) => void };

export function BoardView() {
  const { statuses, tasks } = useList();
  const [selected, setSelected] = useState<number[]>([]);
  const selection: Selection = {
    selected,
    toggle: (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])),
    add: (ids) => setSelected((s) => [...new Set([...s, ...ids])]),
    remove: (ids) => setSelected((s) => s.filter((id) => !ids.includes(id))),
  };
  const chosen = tasks.filter((t) => selected.includes(t.id));
  return (
    <div className={`scroll board ${chosen.length ? 'selecting' : ''}`} onPointerDown={pan}>
      {statuses.map((s) => <Column key={s.id} status={s} {...selection} />)}
      {chosen.length > 0 && <BulkBar tasks={chosen} clear={() => setSelected([])} />}
    </div>
  );
}

/** 카드나 버튼이 아닌 빈 곳을 끌면 보드가 따라 움직인다. */
function pan(e: PointerEvent<HTMLElement>) {
  if (e.button !== 0 || !e.currentTarget.contains(e.target as Node) || (e.target as Element).closest('.card, .bulk-bar, button, input, textarea, a, select')) return;
  const board = e.currentTarget;
  const from = { x: e.clientX + board.scrollLeft, y: e.clientY + board.scrollTop };
  const move = (m: globalThis.PointerEvent) => {
    board.scrollLeft = from.x - m.clientX;
    board.scrollTop = from.y - m.clientY;
  };
  const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}

function Column({ status, ...selection }: { status: Status } & Selection) {
  const { tasks, space, canEdit, move, view, setView, update } = useList();
  const { t: tt } = useI18n();
  const send = useSend();
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState(false);
  const [dialog, setDialog] = useState<'rename' | 'statuses' | null>(null);
  const cards = tasks.filter((t) => t.statusId === status.id);
  const collapsed = view.collapsed.includes(status.id);
  const setCollapsed = (on: boolean) => setView({ collapsed: on ? [...view.collapsed, status.id] : view.collapsed.filter((id) => id !== status.id) });

  const drop = (e: React.DragEvent<HTMLElement>) => {
    setOver(false);
    const id = Number(e.dataTransfer.getData('text/plain'));
    if (!id) return;
    const above = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-id]')]
      .filter((el) => Number(el.dataset.id) !== id)
      .filter((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 < e.clientY; });
    move(id, status.id, above.length ? Number(above.at(-1)!.dataset.id) : null);
  };
  const handlers = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: (e: React.DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); },
    onDrop: drop,
  };
  const style = { background: `color-mix(in srgb, ${status.color} 5%, #fff)` };
  if (collapsed) {
    return (
      <section className={`column collapsed ${over ? 'over' : ''}`} aria-label={status.name} style={style} {...handlers}>
        <button className="expand" aria-label={`Expand ${status.name}`} title="Expand" onClick={() => setCollapsed(false)}>
          <StatusIcon status={status} statuses={space.statuses} color={status.color} />
          <span className="vertical" style={{ background: status.color }}>{status.name}</span>
          <span className="count" style={{ color: status.color }}>{cards.length}</span>
        </button>
      </section>
    );
  }
  const ids = cards.map((t) => t.id);
  const allSelected = ids.length > 0 && ids.every((id) => selection.selected.includes(id));
  const archiveAll = () => { for (const t of cards) if (!t.archived) update(t.id, { archived: true }); };
  return (
    <section className={`column ${over ? 'over' : ''}`} aria-label={status.name} style={style} {...handlers}>
      <header>
        <StatusPill status={status} statuses={space.statuses} /><span className="count" style={{ color: status.color }}>{cards.length}</span>
        <span className="grow" />
        <button className="tool" aria-label={`Collapse ${status.name}`} title="Collapse group" onClick={() => setCollapsed(true)}><ChevronLeft size={16} /></button>
        <Popover label={`Group options: ${status.name}`} className="tool" width={260} button={<Ellipsis size={16} />}>
          {(close) => (
            <Menu title="Group options">
              <MenuItem onClick={() => { close(); setCollapsed(true); }}><PanelLeftClose size={15} /> Collapse group</MenuItem>
              <MenuItem onClick={() => { close(); archiveAll(); }}><Archive size={15} /> Archive all in this group</MenuItem>
              {allSelected
                ? <MenuItem onClick={() => { close(); selection.remove(ids); }}><X size={15} /> Deselect all</MenuItem>
                : <MenuItem onClick={() => { close(); selection.add(ids); }}><CheckCheck size={15} /> Select all</MenuItem>}
              <MenuItem onClick={() => { close(); setDialog('rename'); }}><Pencil size={15} /> Rename</MenuItem>
              <MenuItem onClick={() => { close(); setDialog('statuses'); }}><CircleDashed size={15} /> Edit statuses</MenuItem>
            </Menu>
          )}
        </Popover>
        {canEdit && <button className="tool" aria-label={trf('addTaskTo', status.name)} title={tt('addTask')} onClick={() => setAdding(true)}><Plus size={16} /></button>}
      </header>
      <div className="cards">
        {cards.map((t) => <Card key={t.id} task={t} {...selection} />)}
        {adding
          ? <InlineCreate card preset={{ statusId: status.id }} close={() => setAdding(false)} />
          : canEdit && <button className="add-card" style={{ color: status.color }} onClick={() => setAdding(true)}><Plus size={15} /> {tt('addTask')}</button>}
      </div>
      {dialog === 'rename' && (
        <NameDialog title="Rename status" initial={status.name} close={() => setDialog(null)} submit={(name) => send.mutate(['PATCH', `statuses/${status.id}`, { name }])} />
      )}
      {dialog === 'statuses' && <StatusEditor spaceId={space.id} close={() => setDialog(null)} />}
    </section>
  );
}

function Card({ task, selected, toggle }: { task: Task } & Selection) {
  const { openTask, update, space } = useList();
  const summaries = space.fields.flatMap((f) => fieldSummary(f, task.fields[f.id]) ?? []);
  const change = (patch: object) => update(task.id, patch);
  return (
    <article
      className={`card ${task.archived ? 'archived' : ''} ${selected.includes(task.id) ? 'selected' : ''}`} data-id={task.id} data-task={task.title} draggable
      onDragStart={(e) => startTaskDrag(e, task, space.id)} onClick={() => openTask(task.id)}
    >
      <input
        type="checkbox" className="select-card" aria-label={`Select ${task.title}`} checked={selected.includes(task.id)}
        onClick={(e) => e.stopPropagation()} onChange={() => toggle(task.id)}
      />
      {task.coverId && <img src={`/api/attachments/${task.coverId}`} alt="" draggable={false} />}
      <div className="card-title"><BlockedIcon task={task} />{task.title}<button className="tool on-hover copy-id" aria-label={tr('copyId')} title={tr('copyId')} onClick={(e) => { e.stopPropagation(); void copyTaskId(task); }}><IdCard size={13} /></button></div>
      {(task.hasDescription || task.attachmentCount > 0) && (
        <div className="card-meta muted">
          {task.hasDescription && <AlignLeft size={14} />}
          {task.attachmentCount > 0 && <><Paperclip size={13} /> {task.attachmentCount}</>}
        </div>
      )}
      {summaries.length > 0 && <div className="card-custom">{summaries.map((text) => <span key={text} className="chip">{text}</span>)}</div>}
      <div className="card-fields">
        <AssigneeField className="plain" value={task} onChange={change} empty={<CircleUserRound size={15} />} />
        <DateField className="chip" value={task} onChange={change} empty={<Calendar size={14} />} />
        <PriorityField className="chip" value={task} onChange={change} empty={<Flag size={14} />} />
        <TagField className="chip" value={task} onChange={change} empty={<Tag size={14} />} />
      </div>
    </article>
  );
}
