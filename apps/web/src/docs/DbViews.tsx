import { useState } from 'react';
import { useUsers } from '../api';
import { Popover } from '../ui';
import { Cell } from './cells';
import { groupRows, groupable, isComputed, shownProps } from './dbModel';
import type { ViewProps } from './dbViewTypes';
import { DocIcon } from './DocIcon';
import type { DateValue, DocRow } from './docsApi';

const PALETTE = ['#5b9bd5', '#6fbf9a', '#f0a35e', '#9a7fd1', '#e58fb5', '#e16259', '#f5d76e', '#9b9a97', '#9f6b53'];
const COLOR_HEX: Record<string, string> = { gray: '#9b9a97', brown: '#9f6b53', orange: '#f0a35e', yellow: '#f5d76e', green: '#6fbf9a', blue: '#5b9bd5', purple: '#9a7fd1', pink: '#e58fb5', red: '#e16259' };

const DAY = 864e5;
const parse = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00`);
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s: string, n: number) => key(new Date(parse(s).getTime() + n * DAY));
const diffDays = (a: string, b: string) => Math.round((parse(a).getTime() - parse(b).getTime()) / DAY);

// ---- 타임라인 -----------------------------------------------------------------------------

const SCALE_PX = { day: 40, week: 20, month: 8 } as const;

export function TimelineView({ db, view, rows, setView, setValue, open, newRow }: ViewProps) {
  const prop = db.props.find((p) => p.id === view.dateProp && p.type === 'date') ?? db.props.find((p) => p.type === 'date');
  const scale = view.scale ?? 'week';
  const px = SCALE_PX[scale];
  const [drag, setDrag] = useState<{ id: number; mode: 'move' | 'start' | 'end'; x: number; delta: number } | null>(null);
  const group = db.props.find((p) => p.type === 'status' || p.type === 'select');
  if (!prop) return <p className="muted db-empty">Add a Date property to use the timeline.</p>;

  const dated = rows.map((r) => ({ r, d: r.props[prop.id] as DateValue | undefined })).filter((x) => x.d?.start);
  const undated = rows.filter((r) => !(r.props[prop.id] as DateValue | undefined)?.start);
  const todayKey = key(new Date());
  const starts = dated.map((x) => x.d!.start.slice(0, 10)).concat(todayKey).sort();
  const ends = dated.map((x) => (x.d!.end ?? x.d!.start).slice(0, 10)).concat(todayKey).sort();
  const first = addDays(starts[0], -7), last = addDays(ends.at(-1)!, 14);
  const total = Math.max(diffDays(last, first) + 1, Math.ceil(900 / px));
  const days = Array.from({ length: total }, (_, i) => addDays(first, i));

  const range = (r: DocRow, d: DateValue) => {
    let s = d.start.slice(0, 10), e = (d.end ?? d.start).slice(0, 10);
    if (drag?.id === r.id) {
      if (drag.mode === 'move') { s = addDays(s, drag.delta); e = addDays(e, drag.delta); }
      else if (drag.mode === 'start') s = addDays(s, Math.min(drag.delta, diffDays(e, s)));
      else e = addDays(e, Math.max(drag.delta, -diffDays(e, s)));
    }
    return { s, e };
  };
  const finish = () => {
    if (!drag) return;
    const row = dated.find((x) => x.r.id === drag.id);
    setDrag(null);
    if (!row || drag.delta === 0) return;
    const { s, e } = range(row.r, row.d!);
    setValue(row.r, prop, e === s ? { start: s } : { start: s, end: e });
  };
  const colorOf = (r: DocRow) => {
    const o = group?.options?.find((x) => x.id === r.props[group.id]);
    return o ? COLOR_HEX[o.color] ?? PALETTE[0] : PALETTE[0];
  };
  const onMove = (e: React.PointerEvent) => { if (drag) setDrag({ ...drag, delta: Math.round((e.clientX - drag.x) / px) }); };
  const header = days.filter((d) => (scale === 'day' ? true : scale === 'week' ? parse(d).getDay() === 0 : d.endsWith('-01')));

  return (
    <div className="db-tl">
      <div className="db-tl-bar">
        <label className="db-select">Date
          <select aria-label="Date property" value={prop.id} onChange={(e) => setView({ dateProp: e.target.value })}>{db.props.filter((p) => p.type === 'date').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <div className="seg" role="group" aria-label="Scale">{(['day', 'week', 'month'] as const).map((s) => <button key={s} className={scale === s ? 'on' : ''} onClick={() => setView({ scale: s })}>{s[0].toUpperCase() + s.slice(1)}</button>)}</div>
      </div>
      <div className="db-tl-scroll" onPointerMove={onMove} onPointerUp={finish} onPointerCancel={() => setDrag(null)}>
        <div className="db-tl-canvas" style={{ width: total * px + 220 }}>
          <div className="db-tl-head" style={{ marginLeft: 220 }}>
            {header.map((d) => <span key={d} className="db-tl-tick" style={{ left: diffDays(d, first) * px }}>{scale === 'month' ? d.slice(0, 7) : d.slice(5)}</span>)}
          </div>
          <div className="db-tl-today" style={{ left: 220 + diffDays(todayKey, first) * px }} />
          {dated.map(({ r, d }) => {
            const { s, e } = range(r, d!);
            return (
              <div key={r.id} className="db-tl-row">
                <button className="db-tl-name ellipsis" onClick={() => open(r)}><DocIcon icon={r.icon} /> {r.title || 'Untitled'}</button>
                <div className="db-tl-lane" style={{ width: total * px }}>
                  <div className="db-tl-barx" role="button" aria-label={`Bar ${r.title || 'Untitled'}`} style={{ left: diffDays(s, first) * px, width: (diffDays(e, s) + 1) * px, background: colorOf(r) }}
                    onPointerDown={(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); setDrag({ id: r.id, mode: 'move', x: ev.clientX, delta: 0 }); }}
                    onDoubleClick={() => open(r)}>
                    <span className="db-tl-h l" onPointerDown={(ev) => { ev.stopPropagation(); ev.currentTarget.parentElement!.setPointerCapture(ev.pointerId); setDrag({ id: r.id, mode: 'start', x: ev.clientX, delta: 0 }); }} />
                    <span className="db-tl-t ellipsis">{r.title || 'Untitled'}</span>
                    <span className="db-tl-h r" onPointerDown={(ev) => { ev.stopPropagation(); ev.currentTarget.parentElement!.setPointerCapture(ev.pointerId); setDrag({ id: r.id, mode: 'end', x: ev.clientX, delta: 0 }); }} />
                  </div>
                </div>
              </div>
            );
          })}
          {undated.length > 0 && <div className="db-tl-undated"><b>No date</b>{undated.map((r) => (
            <span key={r.id} className="chip"><button onClick={() => open(r)}>{r.title || 'Untitled'}</button> <button aria-label={`Schedule ${r.title || 'Untitled'}`} title="Schedule today" onClick={() => setValue(r, prop, { start: todayKey })}>＋</button></span>
          ))}</div>}
        </div>
      </div>
      {dated.length === 0 && <p className="muted db-empty">No scheduled rows.{' '}<button className="link" onClick={() => newRow({ [prop.id]: { start: todayKey } })}>Add one for today</button></p>}
    </div>
  );
}

// ---- 차트 ---------------------------------------------------------------------------------

export const AGGS: [string, string][] = [['count', 'Count'], ['sum', 'Sum'], ['avg', 'Average'], ['min', 'Min'], ['max', 'Max']];

export function ChartView({ db, view, rows }: ViewProps) {
  const chart = view.chart ?? { kind: 'bar' as const, x: db.props.find(groupable)?.id ?? '', agg: 'count' };
  const xProp = db.props.find((p) => p.id === chart.x);
  const yProp = db.props.find((p) => p.id === chart.y);
  if (!xProp) return <p className="muted db-empty">Pick a property for the chart. Open the chart settings above.</p>;
  const groups = groupRows(rows, xProp).filter((g) => g.rows.length || g.option);
  const value = (rs: DocRow[]) => {
    if (chart.agg === 'count' || !yProp) return rs.length;
    const nums = rs.map((r) => Number(r.props[yProp.id])).filter((n) => !Number.isNaN(n));
    if (!nums.length) return 0;
    return chart.agg === 'sum' ? nums.reduce((a, b) => a + b, 0) : chart.agg === 'avg' ? nums.reduce((a, b) => a + b, 0) / nums.length : chart.agg === 'min' ? Math.min(...nums) : Math.max(...nums);
  };
  const data = groups.map((g, i) => ({ label: g.label || g.option?.name || '', v: value(g.rows), color: g.option ? COLOR_HEX[g.option.color] ?? PALETTE[i % 9] : PALETTE[i % 9] }));
  const max = Math.max(1, ...data.map((d) => d.v));
  const W = 640, H = 260, L = 40, B = 40, T = 12;
  const bw = (W - L) / Math.max(1, data.length);
  const fmt = (n: number) => String(Math.round(n * 100) / 100);
  if (data.length === 0) return <p className="muted db-empty">No data.</p>;
  if (chart.kind === 'pie') {
    const sum = data.reduce((a, d) => a + d.v, 0) || 1;
    let at = -Math.PI / 2;
    return (
      <div className="db-chart" role="img" aria-label="Pie chart">
        <svg viewBox="-110 -110 220 220" width={260} height={260}>
          {data.filter((d) => d.v > 0).map((d) => {
            const a = (d.v / sum) * Math.PI * 2, x1 = 100 * Math.cos(at), y1 = 100 * Math.sin(at);
            at += a;
            const x2 = 100 * Math.cos(at), y2 = 100 * Math.sin(at);
            return data.filter((x) => x.v > 0).length === 1
              ? <circle key={d.label} r={100} fill={d.color} />
              : <path key={d.label} d={`M0 0 L${x1} ${y1} A100 100 0 ${a > Math.PI ? 1 : 0} 1 ${x2} ${y2}Z`} fill={d.color} stroke="#fff" />;
          })}
        </svg>
        <ul className="db-legend">{data.map((d) => <li key={d.label}><i style={{ background: d.color }} />{d.label || 'No value'} <b>{fmt(d.v)}</b></li>)}</ul>
      </div>
    );
  }
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  return (
    <div className="db-chart" role="img" aria-label={chart.kind === 'line' ? 'Line chart' : 'Bar chart'}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W }}>
        {[0, 0.5, 1].map((t) => <g key={t}><line x1={L} x2={W} y1={y(max * t)} y2={y(max * t)} stroke="#eee" /><text x={L - 6} y={y(max * t) + 4} textAnchor="end" fontSize="11" fill="#888">{fmt(max * t)}</text></g>)}
        {chart.kind === 'bar' && data.map((d, i) => <g key={d.label + i}><rect x={L + i * bw + bw * 0.15} width={bw * 0.7} y={y(d.v)} height={H - B - y(d.v)} fill={d.color} rx={3}><title>{`${d.label || 'No value'}: ${fmt(d.v)}`}</title></rect><text x={L + i * bw + bw / 2} y={y(d.v) - 4} textAnchor="middle" fontSize="11" fill="#555">{fmt(d.v)}</text></g>)}
        {chart.kind === 'line' && (
          <>
            <polyline fill="none" stroke="#5b9bd5" strokeWidth={2} points={data.map((d, i) => `${L + i * bw + bw / 2},${y(d.v)}`).join(' ')} />
            {data.map((d, i) => <circle key={d.label + i} cx={L + i * bw + bw / 2} cy={y(d.v)} r={4} fill="#5b9bd5"><title>{`${d.label || 'No value'}: ${fmt(d.v)}`}</title></circle>)}
          </>
        )}
        {data.map((d, i) => <text key={`l${i}`} x={L + i * bw + bw / 2} y={H - B + 16} textAnchor="middle" fontSize="11" fill="#555">{(d.label || 'No value').slice(0, 12)}</text>)}
      </svg>
    </div>
  );
}

export function ChartSettings({ db, view, setView }: Pick<ViewProps, 'db' | 'view' | 'setView'>) {
  const chart = view.chart ?? { kind: 'bar' as const, x: db.props.find(groupable)?.id ?? '', agg: 'count' };
  const set = (patch: Partial<typeof chart>) => setView({ chart: { ...chart, ...patch } });
  return (
    <Popover label="Chart settings" className="btn" button="Chart settings" width={300}>
      {() => (
        <div className="menu filter-editor">
          <label className="field-label">Type<select className="input" aria-label="Chart type" value={chart.kind} onChange={(e) => set({ kind: e.target.value as typeof chart.kind })}><option value="bar">Bar</option><option value="line">Line</option><option value="pie">Pie</option></select></label>
          <label className="field-label">Group by<select className="input" aria-label="Chart group by" value={chart.x} onChange={(e) => set({ x: e.target.value })}><option value="">—</option>{db.props.filter((p) => !['files', 'button', 'relation', 'multi_select', 'person'].includes(p.type)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="field-label">Value<select className="input" aria-label="Chart value" value={chart.agg} onChange={(e) => set({ agg: e.target.value })}>{AGGS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
          {chart.agg !== 'count' && <label className="field-label">Of property<select className="input" aria-label="Chart value property" value={chart.y ?? ''} onChange={(e) => set({ y: e.target.value })}><option value="">—</option>{db.props.filter((p) => p.type === 'number' || p.type === 'rollup' || p.type === 'formula').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        </div>
      )}
    </Popover>
  );
}

// ---- 폼 -----------------------------------------------------------------------------------

export function FormView({ db, view, newRow, setView }: ViewProps) {
  const [title, setTitle] = useState('');
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [sent, setSent] = useState(false);
  const form = view.form ?? {};
  const props = shownProps(view, db).filter((p) => !isComputed(p) && p.type !== 'files');
  const required = form.required ?? [];
  const missing = !title.trim() || required.some((id) => { const v = values[id]; return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length); });
  const row = { title, props: values, createdAt: '', updatedAt: '' };
  return (
    <div className="db-form">
      <div className="db-form-head">
        <input className="doc-title form-title" aria-label="Form title" placeholder="Untitled form" value={form.title ?? ''} onChange={(e) => setView({ form: { ...form, title: e.target.value } })} />
        <input className="cell-input" aria-label="Form description" placeholder="Describe this form" value={form.description ?? ''} onChange={(e) => setView({ form: { ...form, description: e.target.value } })} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (missing) return; newRow(Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined)), { title: title.trim() }); setTitle(''); setValues({}); setSent(true); }}>
        <label className="form-field"><span>Title <i className="req">*</i></span><input className="input" aria-label="Title" value={title} onChange={(e) => { setTitle(e.target.value); setSent(false); }} /></label>
        {props.map((p) => (
          <div key={p.id} className="form-field">
            <span>{p.name}{required.includes(p.id) && <i className="req">*</i>}
              <label className="form-req"><input type="checkbox" checked={required.includes(p.id)} onChange={(e) => setView({ form: { ...form, required: e.target.checked ? [...required, p.id] : required.filter((x) => x !== p.id) } })} /> required</label></span>
            <Cell row={row} prop={p} onChange={(v) => { setValues({ ...values, [p.id]: v }); setSent(false); }} />
          </div>
        ))}
        <button className="btn primary" disabled={missing}>Submit</button>
        {sent && <p className="form-sent" role="status">Submitted. A new row was added.</p>}
      </form>
    </div>
  );
}

// ---- 피드 ---------------------------------------------------------------------------------

export function FeedView({ db, view, rows, open }: ViewProps) {
  const users = useUsers().data ?? [];
  const props = shownProps(view, db).filter((p) => !['files', 'button'].includes(p.type));
  return (
    <div className="db-feed">
      {rows.map((r) => (
        <article key={r.id} className="db-feed-card" tabIndex={0} onClick={() => open(r)} onKeyDown={(e) => { if (e.key === 'Enter') open(r); }}>
          <h3><DocIcon icon={r.icon} fallback="📄" /> {r.title || 'Untitled'}</h3>
          <div className="db-feed-props">{props.map((p) => { const v = r.props[p.id]; return v === undefined || v === null || v === '' || v === false ? null : <span key={p.id} className="db-feed-prop"><b>{p.name}</b><Cell row={r} prop={p} onChange={() => {}} /></span>; })}</div>
          {r.preview && <p className="db-feed-preview">{r.preview}</p>}
          <footer className="muted">Edited {new Date(r.updatedAt).toLocaleString()}{users.find((u) => u.id === r.updatedById) ? ` by ${users.find((u) => u.id === r.updatedById)!.name}` : ''}</footer>
        </article>
      ))}
      {rows.length === 0 && <p className="muted db-empty">No rows. Press New to add one.</p>}
    </div>
  );
}

