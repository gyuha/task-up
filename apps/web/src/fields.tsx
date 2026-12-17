import { matchesText } from './hangul';
import { CalendarDays, CalendarPlus, Check, ChevronDown, ChevronUp, Flag, Plus, Tag as TagIcon, UserRoundPlus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSend, type Patch, type TaskFields } from './api';
import { useList } from './context';
import {
  addDays, addMonths, dayOfMonth, diffDays, dueLabel, monthGrid, monthLabel, monthStart, shortDate, today,
  weekday, weekdayShort,
} from './dates';
import { Avatar, Popover, StatusIcon, TagChip } from './ui';

export const PRIORITIES = [
  { value: 1, label: 'Urgent', color: '#b9332c' },
  { value: 2, label: 'High', color: '#e5a62b' },
  { value: 3, label: 'Normal', color: '#2463bc' },
  { value: 4, label: 'Low', color: '#a3a3a3' },
];
export const isOverdue = (dueDate: string | null) => dueDate !== null && dueDate < today();

type FieldProps<K extends keyof TaskFields> = {
  value: Pick<TaskFields, K>;
  onChange: (patch: Patch) => void;
  className?: string;
};

export function StatusField({ value, onChange, className, children }: FieldProps<'statusId'> & { children: ReactNode }) {
  const { space } = useList();
  return (
    <Popover label="Change status" className={className} button={children} width={212}>
      {(close) => (
        <Menu title="Statuses">
          {space.statuses.map((s) => (
            <MenuItem key={s.id} selected={s.id === value.statusId} onClick={() => { onChange({ statusId: s.id }); close(); }}>
              <StatusIcon status={s} statuses={space.statuses} /> {s.name}
            </MenuItem>
          ))}
        </Menu>
      )}
    </Popover>
  );
}

export function PriorityField({ value, onChange, className, empty }: FieldProps<'priority'> & { empty?: ReactNode }) {
  const current = PRIORITIES.find((p) => p.value === value.priority);
  return (
    <Popover
      label="Set priority" className={className} width={212}
      button={current
        ? <><Flag size={14} color={current.color} fill={current.color} /> {current.label}</>
        : empty ?? <Flag size={14} />}
    >
      {(close) => {
        const pick = (priority: number | null) => { onChange({ priority }); close(); };
        return (
          <Menu title="Priority">
            {PRIORITIES.map((p) => (
              <MenuItem key={p.value} selected={p.value === value.priority} onClick={() => pick(p.value)}>
                <Flag size={14} color={p.color} fill={p.color} /> {p.label}
              </MenuItem>
            ))}
            {current && <MenuItem onClick={() => pick(null)}><X size={14} /> Clear</MenuItem>}
          </Menu>
        );
      }}
    </Popover>
  );
}

export function AssigneeField({ value, onChange, className, empty, names }: FieldProps<'assigneeIds'> & {
  empty?: ReactNode; names?: boolean;
}) {
  const { users, me } = useList();
  const assigned = users.filter((u) => value.assigneeIds.includes(u.id));
  return (
    <Popover
      label="Set assignees" className={className} width={260}
      button={assigned.length
        ? <><span className="avatars">{assigned.map((u) => <Avatar key={u.id} user={u} />)}</span>
            {names && <span className="ellipsis">{assigned.map((u) => (assigned.length > 1 ? u.name.split(' ')[0] : u.name)).join(', ')}</span>}</>
        : empty ?? <UserRoundPlus size={15} />}
    >
      {() => (
        <Menu title="People">
          {users.map((u) => {
            const on = value.assigneeIds.includes(u.id);
            return (
              <MenuItem
                key={u.id} selected={on}
                onClick={() => onChange({ assigneeIds: on ? value.assigneeIds.filter((id) => id !== u.id) : [...value.assigneeIds, u.id] })}
              >
                <Avatar user={u} /> {u.id === me.id ? 'Me' : u.name}
              </MenuItem>
            );
          })}
        </Menu>
      )}
    </Popover>
  );
}

const TAG_COLORS = ['#fff152', '#ddf3e4', '#e8e8e8', '#fbd8e7', '#d9e2fc', '#ffd3a4', '#d9f3ee', '#f3d9f4'];

export function TagField({ value, onChange, className, empty }: FieldProps<'tagIds'> & { empty?: ReactNode }) {
  const { space } = useList();
  const send = useSend();
  const [name, setName] = useState('');
  const selected = space.tags.filter((t) => value.tagIds.includes(t.id));
  const shown = space.tags.filter((t) => matchesText(t.name, name));
  const canCreate = name.trim() !== '' && !space.tags.some((t) => t.name === name.trim());
  const create = async () => {
    const tag = await send.mutateAsync(['POST', `spaces/${space.id}/tags`, {
      name: name.trim(), color: TAG_COLORS[space.tags.length % TAG_COLORS.length],
    }]);
    onChange({ tagIds: [...value.tagIds, tag.id] });
    setName('');
  };
  return (
    <Popover
      label="Set tags" className={className} width={240}
      button={selected.length ? selected.map((t) => <TagChip key={t.id} tag={t} />) : empty ?? <TagIcon size={14} />}
    >
      {() => (
        <Menu title="Tags">
          <form onSubmit={(e) => { e.preventDefault(); if (canCreate && !send.isPending) void create().catch(() => {}); }}>
            <input className="input" autoFocus placeholder="Search or create tag..." maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            {canCreate && <button className="menu-item"><Plus size={14} /> Create “{name.trim()}”</button>}
          </form>
          {shown.map((t) => {
            const on = value.tagIds.includes(t.id);
            return (
              <MenuItem key={t.id} selected={on} onClick={() => onChange({ tagIds: on ? value.tagIds.filter((id) => id !== t.id) : [...value.tagIds, t.id] })}>
                <TagChip tag={t} />
              </MenuItem>
            );
          })}
        </Menu>
      )}
    </Popover>
  );
}

export function DateField({ value, onChange, className, empty, range, show = 'dueDate' }: FieldProps<'startDate' | 'dueDate'> & {
  empty?: ReactNode; range?: boolean; show?: 'startDate' | 'dueDate';
}) {
  const { startDate, dueDate } = value;
  const text = range && startDate
    ? `${shortDate(startDate)} → ${dueDate ? dueLabel(dueDate) : 'Due'}`
    : value[show] && dueLabel(value[show]);
  return (
    <Popover
      label="Set dates" className={className} width={512}
      button={text ? <span className={show === 'dueDate' && isOverdue(dueDate) ? 'overdue' : ''}>{text}</span> : empty ?? <CalendarPlus size={15} />}
    >
      {(close) => <DatePicker value={value} onChange={onChange} close={close} initial={show} />}
    </Popover>
  );
}

function DatePicker({ value, onChange, close, initial }: Pick<FieldProps<'startDate' | 'dueDate'>, 'value' | 'onChange'> & {
  close: () => void; initial: 'startDate' | 'dueDate';
}) {
  const now = today();
  const [target, setTarget] = useState(initial);
  const [month, setMonth] = useState(monthStart(value.dueDate ?? value.startDate ?? now));
  const { startDate, dueDate } = value;

  const pick = (day: string) => {
    if (target === 'startDate') {
      onChange({ startDate: day, ...(dueDate && dueDate < day && { dueDate: day }) });
      setTarget('dueDate');
    } else {
      onChange({ dueDate: day, ...(startDate && startDate > day && { startDate: day }) });
      close();
    }
  };
  const toSaturday = addDays(now, (6 - weekday(now) + 7) % 7);
  const quick: [string, string][] = [
    ['Today', now], ['Tomorrow', addDays(now, 1)], ['This weekend', toSaturday],
    ['Next week', addDays(now, ((8 - weekday(now)) % 7) || 7)], ['Next weekend', addDays(toSaturday, 7)],
    ['2 weeks', addDays(now, 14)], ['4 weeks', addDays(now, 28)],
  ];
  const field = (key: 'startDate' | 'dueDate', label: string) => (
    <div className={`date-input ${target === key ? 'on' : ''}`}>
      <button type="button" onClick={() => setTarget(key)}>
        <CalendarDays size={14} /> {value[key] ? shortDate(value[key]) : <span className="muted">{label}</span>}
      </button>
      {value[key] && <button type="button" aria-label={`Clear ${label}`} onClick={() => onChange({ [key]: null })}><X size={13} /></button>}
    </div>
  );
  return (
    <div className="date-picker">
      <div className="date-inputs">{field('startDate', 'Start date')}{field('dueDate', 'Due date')}</div>
      <div className="date-quick">
        {quick.map(([label, day]) => (
          <button type="button" key={label} onClick={() => pick(day)}>
            {label}<span className="muted">{diffDays(day, now) < 7 ? weekdayShort(day) : shortDate(day)}</span>
          </button>
        ))}
      </div>
      <div className="date-calendar">
        <div className="date-month">
          <b>{monthLabel(month)}</b>
          <button type="button" onClick={() => setMonth(monthStart(now))}>Today</button>
          <button type="button" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronUp size={16} /></button>
          <button type="button" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronDown size={16} /></button>
        </div>
        <div className="date-grid">
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => <span key={d} className="muted">{d}</span>)}
          {monthGrid(month).map((day) => {
            const inRange = startDate && dueDate && day >= startDate && day <= dueDate;
            const chosen = day === startDate || day === dueDate;
            return (
              <button
                type="button" key={day} aria-label={day} onClick={() => pick(day)}
                className={[day === now && 'today', chosen ? 'chosen' : inRange && 'in-range', day.slice(0, 7) !== month.slice(0, 7) && 'muted'].filter(Boolean).join(' ')}
              >
                {dayOfMonth(day)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function Menu({ title, children }: { title?: string; children: ReactNode }) {
  return <div className="menu">{title && <div className="menu-title">{title}</div>}{children}</div>;
}

export function MenuItem({ selected, onClick, children }: { selected?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`menu-item ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={onClick}>
      {children}{selected && <Check size={15} className="menu-check" />}
    </button>
  );
}
