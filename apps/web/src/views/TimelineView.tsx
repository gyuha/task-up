import { matchesText } from '../hangul';
import { ChevronDown, GripVertical, PanelRight, Search, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Task } from '../api';
import { useList } from '../context';
import { tr } from '../i18n';
import { addDays, dayOfMonth, diffDays, monthLabel, today, weekday, weekdayShort } from '../dates';
import { Menu, MenuItem } from '../fields';
import { Popover, StatusIcon } from '../ui';
import { TIME_FRAMES, type TimeFrame } from '../viewSettings';
import { Bar, isWeekend, spanOf, useAxis, useTodayScroll, Zoom } from './schedule';
import { ViewTools } from './ViewTools';

const LANE = 34;
const FRAMES = Object.keys(TIME_FRAMES) as TimeFrame[];

/** 겹치지 않는 가장 위 줄에 차례로 배치한다. labelDays는 제목이 막대 밖으로 나와 차지하는 일수다. */
function pack(tasks: Task[], labelDays: (task: Task) => number) {
  const ends: string[] = [];
  return tasks
    .flatMap((task) => { const span = spanOf(task); return span ? [{ task, ...span }] : []; })
    .sort((a, b) => a.start.localeCompare(b.start) || a.task.id - b.task.id)
    .map(({ task, start, end }) => {
      const free = ends.findIndex((e) => e < start);
      const lane = free === -1 ? ends.length : free;
      ends[lane] = addDays(start, Math.max(diffDays(end, start), labelDays(task)));
      return { task, lane };
    });
}

export function TimelineView() {
  const { tasks, space, statusOf, openTask, update, view, setView } = useList();
  const frame = view.timeFrame;
  const width = TIME_FRAMES[frame];
  /** 막대가 좁아 제목을 막대 밖까지 보여 주는 기간 */
  const narrow = frame === 'weeks' || frame === 'months';
  const [panel, setPanel] = useState(true);
  const [query, setQuery] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const { first, days } = useAxis(tasks, ...(frame === 'months' ? [180, 365] : []));
  const toToday = useTodayScroll(body, first, width, 200);
  const placed = pack(tasks, (t) => (narrow ? Math.ceil((t.title.length * 11 + 16) / width) : 0));
  const lanes = Math.max(0, ...placed.map((p) => p.lane + 1));
  const unscheduled = tasks.filter((t) => !spanOf(t));
  const backlog = unscheduled.filter((t) => matchesText(t.title, query));
  const now = today();
  const starts = days.flatMap((d, i) => (i === 0 || d.endsWith('-01') ? [i] : []));
  const months = starts.map((index, i) => ({ first: days[index], index, length: (starts[i + 1] ?? days.length) - index }));
  return (
    <div className="timeline">
      <ViewTools>
        <button className="text-tool" onClick={toToday}>{tr('today')}</button>
        <Popover label={tr('timeFrame')} className="text-tool" width={200} button={<>{tr(`frame_${frame}`)} <ChevronDown size={13} /></>}>
          {(close) => (
            <Menu title={tr('timeFrame')}>
              {FRAMES.map((f) => <MenuItem key={f} selected={f === frame} onClick={() => { close(); setView({ timeFrame: f }); }}>{tr(`frame_${f}`)}</MenuItem>)}
            </Menu>
          )}
        </Popover>
        {!panel && <button className="tool" aria-label={tr('openBacklog')} title={tr('backlog')} onClick={() => setPanel(true)}><PanelRight size={15} /></button>}
      </ViewTools>
      <div className="timeline-scroll" ref={body}>
        <div style={{ width: days.length * width }} className="timeline-canvas">
          <div className="timeline-head">
            {months.map((m) => (
              <div key={m.first} className="timeline-month" style={{ left: m.index * width, width: m.length * width }}><b>{monthLabel(m.first)}</b></div>
            ))}
            {days.map((d) => (
              <span key={d} data-day={d} style={{ width }}>
                {width > 60 && weekdayShort(d)} {(frame !== 'months' || d === now || (weekday(d) === 0 && Math.abs(diffDays(d, now)) > 1)) && <i className={d === now ? 'today' : ''}>{dayOfMonth(d)}</i>}
              </span>
            ))}
          </div>
          <div
            className={`timeline-lanes by-${frame}`} style={{ minHeight: lanes * LANE + 24 }} data-testid="timeline-lanes"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const id = Number(e.dataTransfer.getData('text/plain'));
              if (!id) return;
              const day = addDays(first, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / width));
              update(id, { startDate: day, dueDate: day });
            }}
          >
            {days.map((d, i) => (
              <div key={d} className={['lane-day solid', !narrow && isWeekend(d) && 'weekend', weekday(d) === 0 && 'week-start', d.endsWith('-01') && 'month-start'].filter(Boolean).join(' ')} style={{ left: i * width, width }}>{d === now && <i className="now-line" />}</div>
            ))}
            {placed.map(({ task, lane }) => <Bar key={task.id} task={task} first={first} dayWidth={width} top={12 + lane * LANE} height={LANE - 8} />)}
          </div>
        </div>
      </div>
      <Zoom
        width={width} min={TIME_FRAMES.months} max={TIME_FRAMES.days7}
        setWidth={(w) => setView({ timeFrame: FRAMES[FRAMES.indexOf(frame) + (w > width ? -1 : 1)] })}
      />
      {panel && (
        <aside className="backlog" aria-label={tr('backlog')}>
          <header><b>{tr('backlog')}</b><button className="tool" aria-label={tr('closeBacklog')} onClick={() => setPanel(false)}><X size={16} /></button></header>
          <label className="backlog-search"><Search size={15} /><input aria-label={tr('searchBacklog')} placeholder={tr('searchForTasks')} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <div className="muted backlog-count">{unscheduled.length} {tr('unscheduled').toLowerCase()}</div>
          <div className="backlog-items">
            {backlog.map((t) => (
              <button key={t.id} data-task={t.title} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', String(t.id))} onClick={() => openTask(t.id)}>
                <GripVertical size={14} className="muted" /><StatusIcon status={statusOf(t.statusId)} statuses={space.statuses} size={14} /><span className="ellipsis">{t.title}</span>
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}
