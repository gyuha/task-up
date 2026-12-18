import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useState } from 'react';
import type { Task } from '../api';
import { useList } from '../context';
import { CreateTaskDialog } from '../CreateTask';
import { addDays, addMonths, dayOfMonth, diffDays, monthGrid, monthLabel, shortDate, today, weekday, weekdayLong } from '../dates';
import { isOverdue } from '../fields';
import { tr } from '../i18n';
import { StatusIcon } from '../ui';
import { isWeekend, shiftDates, spanOf } from './schedule';
import { Segmented, ViewTools } from './ViewTools';

const WEEKDAYS = Array.from({ length: 7 }, (_, i) => addDays('2023-01-01', i));
const MAX_VISIBLE = 3;

export function CalendarView() {
  const { tasks, statusOf, space, openTask, update } = useList();
  const now = today();
  const [period, setPeriod] = useState<'month' | 'week'>('month');
  /** 보고 있는 기간 안의 날짜 */
  const [date, setDate] = useState(now);
  const sunday = addDays(date, -weekday(date));
  const days = period === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(sunday, i)) : monthGrid(date);
  const go = (n: number) => setDate(period === 'week' ? addDays(date, n * 7) : addMonths(date, n));
  const [side, setSide] = useState<'unscheduled' | 'overdue' | null>(null);
  const [createOn, setCreateOn] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const isOpen = (t: Task) => !['done', 'closed'].includes(statusOf(t.statusId).type);
  const unscheduled = tasks.filter((t) => !spanOf(t));
  const overdue = tasks.filter((t) => isOpen(t) && isOverdue(t.dueDate));
  const sideTasks = side === 'overdue' ? overdue : unscheduled;

  const dragStart = (task: Task, from: string | null) => (e: React.DragEvent) => {
    e.stopPropagation();
    e.dataTransfer.setData('text/plain', JSON.stringify({ id: task.id, from }));
  };
  const drop = (day: string) => (e: React.DragEvent) => {
    e.currentTarget.classList.remove('drop');
    const raw = e.dataTransfer.getData('text/plain');
    if (!raw.startsWith('{')) return;
    const { id, from } = JSON.parse(raw) as { id: number; from: string | null };
    const task = tasks.find((t) => t.id === id);
    if (task && from !== day) update(id, from ? shiftDates(task, diffDays(day, from)) : { dueDate: day });
  };
  const chip = (task: Task, from: string | null) => (
    <button key={task.id} className="event" data-task={task.title} draggable onDragStart={dragStart(task, from)} onClick={(e) => { e.stopPropagation(); openTask(task.id); }}>
      <StatusIcon status={statusOf(task.statusId)} statuses={space.statuses} size={13} /><span className="ellipsis">{task.title}</span>
    </button>
  );
  return (
    <div className="calendar">
      <ViewTools>
        <button className="text-tool" onClick={() => setDate(now)}>{tr('today')}</button>
        <button className="tool" aria-label={tr(period === 'week' ? 'prevWeek' : 'prevMonth')} onClick={() => go(-1)}><ChevronLeft size={17} /></button>
        <button className="tool" aria-label={tr(period === 'week' ? 'nextWeek' : 'nextMonth')} onClick={() => go(1)}><ChevronRight size={17} /></button>
        <span className="month-title">{period === 'week' ? `${shortDate(days[0])} – ${shortDate(days[6])}` : monthLabel(date)}</span>
        <Segmented label={tr('period')} options={{ month: tr('month'), week: tr('week') }} value={period} onChange={setPeriod} />
      </ViewTools>
      <div className="calendar-main">
        <div className="calendar-week-head">{WEEKDAYS.map((d) => <span key={d}>{weekdayLong(d)}</span>)}</div>
        <div className="calendar-grid">
          {days.map((day) => {
            const events = tasks.filter((t) => { const s = spanOf(t); return s && s.start <= day && day <= s.end; });
            const shown = expanded === day || period === 'week' ? events : events.slice(0, MAX_VISIBLE);
            return (
              <div
                key={day} data-day={day} onClick={() => setCreateOn(day)}
                className={['day', isWeekend(day) && 'weekend', day === now && 'now', period === 'month' && day.slice(0, 7) !== date.slice(0, 7) && 'outside'].filter(Boolean).join(' ')}
                onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('drop'); }}
                onDragLeave={(e) => e.currentTarget.classList.remove('drop')} onDrop={drop(day)}
              >
                <div className="events">
                  {shown.map((t) => chip(t, day))}
                  {events.length > MAX_VISIBLE && period === 'month' && (
                    <button className="link" onClick={(e) => { e.stopPropagation(); setExpanded(expanded === day ? null : day); }}>
                      {expanded === day ? 'Show less' : `+${events.length - MAX_VISIBLE} more`}
                    </button>
                  )}
                </div>
                <span className="day-number">{dayOfMonth(day)}</span>
              </div>
            );
          })}
        </div>
      </div>
      {side && (
        <aside className="calendar-panel" aria-label={side}>
          <header><b>{tr(side)}</b><button className="tool" aria-label={tr('closePanel')} onClick={() => setSide(null)}><X size={15} /></button></header>
          {sideTasks.map((t) => chip(t, side === 'overdue' ? t.dueDate : null))}
        </aside>
      )}
      <div className="calendar-side">
        <button aria-pressed={side === 'unscheduled'} onClick={() => setSide(side === 'unscheduled' ? null : 'unscheduled')}><b>{unscheduled.length}</b> {tr('unscheduled')}</button>
        <button aria-pressed={side === 'overdue'} onClick={() => setSide(side === 'overdue' ? null : 'overdue')}><b className="overdue">{overdue.length}</b> {tr('overdue')}</button>
      </div>
      {createOn && <CreateTaskDialog preset={{ dueDate: createOn }} close={() => setCreateOn(null)} />}
    </div>
  );
}
