import { AlignLeft, ChevronDown, ChevronRight, CirclePlus, Flag, IdCard, Paperclip, Plus } from 'lucide-react';
import { useState, type CSSProperties, type DragEvent, type ReactNode } from 'react';
import { taskRef, type Patch, type Task } from '../api';
import { BulkBar } from '../BulkBar';
import { useList } from '../context';
import { copyTaskId } from '../clipboard';
import { startTaskDrag } from '../taskDrag';
import { tr, useI18n } from '../i18n';
import { BlockedIcon } from '../Dependencies';
import { InlineCreate } from '../CreateTask';
import { dateTime, localDay, shortDate } from '../dates';
import { AssigneeField, DateField, Menu, MenuItem, PRIORITIES, PriorityField, StatusField, TagField } from '../fields';
import { Avatar, Popover, StatusIcon, StatusPill, TagChip } from '../ui';
import { FieldInput } from '../FieldInput';
import { COLUMNS, columnLabel, fieldColumn, groupTasks, sortTasks, toggle, type Column, type Group } from '../viewSettings';

type Selection = { selected: number[]; toggleSelected: (id: number) => void };

export function ListView() {
  const { tasks, statuses, users, view, setView, space } = useList();
  const { t } = useI18n();
  const label = (c: Column) => c in COLUMNS ? t(`col_${c}`) : columnLabel(c, space.fields);
  const [selected, setSelected] = useState<number[]>([]);
  const all = groupTasks(sortTasks(tasks, view.sortBy), view.groupBy, { statuses, users, priorities: PRIORITIES });
  // 상태별 보기는 비어 있는 상태도 보여 줘서 어느 상태에든 바로 태스크를 추가할 수 있게 한다.
  const groups = view.groupBy === 'status' ? all : all.filter((g) => g.tasks.length);
  const chosen = tasks.filter((t) => selected.includes(t.id));
  const selection = { selected, toggleSelected: (id: number) => setSelected((s) => toggle(s, id)) };
  return (
    <div className="scroll list-view" style={{ '--columns': view.columns.length } as CSSProperties}>
      <div className="list-grid list-head">
        <span>{t('name')}</span>
        {view.columns.map((c) => <span key={c}>{label(c)}</span>)}
        <Popover label={t('addColumn')} className="tool" width={200} button={<Plus size={14} />}>
          {() => (
            <Menu title={t('columns')}>
              {(Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).map((c) => (
                <MenuItem key={c} selected={view.columns.includes(c)} onClick={() => setView({ columns: toggle(view.columns, c) })}>{label(c)}</MenuItem>
              ))}
              {space.fields.map((f) => (
                <MenuItem key={f.id} selected={view.columns.includes(fieldColumn(f.id))} onClick={() => setView({ columns: toggle(view.columns, fieldColumn(f.id)) })}>{f.name}</MenuItem>
              ))}
            </Menu>
          )}
        </Popover>
      </div>
      {groups.map((g) => <GroupSection key={g.key} group={g} {...selection} />)}
      {groups.length === 0 && <p className="page-message">{t('noTasks')}</p>}
      {chosen.length > 0 && <BulkBar tasks={chosen} clear={() => setSelected([])} allIds={groups.flatMap((g) => g.tasks.map((t) => t.id))} select={setSelected} />}
    </div>
  );
}

function GroupSection({ group, ...selection }: { group: Group } & Selection) {
  const { t } = useI18n();
  const { space, canEdit, view, move, update, allTasks } = useList();
  const [open, setOpen] = useState(true);
  const [adding, setAdding] = useState(false);
  const { status, name, tasks: rows } = group;
  const draggable = canEdit && (view.groupBy === 'status' || view.groupBy === 'priority');
  const drop = (afterId: number | null) => ({
    onDragOver: (e: DragEvent) => { e.preventDefault(); e.currentTarget.classList.add('drop'); },
    onDragLeave: (e: DragEvent) => e.currentTarget.classList.remove('drop'),
    onDrop: (e: DragEvent) => {
      e.currentTarget.classList.remove('drop');
      const id = Number(e.dataTransfer.getData('text/plain'));
      if (!id || id === afterId) return;
      // 순서는 상태별로 직접 정렬할 때만 의미가 있다.
      if (status && view.sortBy === 'manual') move(id, status.id, afterId);
      else if (status ? allTasks.find((t) => t.id === id)?.statusId !== status.id : true) update(id, group.patch);
    },
  });
  const head: ReactNode = status ? <StatusPill status={status} statuses={space.statuses} />
    : <>{group.user && <Avatar user={group.user} />}{group.priority && <Flag size={14} color={PRIORITIES[group.priority - 1].color} fill={PRIORITIES[group.priority - 1].color} />}<b>{name}</b></>;
  return (
    <section className="group" aria-label={name}>
      <div className="group-head" {...(draggable && drop(null))}>
        <button className="plain caret" aria-label={`${t('toggleGroup')} ${name}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        {head}
        <span className="count">{rows.length}</span>
      </div>
      {open && (
        <>
          {rows.map((t) => <Row key={t.id} task={t} drop={draggable ? drop(t.id) : undefined} {...selection} />)}
          {adding
            ? <InlineCreate preset={group.patch} close={() => setAdding(false)} />
            : canEdit && <button className="add-row" onClick={() => setAdding(true)}><CirclePlus size={14} /> {t('addTask')}</button>}
        </>
      )}
    </section>
  );
}

function Cell({ column, task, change }: { column: Column; task: Task; change: (patch: Patch) => void }) {
  const { space, lists, statusOf } = useList();
  const props = { className: 'cell', value: task, onChange: change };
  const custom = space.fields.find((f) => fieldColumn(f.id) === column);
  if (custom) return <FieldInput className="cell" field={custom} value={task.fields[custom.id]} onChange={(value) => change({ fields: { [custom.id]: value } })} />;
  switch (column as keyof typeof COLUMNS) {
    case 'list': return <span className="cell ellipsis">{lists.find((l) => l.id === task.listId)?.name}</span>;
    case 'assignee': return <AssigneeField {...props} />;
    case 'dueDate': return <DateField {...props} />;
    case 'startDate': return <DateField {...props} show="startDate" />;
    case 'priority': return <PriorityField {...props} />;
    case 'tags': return <TagField {...props} />;
    case 'status': return <StatusField {...props}><StatusPill status={statusOf(task.statusId)} statuses={space.statuses} /></StatusField>;
    case 'createdAt': return <span className="cell">{shortDate(localDay(new Date(task.createdAt)))}</span>;
  }
}

function Row({ task, drop, ...selection }: { task: Task; drop?: object } & Selection) {
  const { space, allTasks, statusOf, openTask, update, view } = useList();
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const subtasks = allTasks.filter((t) => t.parentId === task.id);
  const change = (patch: Patch) => update(task.id, patch);
  const isSelected = selection.selected.includes(task.id);
  return (
    <>
      <div
        className={`list-grid row ${task.parentId ? 'sub' : ''} ${isSelected ? 'selected' : ''} ${task.archived ? 'archived' : ''}`} data-task={task.title} {...drop}
        draggable={!!drop} onDragStart={(e) => startTaskDrag(e, task, space.id)}
        onClick={() => openTask(task.id)}
      >
        <div className="name">
          {!task.parentId && (
            <input
              type="checkbox" className="select-row" aria-label={`Select ${task.title}`} checked={isSelected}
              onClick={(e) => e.stopPropagation()} onChange={() => selection.toggleSelected(task.id)}
            />
          )}
          {subtasks.length > 0 && (
            <button className="plain caret expand" aria-label={t('toggleSubtasks')} aria-expanded={expanded} onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}>
              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          )}
          <StatusField value={task} onChange={change}><StatusIcon status={statusOf(task.statusId)} statuses={space.statuses} /></StatusField>
          <BlockedIcon task={task} />
          <a
            className={`title${task.statusChange ? ' status-changed' : ''}`} href={`?task=${taskRef(task)}`}
            title={task.statusChange ? `${t('statusChanged')}: ${task.statusChange.from} → ${task.statusChange.to} · ${dateTime(new Date(task.statusChange.createdAt))}` : undefined}
            onClick={(e) => e.preventDefault()}
          >{task.title}</a>
          <button className="tool on-hover copy-id" aria-label={tr('copyId')} title={tr('copyId')} onClick={(e) => { e.stopPropagation(); void copyTaskId(task); }}><IdCard size={14} /></button>
          {task.hasDescription && <AlignLeft size={14} className="muted" />}
          {task.attachmentCount > 0 && <Paperclip size={13} className="muted" />}
          {!view.columns.includes('tags') && space.tags.filter((t) => task.tagIds.includes(t.id)).map((t) => <TagChip key={t.id} tag={t} />)}
        </div>
        {view.columns.map((c) => <Cell key={c} column={c} task={task} change={change} />)}
      </div>
      {expanded && subtasks.map((t) => <Row key={t.id} task={t} {...selection} />)}
    </>
  );
}
