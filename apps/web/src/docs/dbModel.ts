import type { DbDef, DocRow, Filter, Option, Prop, PropType, Rule, Sort, View, DateValue } from './docsApi';

export const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
export const PROP_LABELS: Record<PropType, string> = {
  text: 'Text', number: 'Number', select: 'Select', multi_select: 'Multi-select', status: 'Status', date: 'Date', checkbox: 'Checkbox',
  url: 'URL', email: 'Email', phone: 'Phone', person: 'Person', created_time: 'Created time', edited_time: 'Last edited time',
  formula: 'Formula', relation: 'Relation', rollup: 'Rollup', button: 'Button', files: 'Files',
};
export const VIEW_LABELS = { table: 'Table', board: 'Board', list: 'List', gallery: 'Gallery', calendar: 'Calendar', timeline: 'Timeline', chart: 'Chart', form: 'Form', feed: 'Feed' } as const;
export const TITLE = 'title';

const newId = () => Math.random().toString(36).slice(2, 10);
export { newId };

export const isDerived = (p: Prop) => p.type === 'created_time' || p.type === 'edited_time';
/** 사람이 고치지 않고 계산되는 속성 */
export const isComputed = (p: Prop) => isDerived(p) || p.type === 'formula' || p.type === 'rollup' || p.type === 'button';
export const groupable = (p: Prop) => p.type === 'select' || p.type === 'status';
/** 표·목록을 묶을 수 있는 속성 */
export const groupableAny = (p: Prop) => !['multi_select', 'person', 'files', 'button', 'relation'].includes(p.type);

/** 행의 속성 값. 제목, 만든·고친 시각은 행 자체에서 읽는다. */
export function valueOf(row: DocRow, prop: Prop | undefined, propId = prop?.id): unknown {
  if (propId === TITLE) return row.title;
  if (prop?.type === 'created_time') return row.createdAt;
  if (prop?.type === 'edited_time') return row.updatedAt;
  return propId ? row.props[propId] : undefined;
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && !(v as DateValue).start);
const dateOf = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : (v as DateValue | undefined)?.start?.slice(0, 10) ?? '');

export const CONDITIONS: Record<string, [string, string][]> = {
  text: [['contains', 'contains'], ['not_contains', 'does not contain'], ['is', 'is'], ['is_not', 'is not'], ['empty', 'is empty'], ['not_empty', 'is not empty']],
  number: [['eq', '='], ['ne', '≠'], ['gt', '>'], ['lt', '<'], ['gte', '≥'], ['lte', '≤'], ['empty', 'is empty'], ['not_empty', 'is not empty']],
  select: [['is', 'is'], ['is_not', 'is not'], ['empty', 'is empty'], ['not_empty', 'is not empty']],
  multi: [['contains', 'contains'], ['not_contains', 'does not contain'], ['empty', 'is empty'], ['not_empty', 'is not empty']],
  date: [['is', 'is'], ['before', 'is before'], ['after', 'is after'], ['empty', 'is empty'], ['not_empty', 'is not empty']],
  checkbox: [['checked', 'is checked'], ['unchecked', 'is not checked']],
  presence: [['empty', 'is empty'], ['not_empty', 'is not empty']],
};
export function conditionKind(prop: Prop | undefined): keyof typeof CONDITIONS {
  switch (prop?.type) {
    case 'number': return 'number';
    case 'select': case 'status': return 'select';
    case 'multi_select': case 'person': return 'multi';
    case 'date': case 'created_time': case 'edited_time': return 'date';
    case 'checkbox': return 'checkbox';
    case 'relation': case 'files': case 'button': return 'presence';
    case 'rollup': return ['count', 'count_values', 'unique', 'empty', 'sum', 'avg', 'min', 'max', 'median', 'percent_checked'].includes(prop.agg ?? '') ? 'number' : 'text';
    default: return 'text';
  }
}
export const needsValue = (cond: string) => !['empty', 'not_empty', 'checked', 'unchecked'].includes(cond);

export function matchRule(row: DocRow, rule: Rule, db: DbDef): boolean {
  const prop = db.props.find((p) => p.id === rule.prop);
  if (rule.prop !== TITLE && !prop) return true;
  const v = valueOf(row, prop, rule.prop);
  const want = rule.value;
  const text = String(v ?? '').toLowerCase();
  const wantText = String(want ?? '').toLowerCase();
  switch (rule.cond) {
    case 'empty': return isEmpty(v);
    case 'not_empty': return !isEmpty(v);
    case 'checked': return v === true;
    case 'unchecked': return v !== true;
    case 'contains': return Array.isArray(v) ? v.includes(want) : text.includes(wantText);
    case 'not_contains': return Array.isArray(v) ? !v.includes(want) : !text.includes(wantText);
    case 'is': return prop && conditionKind(prop) === 'date' ? dateOf(v) === String(want ?? '') : text === wantText;
    case 'is_not': return text !== wantText;
    case 'eq': return Number(v) === Number(want);
    case 'ne': return Number(v) !== Number(want);
    case 'gt': return Number(v) > Number(want);
    case 'lt': return Number(v) < Number(want);
    case 'gte': return Number(v) >= Number(want);
    case 'lte': return Number(v) <= Number(want);
    case 'before': return !!dateOf(v) && dateOf(v) < String(want ?? '');
    case 'after': return !!dateOf(v) && dateOf(v) > String(want ?? '');
    default: return true;
  }
}

export function applyFilter(rows: DocRow[], filter: Filter | undefined, db: DbDef) {
  const rules = filter?.rules ?? [];
  if (!rules.length) return rows;
  return rows.filter((r) => (filter!.op === 'or' ? rules.some((x) => matchRule(r, x, db)) : rules.every((x) => matchRule(r, x, db))));
}

const sortKey = (v: unknown, prop: Prop | undefined): string | number | null => {
  if (isEmpty(v)) return null;
  if (prop?.type === 'number' || typeof v === 'number') return Number(v);
  if (typeof v === 'object' && !Array.isArray(v)) return dateOf(v);
  if (prop?.type === 'select' || prop?.type === 'status') return (prop.options ?? []).findIndex((o) => o.id === v);
  if (prop?.type === 'date') return dateOf(v);
  if (prop?.type === 'multi_select') return (v as string[]).length;
  if (prop?.type === 'person') return (v as number[]).length;
  return String(v).toLowerCase();
};

/** 값이 없는 행은 방향과 관계없이 뒤로 보낸다. */
export function applySorts(rows: DocRow[], sorts: Sort[] | undefined, db: DbDef) {
  if (!sorts?.length) return rows;
  return rows.toSorted((a, b) => {
    for (const s of sorts) {
      const prop = db.props.find((p) => p.id === s.prop);
      const x = sortKey(valueOf(a, prop, s.prop), prop), y = sortKey(valueOf(b, prop, s.prop), prop);
      if (x === y) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      const c = x < y ? -1 : 1;
      return s.dir === 'asc' ? c : -c;
    }
    return a.position - b.position || a.id - b.id;
  });
}

export const visibleRows = (rows: DocRow[], view: View, db: DbDef) => applySorts(applyFilter(rows, view.filter, db), view.sorts, db);
export const shownProps = (view: View, db: DbDef) => db.props.filter((p) => !(view.hidden ?? []).includes(p.id));
export const optionOf = (prop: Prop, id: unknown): Option | undefined => prop.options?.find((o) => o.id === id);

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const dateText = (v: unknown) => {
  const d = v as DateValue | undefined;
  if (!d?.start) return '';
  return d.end && d.end !== d.start ? `${d.start} → ${d.end}` : d.start;
};
export const dateKey = dateOf;

/** 속성 값을 CSV·마크다운에 쓸 글로 바꾼다. */
export function cellText(row: DocRow, prop: Prop, users: { id: number; name: string }[], titleOf?: (prop: Prop, id: number) => string): string {
  const v = valueOf(row, prop);
  if (isEmpty(v)) return '';
  switch (prop.type) {
    case 'select': case 'status': return optionOf(prop, v)?.name ?? '';
    case 'multi_select': return (v as string[]).map((id) => optionOf(prop, id)?.name ?? '').filter(Boolean).join(', ');
    case 'person': return (v as number[]).map((id) => users.find((u) => u.id === id)?.name ?? '').filter(Boolean).join(', ');
    case 'date': return dateText(v);
    case 'checkbox': return v === true ? 'Yes' : 'No';
    case 'relation': return (v as number[]).map((id) => titleOf?.(prop, id) ?? String(id)).join(', ');
    case 'files': return (v as { name: string }[]).map((f) => f.name).join(', ');
    case 'button': return '';
    case 'formula': case 'rollup': return typeof v === 'object' && !Array.isArray(v) ? dateText(v) : Array.isArray(v) ? v.join(', ') : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v);
    case 'created_time': case 'edited_time': return String(v).slice(0, 19).replace('T', ' ');
    default: return String(v);
  }
}

export type Group = { key: string; label: string; option?: Option; rows: DocRow[] };

/** 속성 값으로 행을 묶는다. 값이 없는 행은 맨 뒤 "No value" 묶음에 간다. 선택·상태는 선택지 순서를 따른다. */
export function groupRows(rows: DocRow[], prop: Prop): Group[] {
  const map = new Map<string, Group>();
  const none: Group = { key: '', label: `No ${prop.name}`, rows: [] };
  if (prop.type === 'select' || prop.type === 'status') for (const o of prop.options ?? []) map.set(o.id, { key: o.id, label: o.name, option: o, rows: [] });
  for (const r of rows) {
    const v = valueOf(r, prop);
    const empty = v === undefined || v === null || v === '' || (typeof v === 'object' && !(v as DateValue).start);
    if (empty && prop.type !== 'checkbox') { none.rows.push(r); continue; }
    const key = prop.type === 'checkbox' ? (v === true ? 'yes' : 'no') : typeof v === 'object' ? dateOf(v) : String(v);
    const label = prop.type === 'checkbox' ? (v === true ? 'Checked' : 'Unchecked') : prop.type === 'select' || prop.type === 'status' ? '' : typeof v === 'object' ? dateOf(v) : String(v);
    const g = map.get(key);
    if (g) g.rows.push(r);
    else if (prop.type !== 'select' && prop.type !== 'status') map.set(key, { key, label, rows: [r] });
    else none.rows.push(r);
  }
  const groups = [...map.values()].filter((g) => g.rows.length || g.option);
  if (prop.type !== 'select' && prop.type !== 'status') groups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  return none.rows.length || !groups.length ? [...groups, none] : groups;
}

export const CALCS: [string, string][] = [
  ['', 'None'], ['count', 'Count all'], ['filled', 'Count not empty'], ['empty', 'Count empty'], ['unique', 'Count unique'], ['percent_filled', 'Percent not empty'],
  ['sum', 'Sum'], ['avg', 'Average'], ['min', 'Min'], ['max', 'Max'], ['median', 'Median'], ['range', 'Range'], ['checked', 'Checked'], ['percent_checked', 'Percent checked'],
];
export const calcOptions = (p: Prop) => (conditionKind(p) === 'number' || p.type === 'number'
  ? CALCS.filter((c) => !['checked', 'percent_checked'].includes(c[0]))
  : p.type === 'checkbox' ? CALCS.filter((c) => ['', 'count', 'checked', 'percent_checked'].includes(c[0]))
    : CALCS.filter((c) => ['', 'count', 'filled', 'empty', 'unique', 'percent_filled'].includes(c[0])));

/** 표 맨 아래 줄에 보이는 계산 결과 */
export function calcValue(rows: DocRow[], prop: Prop | undefined, calc: string): string {
  if (!calc) return '';
  const vals = rows.map((r) => valueOf(r, prop, prop?.id ?? TITLE));
  const filled = vals.filter((v) => !isEmpty(v) || v === false && false);
  const nums = vals.filter((v) => typeof v === 'number' || (typeof v === 'string' && v !== '' && !Number.isNaN(Number(v)))).map(Number);
  const fmt = (n: number) => String(Math.round(n * 100) / 100);
  const pct = (n: number) => `${rows.length ? Math.round((n / rows.length) * 100) : 0}%`;
  switch (calc) {
    case 'count': return String(rows.length);
    case 'filled': return String(filled.length);
    case 'empty': return String(rows.length - filled.length);
    case 'unique': return String(new Set(filled.map((v) => JSON.stringify(v))).size);
    case 'percent_filled': return pct(filled.length);
    case 'checked': return String(vals.filter((v) => v === true).length);
    case 'percent_checked': return pct(vals.filter((v) => v === true).length);
    case 'sum': return fmt(nums.reduce((a, b) => a + b, 0));
    case 'avg': return nums.length ? fmt(nums.reduce((a, b) => a + b, 0) / nums.length) : '';
    case 'min': return nums.length ? fmt(Math.min(...nums)) : '';
    case 'max': return nums.length ? fmt(Math.max(...nums)) : '';
    case 'range': return nums.length ? fmt(Math.max(...nums) - Math.min(...nums)) : '';
    case 'median': { const s = nums.toSorted((a, b) => a - b); return s.length ? fmt((s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2) : ''; }
    default: return '';
  }
}
