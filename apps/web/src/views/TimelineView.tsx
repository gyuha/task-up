import { matchesText } from '../hangul';
import { GripVertical, PanelRight, Search, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Task } from '../api';
import { useList } from '../context';
import { tr } from '../i18n';
import { addDays, dayOfMonth, monthLabel, today } from '../dates';
import { StatusIcon } from '../ui';
import { Bar, isWeekend, spanOf, useAxis, useTodayScroll, Zoom } from './schedule';
import { ViewTools } from './ViewTools';

const LANE = 34;

/** 겹치지 않는 가장 위 줄에 차례로 배치한다. */
function pack(tasks: Task[]) {
  const ends: string[] = [];
  return tasks
    .flatMap((task) => { const span = spanOf(task); return span ? [{ task, ...span }] : []; })
    .sort((a, b) => a.start.localeCompare(b.start) || a.task.id - b.task.id)
    .map(({ task, start, end }) => {
      const free = ends.findIndex((e) => e < start);
      const lane = free === -1 ? ends.length : free;
      ends[lane] = end;
      return { task, lane };
    });
}

export function TimelineView() {
  const { tasks, space, statusOf, openTask, update } = useList();
  const [width, setWidth] = useState(50);
  const [panel, setPanel] = useState(true);
  const [query, setQuery] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const { first, days } = useAxis(tasks);
  const toToday = useTodayScroll(body, first, width, 200);
  const placed = pack(tasks);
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
                <i className={d === now ? 'today' : ''}>{dayOfMonth(d)}</i>
              </span>
            ))}
          </div>
          <div
            className="timeline-lanes" style={{ minHeight: lanes * LANE + 24 }} data-testid="timeline-lanes"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const id = Number(e.dataTransfer.getData('text/plain'));
              if (!id) return;
              const day = addDays(first, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / width));
              update(id, { startDate: day, dueDate: day });
            }}
          >
            {days.map((d, i) => (
              <div key={d} className={`lane-day solid ${isWeekend(d) ? 'weekend' : ''}`} style={{ left: i * width, width }}>{d === now && <i className="now-line" />}</div>
            ))}
            {placed.map(({ task, lane }) => <Bar key={task.id} task={task} first={first} dayWidth={width} top={12 + lane * LANE} height={LANE - 8} />)}
          </div>
        </div>
      </div>
      <Zoom width={width} setWidth={setWidth} min={22} max={112.5} />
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
