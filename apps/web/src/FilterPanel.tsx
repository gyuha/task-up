import { Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useList } from './context';
import { MenuItem, PRIORITIES } from './fields';
import { Avatar, StatusIcon, TagChip } from './ui';
import { DUE_RANGES, FILTER_FIELDS, FILTER_OPS, NO_FILTERS, toggle, type FilterField, type FilterOp, type Filters, type Rule } from './viewSettings';

export function FilterPanel({ filters, setFilters }: { filters: Filters; setFilters: (f: Filters) => void }) {
  const { space, users } = useList();
  const { match, rules } = filters;
  const options: Record<FilterField, { value: number; label: ReactNode }[]> = {
    status: space.statuses.map((s) => ({ value: s.id, label: <><StatusIcon status={s} statuses={space.statuses} /> {s.name}</> })),
    assignee: users.map((u) => ({ value: u.id, label: <><Avatar user={u} /> {u.name}</> })),
    priority: PRIORITIES,
    tag: space.tags.map((t) => ({ value: t.id, label: <TagChip tag={t} /> })),
    dueDate: DUE_RANGES.map((label, value) => ({ value, label })),
  };
  const set = (index: number, rule: Rule) => setFilters({ ...filters, rules: rules.map((r, i) => (i === index ? rule : r)) });
  return (
    <div className="filters">
      <div className="filters-head">
        <b>Filters</b>
        {rules.length > 0 && <button type="button" className="link" onClick={() => setFilters(NO_FILTERS)}>Clear all</button>}
      </div>
      {rules.map((rule, i) => (
        <section key={i} className="rule" aria-label={`Filter ${i + 1}`}>
          <div className="rule-line">
            {i === 0 ? <span className="rule-join">Where</span> : (
              <select className="rule-join" aria-label="Match" value={match} onChange={(e) => setFilters({ ...filters, match: e.target.value as Filters['match'] })}>
                <option value="all">And</option><option value="any">Or</option>
              </select>
            )}
            <select className="grow" aria-label="Field" value={rule.field} onChange={(e) => set(i, { ...rule, field: e.target.value as FilterField, values: [] })}>
              {Object.entries(FILTER_FIELDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <select className="grow" aria-label="Operator" value={rule.op} onChange={(e) => set(i, { ...rule, op: e.target.value as FilterOp })}>
              {Object.entries(FILTER_OPS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <button type="button" className="tool" aria-label="Remove filter" onClick={() => setFilters({ ...filters, rules: rules.filter((_, x) => x !== i) })}><Trash2 size={14} /></button>
          </div>
          {(rule.op === 'is' || rule.op === 'isNot') && (
            <div className="rule-values">
              {options[rule.field].length === 0 && <p className="muted">Nothing to choose from yet.</p>}
              {options[rule.field].map(({ value, label }) => (
                <MenuItem key={value} selected={rule.values.includes(value)} onClick={() => set(i, { ...rule, values: toggle(rule.values, value) })}>{label}</MenuItem>
              ))}
            </div>
          )}
        </section>
      ))}
      <button type="button" className="menu-item" onClick={() => setFilters({ ...filters, rules: [...rules, { field: 'status', op: 'is', values: [] }] })}><Plus size={14} /> Add filter</button>
    </div>
  );
}
