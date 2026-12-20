import { ChevronDown, List } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Task } from '../api';
import { useList } from '../context';
import { tr } from '../i18n';
import { addDays, dayOfMonth, diffDays, monthLabel, shortDate, today, weekday, weekdayShort } from '../dates';
import { DateField } from '../fields';
import { StatusIcon } from '../ui';
import { Bar, isWeekend, spanOf, useAxis, useTodayScroll, Zoom } from './schedule';
import { Segmented, ViewTools } from './ViewTools';

const ROW = 36;
const SCALES = { day: 90, week: 30, month: 10 };
type Scale = keyof typeof SCALES;

export function GanttView() {
  const { tasks, list, lists, space, statusOf, openTask, update } = useList();
  const [width, setWidth] = useState(90);
  const body = useRef<HTMLDivElement>(null);
  const { first, days } = useAxis(tasks);
  const toToday = useTodayScroll(body, first, width, 215);
  // Space 화면은 리스트 순서대로 묶고, 그 안에서 id 순으로 둔다.
  const rows = [...tasks].sort((a, b) => (list ? 0 : lists.findIndex((l) => l.id === a.listId) - lists.findIndex((l) => l.id === b.listId)) || a.id - b.id);
  const now = today();
  const scale: Scale = width >= 60 ? 'day' : width >= 20 ? 'week' : 'month';
  return (
    <div className="scroll gantt">
      <ViewTools>
        <button className="text-tool" onClick={toToday}>{tr('today')}</button>
        <Segmented label={tr('timeScale')} options={{ day: tr('day'), week: tr('week'), month: tr('month') }} value={scale} onChange={(s) => setWidth(SCALES[s])} />
      </ViewTools>
      <div className="gantt-left">
        <div className="gantt-head"><span>{tr('name')}</span><span>{tr('col_dueDate')}</span></div>
        <div className="gantt-row group-row"><ChevronDown size={14} /><List size={15} /><b>{list?.name ?? space.name}</b></div>
        {rows.map((t) => (
          <div key={t.id} className="gantt-row" data-task={t.title} onClick={() => openTask(t.id)}>
            <StatusIcon status={statusOf(t.statusId)} statuses={space.statuses} />
            <span className="ellipsis grow">{t.title}</span>
            <DateField className="cell" value={t} onChange={(patch) => update(t.id, patch)} />
          </div>
        ))}
      </div>
      <div className="gantt-right" ref={body}>
        <div style={{ width: days.length * width, position: 'relative' }}>
          <div className="axis-weeks">
            {days.map((d, i) => (scale === 'month' ? d.endsWith('-01') : weekday(d) === 0) && (
              <span key={d} style={{ left: i * width }}>{scale === 'month' ? monthLabel(d) : `${shortDate(d)} – ${shortDate(addDays(d, 6))}`}</span>
            ))}
          </div>
          <div className={`axis-days by-${scale}`}>
            {days.map((d) => (
              <span key={d} data-day={d} style={{ width }}>
                {width > 40 && weekdayShort(d).slice(0, 2)} {(scale !== 'month' || weekday(d) === 0) && <i className={d === now ? 'today' : ''}>{dayOfMonth(d)}</i>}
              </span>
            ))}
          </div>
          <div className={`gantt-lanes by-${scale}`} style={{ height: (rows.length + 1) * ROW }}>
            {days.map((d, i) => (
              <div key={d} className={`lane-day ${isWeekend(d) ? 'weekend' : ''}`} style={{ left: i * width, width }}>{d === now && <i className="now-line" />}</div>
            ))}
            <DependencyLines rows={rows} first={first} width={width} />
            {rows.map((t, i) => {
              const top = (i + 1) * ROW;
              return (
                <div
                  key={t.id} className="gantt-lane" style={{ top, height: ROW }} title={spanOf(t) ? undefined : tr('clickToSchedule')}
                  onClick={(e) => {
                    if (spanOf(t)) return;
                    const day = addDays(first, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / width));
                    update(t.id, { startDate: day, dueDate: day });
                  }}
                >
                  {spanOf(t) && <Bar task={t} first={first} dayWidth={width} top={6} height={ROW - 12} />}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <Zoom width={width} setWidth={setWidth} min={10} max={135} />
    </div>
  );
}

/** 먼저 끝나야 하는 태스크의 끝에서 기다리는 태스크의 시작으로 잇는다. */
function DependencyLines({ rows, first, width }: { rows: Task[]; first: string; width: number }) {
  const lines = rows.flatMap((task, to) => task.waitingOnIds.flatMap((id) => {
    const from = rows.findIndex((r) => r.id === id);
    const [before, after] = [from >= 0 ? spanOf(rows[from]) : null, spanOf(task)];
    if (!before || !after) return [];
    const [x1, x2] = [(diffDays(before.end, first) + 1) * width - 2, diffDays(after.start, first) * width + 2];
    const [y1, y2] = [(from + 1.5) * ROW, (to + 1.5) * ROW];
    // 앞으로 갈 자리가 없으면 줄 사이로 돌아간다.
    const path = x2 - x1 >= 14 ? `M${x1} ${y1}H${x1 + 7}V${y2}H${x2 - 5}` : `M${x1} ${y1}h7V${y1 + Math.sign(y2 - y1) * ROW / 2}H${x2 - 12}V${y2}H${x2 - 5}`;
    return [{ key: `${id}-${task.id}`, path, late: before.end >= after.start }];
  }));
  return (
    <svg className="dependency-lines" aria-hidden>
      <defs><marker id="dependency-arrow" viewBox="0 0 6 6" refX="1" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6z" fill="context-stroke" /></marker></defs>
      {lines.map((l) => <path key={l.key} className={l.late ? 'late' : ''} d={l.path} markerEnd="url(#dependency-arrow)" />)}
    </svg>
  );
}
