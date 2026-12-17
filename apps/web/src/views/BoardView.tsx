import { AlignLeft, Calendar, CircleUserRound, Flag, Paperclip, Plus, Tag } from 'lucide-react';
import { useState } from 'react';
import type { Status, Task } from '../api';
import { useList } from '../context';
import { BlockedIcon } from '../Dependencies';
import { InlineCreate } from '../CreateTask';
import { fieldSummary } from '../FieldInput';
import { AssigneeField, DateField, PriorityField, TagField } from '../fields';
import { StatusPill } from '../ui';

export function BoardView() {
  const { statuses } = useList();
  return <div className="scroll board">{statuses.map((s) => <Column key={s.id} status={s} />)}</div>;
}

function Column({ status }: { status: Status }) {
  const { tasks, space, move } = useList();
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState(false);
  const cards = tasks.filter((t) => t.statusId === status.id);

  const drop = (e: React.DragEvent<HTMLElement>) => {
    setOver(false);
    const id = Number(e.dataTransfer.getData('text/plain'));
    if (!id) return;
    const above = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-id]')]
      .filter((el) => Number(el.dataset.id) !== id)
      .filter((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 < e.clientY; });
    move(id, status.id, above.length ? Number(above.at(-1)!.dataset.id) : null);
  };
  return (
    <section
      className={`column ${over ? 'over' : ''}`} aria-label={status.name}
      style={{ background: `color-mix(in srgb, ${status.color} 5%, #fff)` }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={drop}
    >
      <header><StatusPill status={status} statuses={space.statuses} /><span className="count" style={{ color: status.color }}>{cards.length}</span></header>
      <div className="cards">
        {cards.map((t) => <Card key={t.id} task={t} />)}
        {adding
          ? <InlineCreate card preset={{ statusId: status.id }} close={() => setAdding(false)} />
          : <button className="add-card" style={{ color: status.color }} onClick={() => setAdding(true)}><Plus size={15} /> Add Task</button>}
      </div>
    </section>
  );
}

function Card({ task }: { task: Task }) {
  const { openTask, update, space } = useList();
  const summaries = space.fields.flatMap((f) => fieldSummary(f, task.fields[f.id]) ?? []);
  const change = (patch: object) => update(task.id, patch);
  return (
    <article
      className={`card ${task.archived ? 'archived' : ''}`} data-id={task.id} data-task={task.title} draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', String(task.id))} onClick={() => openTask(task.id)}
    >
      {task.coverId && <img src={`/api/attachments/${task.coverId}`} alt="" draggable={false} />}
      <div className="card-title"><BlockedIcon task={task} />{task.title}</div>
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
