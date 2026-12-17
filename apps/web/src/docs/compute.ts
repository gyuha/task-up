import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api, useUsers, type User } from '../api';
import { TITLE, isDerived, optionOf } from './dbModel';
import type { DateValue, DbDef, DocPage, DocRow, Prop } from './docsApi';
import { FxRow, runFormula } from './formula';

export type Computed = { rows: DocRow[]; errors: Map<number, Record<string, string>> };
type Target = { db: DbDef | null; rows: DocRow[] };

const dateOf = (v: unknown) => {
  const s = typeof v === 'string' ? v : (v as DateValue | undefined)?.start;
  if (!s) return null;
  const d = new Date(`${s.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};
const empty = (v: unknown) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0);

export const ROLLUPS: [string, string][] = [
  ['count', 'Count all'], ['count_values', 'Count not empty'], ['unique', 'Count unique'], ['empty', 'Count empty'],
  ['sum', 'Sum'], ['avg', 'Average'], ['min', 'Min'], ['max', 'Max'], ['median', 'Median'],
  ['percent_checked', 'Percent checked'], ['earliest', 'Earliest date'], ['latest', 'Latest date'], ['show', 'Show original'],
];
export const numericRollup = (agg?: string) => ['count', 'count_values', 'unique', 'empty', 'sum', 'avg', 'min', 'max', 'median', 'percent_checked'].includes(agg ?? '');

function rollup(agg: string, values: unknown[], rowCount: number): unknown {
  const nums = values.flatMap((v) => (Array.isArray(v) ? v : [v])).map(Number).filter((n) => !Number.isNaN(n));
  switch (agg) {
    case 'count': return rowCount;
    case 'count_values': return values.filter((v) => !empty(v)).length;
    case 'unique': return new Set(values.flatMap((v) => (Array.isArray(v) ? v : [v])).filter((v) => !empty(v)).map(String)).size;
    case 'empty': return values.filter(empty).length;
    case 'sum': return nums.reduce((a, b) => a + b, 0);
    case 'avg': return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    case 'min': return nums.length ? Math.min(...nums) : null;
    case 'max': return nums.length ? Math.max(...nums) : null;
    case 'median': { const s = nums.toSorted((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; }
    case 'percent_checked': return values.length ? Math.round((values.filter((v) => v === true).length / values.length) * 100) : null;
    case 'earliest': case 'latest': {
      const days = values.map((v) => dateOf(v)).filter((d): d is Date => !!d).map((d) => d.getTime());
      if (!days.length) return null;
      const d = new Date(agg === 'earliest' ? Math.min(...days) : Math.max(...days));
      return { start: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
    }
    default: return values.filter((v) => !empty(v)).map((v) => (Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? (v as DateValue).start : String(v))).join(', ');
  }
}

/** 수식·롤업 속성의 값을 계산해 행의 props에 끼워 넣는다. 저장된 값이 아니라 보여 줄 때마다 다시 계산한다. */
export function computeRows(db: DbDef, rows: DocRow[], targets: Map<number, Target>, users: User[], now = new Date()): Computed {
  const errors = new Map<number, Record<string, string>>();
  const virtual = db.props.some((p) => p.type === 'formula' || p.type === 'rollup');
  if (!virtual) return { rows, errors };

  const out = rows.map((r) => ({ ...r, props: { ...r.props } }));
  const byId = new Map(out.map((r) => [r.id, r]));
  const fail = (row: DocRow, prop: Prop, msg: string) => { errors.set(row.id, { ...errors.get(row.id), [prop.id]: msg }); return null; };

  /** 한 행의 한 속성을 수식이 읽을 값으로 바꾼다. */
  const read = (prop: Prop | undefined, resolve: (p: Prop) => unknown): unknown => {
    if (!prop) return null;
    const v = resolve(prop);
    switch (prop.type) {
      case 'select': case 'status': return optionOf(prop, v)?.name ?? null;
      case 'multi_select': return ((v as string[] | undefined) ?? []).map((id) => optionOf(prop, id)?.name).filter(Boolean);
      case 'person': return ((v as number[] | undefined) ?? []).map((id) => users.find((u) => u.id === id)?.name).filter(Boolean);
      case 'date': case 'created_time': case 'edited_time': return dateOf(v);
      case 'checkbox': return v === true;
      case 'relation': {
        const t = targets.get(prop.target ?? -1);
        return ((v as number[] | undefined) ?? []).map((id) => t?.rows.find((r) => r.id === id)).filter((r): r is DocRow => !!r)
          .map((r) => new FxRow(r.id, r.title, (name) => { const tp = t?.db?.props.find((p) => p.name === name || p.id === name); return name === 'Title' || name === TITLE ? r.title : tp ? read(tp, (p) => (isDerived(p) ? (p.type === 'created_time' ? r.createdAt : r.updatedAt) : r.props[p.id])) : null; }));
      }
      case 'files': return ((v as unknown[] | undefined) ?? []).length;
      default: return v ?? null;
    }
  };

  const state = new Map<string, 'busy' | 'done'>();
  const compute = (row: DocRow, prop: Prop): unknown => {
    const key = `${row.id}:${prop.id}`;
    const mine = byId.get(row.id)!;
    if (state.get(key) === 'done') return mine.props[prop.id];
    if (state.get(key) === 'busy') return fail(row, prop, 'Circular reference');
    state.set(key, 'busy');
    let value: unknown = null;
    if (prop.type === 'formula') {
      const result = runFormula(prop.formula ?? '', {
        now,
        prop: (name) => {
          if (name === 'Title' || name === TITLE) return row.title;
          const p = db.props.find((x) => x.name === name || x.id === name);
          if (!p) throw new Error(`There is no property named “${name}”`);
          return read(p, (q) => resolveValue(row, q));
        },
      });
      value = 'error' in result ? fail(row, prop, result.error) : result.value;
    } else {
      const via = db.props.find((p) => p.id === prop.via && p.type === 'relation');
      const t = via ? targets.get(via.target ?? -1) : undefined;
      if (!via || !t) value = fail(row, prop, 'Pick a relation and a property');
      else {
        const ids = (row.props[via.id] as number[] | undefined) ?? [];
        const related = ids.map((id) => t.rows.find((r) => r.id === id)).filter((r): r is DocRow => !!r);
        const tp = t.db?.props.find((p) => p.id === prop.of);
        value = rollup(prop.agg ?? 'count', related.map((r) => (prop.of === TITLE || !tp ? r.title : tp.type === 'created_time' ? r.createdAt : tp.type === 'edited_time' ? r.updatedAt : tp.type === 'select' || tp.type === 'status' ? optionOf(tp, r.props[tp.id])?.name : tp.type === 'multi_select' ? ((r.props[tp.id] as string[] | undefined) ?? []).map((id) => optionOf(tp, id)?.name).filter(Boolean) : r.props[tp.id])), related.length);
      }
    }
    mine.props[prop.id] = value ?? undefined;
    state.set(key, 'done');
    return value;
  };
  const resolveValue = (row: DocRow, p: Prop): unknown => {
    if (p.type === 'formula' || p.type === 'rollup') return compute(row, p);
    if (p.type === 'created_time') return row.createdAt;
    if (p.type === 'edited_time') return row.updatedAt;
    return row.props[p.id];
  };

  for (const row of out) for (const p of db.props) if (p.type === 'formula' || p.type === 'rollup') compute(row, p);
  return { rows: out, errors };
}

/** 관계가 가리키는 데이터베이스의 정의와 행을 불러온다. */
export function useTargets(db: DbDef | null) {
  const ids = useMemo(() => [...new Set((db?.props ?? []).filter((p) => p.type === 'relation' && p.target).map((p) => p.target!))], [db]);
  const rows = useQueries({ queries: ids.map((id) => ({ queryKey: ['docs', 'rows', id], queryFn: () => api<DocRow[]>('GET', `docs/pages/${id}/rows`) })) });
  const pages = useQueries({ queries: ids.map((id) => ({ queryKey: ['docs', 'page', String(id)], queryFn: () => api<DocPage>('GET', `docs/pages/${id}`) })) });
  return useMemo(() => {
    const map = new Map<number, Target>();
    ids.forEach((id, i) => map.set(id, { db: pages[i].data?.db ?? null, rows: rows[i].data ?? [] }));
    return { map, titles: new Map(ids.map((id, i) => [id, pages[i].data?.title ?? ''])) };
  }, [ids, ...rows.map((r) => r.data), ...pages.map((p) => p.data)]);
}

export function useComputedRows(db: DbDef | null, rows: DocRow[]): Computed {
  const users = useUsers().data ?? [];
  const targets = useTargets(db);
  return useMemo(() => (db ? computeRows(db, rows, targets.map, users) : { rows, errors: new Map() }), [db, rows, targets, users]);
}
