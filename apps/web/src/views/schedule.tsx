import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import type { Patch, Task } from '../api';
import { useList } from '../context';
import { tr } from '../i18n';
import { addDays, diffDays, today, weekday } from '../dates';

/** 한쪽 날짜만 있으면 하루짜리 일정으로 본다. */
export const spanOf = (t: Task) => {
  const start = t.startDate ?? t.dueDate;
  return start ? { start, end: t.dueDate ?? start } : null;
};

/** 있는 날짜만 같은 일수만큼 옮긴다. */
export const shiftDates = (t: Task, days: number): Patch => ({
  ...(t.startDate && { startDate: addDays(t.startDate, days) }),
  ...(t.dueDate && { dueDate: addDays(t.dueDate, days) }),
});

/** 오늘 앞뒤(기본 60일, 90일)와 모든 일정을 포함하는 연속 날짜 축 */
export function useAxis(tasks: Task[], before = 60, after = 90) {
  const now = today();
  const spans = tasks.map(spanOf).filter((s) => s !== null);
  const first = [addDays(now, -before), ...spans.map((s) => addDays(s.start, -14))].sort()[0];
  const last = [addDays(now, after), ...spans.map((s) => addDays(s.end, 30))].sort().at(-1)!;
  return { first, days: Array.from({ length: diffDays(last, first) + 1 }, (_, i) => addDays(first, i)) };
}

/** 처음 열 때, 확대/축소할 때, Today를 누를 때 오늘이 왼쪽에서 offset(px) 위치에 오게 한다. */
export function useTodayScroll(ref: RefObject<HTMLDivElement | null>, first: string, dayWidth: number, offset: number) {
  const scroll = () => { if (ref.current) ref.current.scrollLeft = diffDays(today(), first) * dayWidth - offset; };
  // 일정 변경으로 축의 시작(first)이 바뀔 때는 사용자의 스크롤 위치를 건드리지 않는다.
  useLayoutEffect(scroll, [dayWidth]);
  return scroll;
}

export function Bar({ task, dayWidth, first, top, height }: {
  task: Task; dayWidth: number; first: string; top: number; height: number;
}) {
  const { statusOf, openTask, update } = useList();
  const [drag, setDrag] = useState<{ mode: 'move' | 'resize'; days: number } | null>(null);
  const start = useRef<{ x: number; moved: boolean; mode: 'move' | 'resize' }>(null);
  const span = spanOf(task)!;
  const length = diffDays(span.end, span.start);
  const shift = drag?.mode === 'move' ? drag.days : 0;
  const grow = drag?.mode === 'resize' ? Math.max(drag.days, -length) : 0;

  // 저장한 날짜가 화면에 도착할 때까지 놓은 위치를 유지해 막대가 되돌아가 보이지 않게 한다.
  useLayoutEffect(() => setDrag(null), [task.startDate, task.dueDate]);

  const down = (mode: 'move' | 'resize') => (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, moved: false, mode };
  };
  const moveTo = (e: PointerEvent) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    if (Math.abs(dx) > 3) start.current.moved = true;
    if (start.current.moved) setDrag({ mode: start.current.mode, days: Math.round(dx / dayWidth) });
  };
  const up = () => {
    if (!start.current) return;
    if (!start.current.moved) openTask(task.id);
    else if (shift) update(task.id, shiftDates(task, shift));
    else if (grow) update(task.id, { startDate: span.start, dueDate: addDays(span.end, grow) });
    else setDrag(null);
    start.current = null;
  };
  const cancel = () => { start.current = null; setDrag(null); };
  const color = statusOf(task.statusId).color;
  return (
    <div
      className="bar" role="button" tabIndex={0} aria-label={`${task.title}, ${span.start} to ${span.end}`} data-task={task.title}
      style={{
        left: (diffDays(span.start, first) + shift) * dayWidth + 2, width: (length + 1 + grow) * dayWidth - 4,
        top, height, background: `color-mix(in srgb, ${color} 16%, #fff)`, borderColor: color,
      }}
      onPointerDown={down('move')} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={cancel}
      onKeyDown={(e) => { if (e.key === 'Enter') openTask(task.id); }} onClick={(e) => e.stopPropagation()}
    >
      <span className="ellipsis">{task.title}</span>
      <i className="bar-handle" aria-label={tr('resize')} onPointerDown={down('resize')} />
    </div>
  );
}

export const isWeekend
 = (day: string) => weekday(day) === 0 || weekday(day) === 6;

export function Zoom({ width, setWidth, min, max }: { width: number; setWidth: (w: number) => void; min: number; max: number }) {
  return (
    <div className="zoom">
      <button aria-label={tr('zoomIn')} disabled={width >= max} onClick={() => setWidth(Math.min(max, width * 1.5))}>+</button>
      <button aria-label={tr('zoomOut')} disabled={width <= min} onClick={() => setWidth(Math.max(min, width / 1.5))}>−</button>
    </div>
  );
}
