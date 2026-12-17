import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, Ellipsis, Filter, GripVertical, Layers, Pencil, Plus, SlidersHorizontal, Trash2, Upload, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSend, useUsers } from '../api';
import { Menu, MenuItem } from '../fields';
import { Dialog, NameDialog, Popover } from '../ui';
import { Cell, Pill, TextCell, buttonPatch } from './cells';
import { ROLLUPS, useComputedRows, useTargets } from './compute';
import { CsvImport } from './CsvImport';
import { CALCS, COLORS, CONDITIONS, PROP_LABELS, TITLE, VIEW_LABELS, calcOptions, calcValue, cellText, conditionKind, dateKey, groupRows, groupable, groupableAny, isComputed, isDerived, needsValue, newId, optionOf, shownProps, today, valueOf, visibleRows } from './dbModel';
import type { ViewProps } from './dbViewTypes';
import { ChartSettings, ChartView, FeedView, FormView, TimelineView } from './DbViews';
import { useDocPage, useDocRows, useDocTree, type DateValue, type DbDef, type DocPage, type DocRow, type Prop, type PropType, type Rule, type RowTemplate, type View, type ViewType } from './docsApi';
import { DocIcon } from './DocIcon';
import { parse } from './formula';
import { csvEscape, download, safeName } from './markdown';
import { Peek } from './Peek';

const VIEW_TYPES = Object.keys(VIEW_LABELS) as ViewType[];
const MAX_CALENDAR_SPAN = 62;

export function DatabaseView({ page, initialView, onView }: { page: DocPage; initialView?: string; onView?: (viewId: string) => void }) {
  const db = page.db!;
  const raw = useDocRows(page.id).data ?? [];
  const { rows: all, errors } = useComputedRows(db, raw);
  const targets = useTargets(db);
  const send = useSend();
  const users = useUsers().data ?? [];
  const [viewId, pickView] = useState(db.views.some((v) => v.id === initialView) ? initialView! : db.views[0].id);
  const setViewId = (id: string) => { pickView(id); onView?.(id); };
  const [naming, setNaming] = useState<{ title: string; initial?: string; submit: (name: string) => void } | null>(null);
  const [editing, setEditing] = useState<Prop | null>(null);
  const [importing, setImporting] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  const view = db.views.find((v) => v.id === viewId) ?? db.views[0];
  const shown = visibleRows(all, view, db);

  const saveDb = (next: DbDef) => send.mutate(['PATCH', `docs/pages/${page.id}`, { db: next }]);
  const setView = (patch: Partial<View>) => saveDb({ ...db, views: db.views.map((v) => (v.id === view.id ? { ...v, ...patch } : v)) });
  const addView = (type: ViewType) => {
    const next: View = { id: newId(), name: VIEW_LABELS[type], type };
    if (type === 'board') next.groupBy = db.props.find(groupable)?.id;
    if (type === 'calendar' || type === 'timeline') next.dateProp = db.props.find((p) => p.type === 'date')?.id;
    if (type === 'chart') next.chart = { kind: 'bar', x: db.props.find(groupable)?.id ?? '', agg: 'count' };
    saveDb({ ...db, views: [...db.views, next] });
    setViewId(next.id);
  };
  const newRow = (props: Record<string, unknown> = {}, extra: { title?: string; content?: string } = {}) => send.mutate(['POST', 'docs/pages', { parentId: page.id, title: extra.title ?? '', props, ...(extra.content ? { content: extra.content } : {}) }]);
  const run = (row: DocRow, prop: Prop) => send.mutate(['PATCH', `docs/pages/${row.id}`, { props: buttonPatch(prop, row) }]);
  const templates = db.templates ?? [];
  const fromTemplate = (t: RowTemplate) => newRow(t.props, { title: t.title, content: t.content });
  const setValue = (row: DocRow, prop: Prop, value: unknown) => send.mutate(['PATCH', `docs/pages/${row.id}`, { props: { [prop.id]: value } }]);
  const setTitle = (row: DocRow, title: string) => send.mutate(['PATCH', `docs/pages/${row.id}`, { title }]);
  const removeRow = (row: DocRow) => send.mutate(['DELETE', `docs/pages/${row.id}`]);

  const saveProp = (prop: Prop) => {
    const exists = db.props.some((p) => p.id === prop.id);
    saveDb({ ...db, props: exists ? db.props.map((p) => (p.id === prop.id ? prop : p)) : [...db.props, prop] });
  };
  const removeProp = (id: string) => saveDb({
    ...db,
    props: db.props.filter((p) => p.id !== id),
    views: db.views.map((v) => ({
      ...v,
      hidden: v.hidden?.filter((h) => h !== id),
      sorts: v.sorts?.filter((s) => s.prop !== id),
      filter: v.filter && { ...v.filter, rules: v.filter.rules.filter((r) => r.prop !== id) },
      calc: v.calc && Object.fromEntries(Object.entries(v.calc).filter(([k]) => k !== id)),
      groupBy: v.groupBy === id ? (v.type === 'board' ? db.props.find((p) => p.id !== id && groupable(p))?.id : undefined) : v.groupBy,
      dateProp: v.dateProp === id ? db.props.find((p) => p.id !== id && p.type === 'date')?.id : v.dateProp,
    })),
  });

  const exportCsv = () => {
    const props = shownProps(view, db);
    const titleOf = (p: Prop, id: number) => targets.map.get(p.target ?? -1)?.rows.find((r) => r.id === id)?.title ?? String(id);
    const lines = [['Title', ...props.map((p) => p.name)], ...shown.map((r) => [r.title, ...props.map((p) => cellText(r, p, users, titleOf))])];
    download(`${safeName(page.title)}.csv`, `﻿${lines.map((l) => l.map(csvEscape).join(',')).join('\r\n')}\r\n`, 'text/csv');
  };

  const common: ViewProps = { page, db, view, rows: shown, all, errors, setView, setValue, setTitle, removeRow, newRow, run, open: (r: DocRow) => setPeek(r.code) };
  return (
    <div className="db">
      <div className="db-bar">
        <div className="db-tabs" role="tablist">
          {db.views.map((v) => (
            <div key={v.id} className={`db-tab${v.id === view.id ? ' on' : ''}`}>
              <button role="tab" aria-selected={v.id === view.id} onClick={() => setViewId(v.id)}>{v.name}</button>
              {v.id === view.id && (
                <Popover label="View menu" className="side-action" button={<Ellipsis size={14} />} width={190}>
                  {(close) => (
                    <Menu>
                      <MenuItem onClick={() => { close(); setNaming({ title: 'Rename view', initial: v.name, submit: (name) => saveDb({ ...db, views: db.views.map((x) => (x.id === v.id ? { ...x, name } : x)) }) }); }}><Pencil size={14} /> Rename</MenuItem>
                      <MenuItem onClick={() => { close(); const copy = { ...v, id: newId(), name: `${v.name} (copy)` }; saveDb({ ...db, views: [...db.views, copy] }); setViewId(copy.id); }}><Copy size={14} /> Duplicate</MenuItem>
                      {db.views.length > 1 && <MenuItem onClick={() => { close(); saveDb({ ...db, views: db.views.filter((x) => x.id !== v.id) }); setViewId(db.views.find((x) => x.id !== v.id)!.id); }}><Trash2 size={14} /> Delete</MenuItem>}
                    </Menu>
                  )}
                </Popover>
              )}
            </div>
          ))}
          <Popover label="Add view" className="side-action" button={<Plus size={14} />} width={170}>
            {(close) => <Menu title="Add view">{VIEW_TYPES.map((t) => <MenuItem key={t} onClick={() => { close(); addView(t); }}>{VIEW_LABELS[t]}</MenuItem>)}</Menu>}
          </Popover>
        </div>
        <span className="grow" />
        {view.type === 'board' && (
          <label className="db-select">Group by
            <select aria-label="Group by" value={view.groupBy ?? ''} onChange={(e) => setView({ groupBy: e.target.value })}>
              {db.props.filter(groupable).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        {view.type === 'calendar' && (
          <label className="db-select">Date
            <select aria-label="Date property" value={view.dateProp ?? ''} onChange={(e) => setView({ dateProp: e.target.value })}>
              {db.props.filter((p) => p.type === 'date').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        {(view.type === 'table' || view.type === 'list') && (
          <Popover label="Group" className="btn" button={<><Layers size={14} /> Group{view.groupBy ? ' · 1' : ''}</>} width={240}>
            {(close) => (
              <Menu title="Group by">
                <MenuItem selected={!view.groupBy} onClick={() => { close(); setView({ groupBy: undefined }); }}>None</MenuItem>
                {db.props.filter(groupableAny).map((p) => <MenuItem key={p.id} selected={view.groupBy === p.id} onClick={() => { close(); setView({ groupBy: p.id }); }}>{p.name}</MenuItem>)}
              </Menu>
            )}
          </Popover>
        )}
        {view.type === 'chart' && <ChartSettings db={db} view={view} setView={setView} />}
        <Popover label="Filter" className="btn" button={<><Filter size={14} /> Filter{view.filter?.rules.length ? ` · ${view.filter.rules.length}` : ''}</>} width={460}>
          {() => <FilterEditor db={db} view={view} setView={setView} users={users} />}
        </Popover>
        <Popover label="Sort" className="btn" button={<><ArrowDown size={14} /> Sort{view.sorts?.length ? ` · ${view.sorts.length}` : ''}</>} width={340}>
          {() => <SortEditor db={db} view={view} setView={setView} />}
        </Popover>
        <Popover label="Properties" className="btn" button={<><SlidersHorizontal size={14} /> Properties</>} width={290}>
          {(close) => (
            <div className="menu">
              <div className="menu-title">Show in this view</div>
              {db.props.map((p) => (
                <div key={p.id} className="prop-row">
                  <label className="grow"><input type="checkbox" checked={!(view.hidden ?? []).includes(p.id)} onChange={(e) => setView({ hidden: e.target.checked ? (view.hidden ?? []).filter((h) => h !== p.id) : [...(view.hidden ?? []), p.id] })} /> {p.name}</label>
                  <button className="side-action" aria-label={`Edit ${p.name}`} title="Edit" onClick={() => { close(); setEditing(p); }}><Pencil size={13} /></button>
                </div>
              ))}
              <MenuItem onClick={() => { close(); setEditing({ id: newId(), name: '', type: 'text' }); }}><Plus size={14} /> Add property</MenuItem>
            </div>
          )}
        </Popover>
        <button className="btn icon" aria-label="Import CSV" title="Import CSV" onClick={() => setImporting(true)}><Upload size={15} /></button>
        <button className="btn icon" aria-label="Export CSV" title="Export CSV" onClick={exportCsv}><Download size={15} /></button>
        <div className="db-new">
          <button className="btn primary" onClick={() => newRow()}>New</button>
          <Popover label="Row templates" className="btn primary caret" button={<ChevronDown size={14} />} width={240}>
            {(close) => (
              <Menu title="Row templates">
                {templates.length === 0 && <p className="muted menu-note">Save a row as a template from its page menu.</p>}
                {templates.map((t) => (
                  <div key={t.id} className="prop-row">
                    <button className="menu-item grow" onClick={() => { close(); fromTemplate(t); }}>{t.name}</button>
                    <button className="side-action" aria-label={`Delete template ${t.name}`} title="Delete template" onClick={() => saveDb({ ...db, templates: templates.filter((x) => x.id !== t.id) })}><Trash2 size={13} /></button>
                  </div>
                ))}
              </Menu>
            )}
          </Popover>
        </div>
      </div>
      {view.type === 'table' && <TableView {...common} />}
      {view.type === 'board' && <BoardView {...common} />}
      {view.type === 'list' && <ListView {...common} />}
      {view.type === 'gallery' && <GalleryView {...common} />}
      {view.type === 'calendar' && <CalendarView {...common} />}
      {view.type === 'timeline' && <TimelineView {...common} />}
      {view.type === 'chart' && <ChartView {...common} />}
      {view.type === 'form' && <FormView {...common} />}
      {view.type === 'feed' && <FeedView {...common} />}
      {naming && <NameDialog {...naming} close={() => setNaming(null)} />}
      {editing && <PropEditor prop={editing} db={db} isNew={!db.props.some((p) => p.id === editing.id)} save={saveProp} remove={removeProp} close={() => setEditing(null)} />}
      {importing && <CsvImport page={page} db={db} rows={raw} close={() => setImporting(false)} />}
      {peek && <Peek code={peek} close={() => setPeek(null)} />}
    </div>
  );
}

const Empty = () => <p className="muted db-empty">No rows. Press New to add one.</p>;

const DONE = /done|complete|finished|완료|끝/i;
/** 상태 속성이 "완료"류이면 끝난 행으로 본다. 상태가 없으면 아무것도 끝난 것이 아니다. */
const isDone = (row: DocRow, db: DbDef) => db.props.some((p) => p.type === 'status' && DONE.test(optionOf(p, row.props[p.id])?.name ?? ''));
export const PARENT = '_parent';
export const DEPS = '_deps';

function TableView({ page, db, view, rows, all, errors, setView, setValue, setTitle, removeRow, newRow, run, open }: ViewProps) {
  const send = useSend();
  const props = shownProps(view, db);
  const groupProp = db.props.find((p) => p.id === view.groupBy && groupableAny(p));
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);
  const reorder = !view.sorts?.length && !groupProp;
  const collapsed = view.collapsed ?? [];
  const visible = new Set(rows.map((r) => r.id));
  const childrenOf = (list: DocRow[]) => {
    const ids = new Set(list.map((r) => r.id));
    const kids = new Map<number, DocRow[]>();
    const top: DocRow[] = [];
    for (const r of list) {
      const parent = r.props[PARENT] as number | undefined;
      if (parent && ids.has(parent) && parent !== r.id) kids.set(parent, [...(kids.get(parent) ?? []), r]);
      else top.push(r);
    }
    return { kids, top };
  };
  const move = (id: number, target: DocRow) => {
    const order = rows.filter((r) => r.id !== id);
    const index = order.findIndex((r) => r.id === target.id);
    send.mutate(['PATCH', `docs/pages/${id}/move`, { parentId: page.id, afterId: order[index - 1]?.id ?? null }]);
  };

  const renderRows = (list: DocRow[], depth: number, kids: Map<number, DocRow[]>): ReactNode[] => list.flatMap((r) => {
    const sub = kids.get(r.id) ?? [];
    const blockers = ((r.props[DEPS] as number[] | undefined) ?? []).map((id) => all.find((x) => x.id === id)).filter((x): x is DocRow => !!x && !isDone(x, db));
    return [
      <tr key={r.id} className={overId === r.id && dragId !== r.id ? 'drop' : ''}
        onDragOver={(e) => { if (dragId !== null) { e.preventDefault(); setOverId(r.id); } }}
        onDrop={(e) => { e.preventDefault(); if (dragId !== null && dragId !== r.id) move(dragId, r); setDragId(null); setOverId(null); }}>
        <td className="db-title-cell" style={{ paddingLeft: 4 + depth * 18 }}>
          {reorder && <span className="db-handle" draggable aria-label={`Drag ${r.title || 'Untitled'}`} onDragStart={(e) => { setDragId(r.id); e.dataTransfer.setData('text/plain', String(r.id)); }} onDragEnd={() => { setDragId(null); setOverId(null); }}><GripVertical size={13} /></span>}
          <button className="side-action" aria-label={`${closed.has(r.id) ? 'Expand' : 'Collapse'} sub-items of ${r.title || 'Untitled'}`} style={{ visibility: sub.length ? 'visible' : 'hidden' }}
            onClick={() => setClosed((c) => { const n = new Set(c); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })}>{closed.has(r.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}</button>
          <TextCell label="Title" value={r.title} onSave={(t) => setTitle(r, t)} />
          {sub.length > 0 && <span className="chip" title="Sub-items">{sub.length}</span>}
          {blockers.length > 0 && <span className="chip chip-blocked" title={`Blocked by ${blockers.map((b) => b.title || 'Untitled').join(', ')}`}>Blocked · {blockers.length}</span>}
          <button className="side-action on-hover" aria-label={`Add sub-item to ${r.title || 'Untitled'}`} title="Add sub-item" onClick={() => newRow({ [PARENT]: r.id })}><Plus size={13} /></button>
          <button className="db-open" aria-label={`Open ${r.title || 'Untitled'}`} onClick={() => open(r)}>Open</button>
        </td>
        {props.map((p) => <td key={p.id}><Cell row={r} prop={p} error={errors.get(r.id)?.[p.id]} onChange={isComputed(p) ? () => {} : (v) => setValue(r, p, v)} onRun={() => run(r, p)} /></td>)}
        <td className="db-end"><button className="side-action" aria-label={`Delete ${r.title || 'Untitled'}`} title="Move to trash" onClick={() => removeRow(r)}><Trash2 size={14} /></button></td>
      </tr>,
      ...(closed.has(r.id) ? [] : renderRows(sub, depth + 1, kids)),
    ];
  });

  const groups = groupProp ? groupRows(rows, groupProp) : [{ key: '__all', label: '', rows, option: undefined }];
  const cols = props.length + 2;
  void visible;
  return (
    <div className="db-table-wrap">
      <table className="db-table">
        <thead><tr><th>Title</th>{props.map((p) => <th key={p.id}>{p.name}</th>)}<th className="db-end" /></tr></thead>
        {groups.map((g) => {
          const { kids, top } = childrenOf(g.rows);
          const off = collapsed.includes(g.key);
          return (
            <tbody key={g.key}>
              {groupProp && (
                <tr className="db-group">
                  <td colSpan={cols}>
                    <button className="db-group-head" aria-expanded={!off} onClick={() => setView({ collapsed: off ? collapsed.filter((k) => k !== g.key) : [...collapsed, g.key] })}>
                      {off ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                      {g.option ? <Pill option={g.option} /> : <span className={g.key ? '' : 'muted'}>{g.label}</span>}
                      <span className="count">{g.rows.length}</span>
                    </button>
                  </td>
                </tr>
              )}
              {!off && renderRows(top, 0, kids)}
            </tbody>
          );
        })}
        <tfoot>
          <tr>
            <td><CalcPick label="Title" options={[['', 'None'], ['count', 'Count all']]} value={view.calc?.[TITLE] ?? ''} onChange={(c) => setView({ calc: { ...view.calc, [TITLE]: c } })} result={calcValue(rows, undefined, view.calc?.[TITLE] ?? '')} /></td>
            {props.map((p) => { const opts = calcOptions(p); const cur = view.calc?.[p.id] ?? ''; return <td key={p.id}>{isComputed(p) && p.type === 'button' ? null : <CalcPick label={p.name} options={opts} value={cur} onChange={(c) => setView({ calc: { ...view.calc, [p.id]: c } })} result={calcValue(rows, p, cur)} />}</td>; })}
            <td />
          </tr>
        </tfoot>
      </table>
      {rows.length === 0 && <Empty />}
    </div>
  );
}

function CalcPick({ label, options, value, onChange, result }: { label: string; options: [string, string][]; value: string; onChange: (c: string) => void; result: string }) {
  void CALCS;
  return (
    <Popover label={`Calculate ${label}`} className="calc-pick" button={value ? <><span className="muted">{options.find((o) => o[0] === value)?.[1]}</span> <b>{result}</b></> : <span className="muted calc-none">Calculate</span>} width={200}>
      {(close) => <Menu>{options.map(([id, name]) => <MenuItem key={id} selected={id === value} onClick={() => { close(); onChange(id); }}>{name}</MenuItem>)}</Menu>}
    </Popover>
  );
}

/** 카드·목록 줄에 보이는 속성 값들 */
function Chips({ row, db, view, skip }: { row: DocRow; db: DbDef; view: View; skip?: string }) {
  const users = useUsers().data ?? [];
  return (
    <>
      {shownProps(view, db).filter((p) => p.id !== skip && !isDerived(p) && p.type !== 'button' && p.type !== 'files').map((p) => {
        const v = valueOf(row, p);
        if (v === undefined || v === null || v === '' || v === false) return null;
        const option = optionOf(p, v);
        if ((p.type === 'select' || p.type === 'status') && option) return <Pill key={p.id} option={option} />;
        if (p.type === 'multi_select') return <span key={p.id}>{(v as string[]).map((id) => optionOf(p, id)).filter((o) => o).map((o) => <Pill key={o!.id} option={o!} />)}</span>;
        if (p.type === 'select' || p.type === 'status') return null;
        return <span key={p.id} className="chip">{p.type === 'checkbox' ? p.name : cellText(row, p, users)}</span>;
      })}
    </>
  );
}

function BoardView({ db, view, rows, setValue, newRow, open }: ViewProps) {
  const group = db.props.find((p) => p.id === view.groupBy && groupable(p)) ?? db.props.find(groupable);
  const [over, setOver] = useState<string | null>(null);
  if (!group) return <p className="muted db-empty">Add a Select or Status property to group this board.</p>;
  const columns: { id: string; name: ReactNode; label: string }[] = [
    ...(group.options ?? []).map((o) => ({ id: o.id, name: <Pill option={o} />, label: o.name })),
    { id: '', name: <span className="muted">No {group.name}</span>, label: `No ${group.name}` },
  ];
  const drop = (e: React.DragEvent, columnId: string) => {
    e.preventDefault();
    setOver(null);
    const row = rows.find((r) => r.id === Number(e.dataTransfer.getData('text/plain')));
    if (row && String(row.props[group.id] ?? '') !== columnId) setValue(row, group, columnId || null);
  };
  return (
    <div className="db-board">
      {columns.map((c) => {
        const here = rows.filter((r) => String(r.props[group.id] ?? '') === c.id);
        return (
          <div key={c.id || 'none'} className={`db-col${over === c.id ? ' over' : ''}`} role="group" aria-label={c.label} onDragOver={(e) => { e.preventDefault(); setOver(c.id); }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(e, c.id)}>
            <div className="db-col-head">{c.name} <span className="count">{here.length}</span><span className="grow" /><button className="side-action" aria-label={`Add row to ${c.label}`} onClick={() => newRow(c.id ? { [group.id]: c.id } : {})}><Plus size={14} /></button></div>
            {here.map((r) => (
              <div key={r.id} className="db-card" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', String(r.id))} onClick={() => open(r)}>
                <GripVertical size={12} className="db-grip" />
                <div className="db-card-title"><DocIcon icon={r.icon} /> {r.title || 'Untitled'}</div>
                <div className="db-card-chips"><Chips row={r} db={db} view={view} skip={group.id} /></div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function ListView({ db, view, rows, open }: ViewProps) {
  return (
    <div className="db-list">
      {rows.map((r) => <button key={r.id} className="db-list-row" onClick={() => open(r)}><span><DocIcon icon={r.icon} fallback="📄" /></span><span className="db-list-title">{r.title || 'Untitled'}</span><span className="db-card-chips"><Chips row={r} db={db} view={view} /></span></button>)}
      {rows.length === 0 && <Empty />}
    </div>
  );
}

function GalleryView({ db, view, rows, open }: ViewProps) {
  return (
    <div className="db-gallery">
      {rows.map((r) => (
        <button key={r.id} className="db-gcard" onClick={() => open(r)}>
          <div className="db-gcover"><DocIcon icon={r.icon} fallback="📄" size={40} /></div>
          <div className="db-card-title">{r.title || 'Untitled'}</div>
          <div className="db-card-chips"><Chips row={r} db={db} view={view} /></div>
        </button>
      ))}
      {rows.length === 0 && <Empty />}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function CalendarView({ db, view, rows, newRow, open }: ViewProps) {
  const prop = db.props.find((p) => p.id === view.dateProp && p.type === 'date') ?? db.props.find((p) => p.type === 'date');
  const [month, setMonth] = useState(() => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), 1); });
  if (!prop) return <p className="muted db-empty">Add a Date property to use the calendar.</p>;
  const byDay = new Map<string, DocRow[]>();
  for (const r of rows) {
    const d = r.props[prop.id] as DateValue | undefined;
    if (!d?.start) continue;
    const start = new Date(`${dateKey(d.start)}T00:00:00`);
    const end = new Date(`${dateKey(d.end ?? d.start)}T00:00:00`);
    for (let at = start, n = 0; at <= end && n < MAX_CALENDAR_SPAN; at = new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1), n++) {
      const k = keyOf(at);
      byDay.set(k, [...(byDay.get(k) ?? []), r]);
    }
  }
  const first = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
  const days = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
  const step = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div className="db-cal">
      <div className="db-cal-head">
        <button className="btn icon" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft size={15} /></button>
        <b>{month.toLocaleDateString(undefined, { year: 'numeric', month: 'long' })}</b>
        <button className="btn icon" aria-label="Next month" onClick={() => step(1)}><ChevronRight size={15} /></button>
        <button className="btn" onClick={() => { const t = new Date(); setMonth(new Date(t.getFullYear(), t.getMonth(), 1)); }}>Today</button>
      </div>
      <div className="db-cal-grid">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="db-cal-dow">{d}</div>)}
        {days.map((d) => {
          const k = keyOf(d);
          return (
            <div key={k} className={`db-cal-day${d.getMonth() !== month.getMonth() ? ' other' : ''}${k === today() ? ' today' : ''}`}>
              <div className="db-cal-num"><span>{d.getDate()}</span><button className="side-action on-hover" aria-label={`Add on ${k}`} onClick={() => newRow({ [prop.id]: { start: k } })}><Plus size={12} /></button></div>
              {(byDay.get(k) ?? []).map((r) => <button key={r.id} className="db-cal-chip" onClick={() => open(r)}>{r.title || 'Untitled'}</button>)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FilterEditor({ db, view, setView, users }: { db: DbDef; view: View; setView: (p: Partial<View>) => void; users: { id: number; name: string }[] }) {
  const filter = view.filter ?? { op: 'and' as const, rules: [] };
  const save = (next: typeof filter) => setView({ filter: next });
  const setRule = (i: number, rule: Rule) => save({ ...filter, rules: filter.rules.map((r, j) => (j === i ? rule : r)) });
  const choices = [{ id: TITLE, name: 'Title' } as { id: string; name: string }, ...db.props];
  return (
    <div className="menu filter-editor">
      {filter.rules.map((rule, i) => {
        const prop = db.props.find((p) => p.id === rule.prop);
        const kind = conditionKind(prop);
        const input = needsValue(rule.cond) && (
          kind === 'select' || kind === 'multi'
            ? (
              <select aria-label="Value" value={String(rule.value ?? '')} onChange={(e) => setRule(i, { ...rule, value: prop?.type === 'person' ? Number(e.target.value) : e.target.value })}>
                <option value="">—</option>
                {prop?.type === 'person' ? users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>) : (prop?.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            )
            : <input className="input" aria-label="Value" type={kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text'} value={String(rule.value ?? '')} onChange={(e) => setRule(i, { ...rule, value: e.target.value })} />
        );
        return (
          <div key={i} className="rule">
            {i === 0 ? <span className="muted">Where</span> : (
              <select aria-label="Combine" value={filter.op} onChange={(e) => save({ ...filter, op: e.target.value as 'and' | 'or' })}><option value="and">And</option><option value="or">Or</option></select>
            )}
            <select aria-label="Property" value={rule.prop} onChange={(e) => { const p = db.props.find((x) => x.id === e.target.value); setRule(i, { prop: e.target.value, cond: CONDITIONS[conditionKind(p)][0][0] }); }}>
              {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select aria-label="Condition" value={rule.cond} onChange={(e) => setRule(i, { ...rule, cond: e.target.value })}>
              {CONDITIONS[kind].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            {input}
            <button className="side-action" aria-label="Remove rule" onClick={() => save({ ...filter, rules: filter.rules.filter((_, j) => j !== i) })}><X size={14} /></button>
          </div>
        );
      })}
      <MenuItem onClick={() => save({ ...filter, rules: [...filter.rules, { prop: TITLE, cond: 'contains', value: '' }] })}><Plus size={14} /> Add filter</MenuItem>
      {filter.rules.length > 0 && <MenuItem onClick={() => setView({ filter: undefined })}><Trash2 size={14} /> Delete filter</MenuItem>}
    </div>
  );
}

function SortEditor({ db, view, setView }: { db: DbDef; view: View; setView: (p: Partial<View>) => void }) {
  const sorts = view.sorts ?? [];
  const save = (next: typeof sorts) => setView({ sorts: next.length ? next : undefined });
  const choices = [{ id: TITLE, name: 'Title' } as { id: string; name: string }, ...db.props];
  return (
    <div className="menu filter-editor">
      {sorts.map((s, i) => (
        <div key={i} className="rule">
          <select aria-label="Sort property" value={s.prop} onChange={(e) => save(sorts.map((x, j) => (j === i ? { ...x, prop: e.target.value } : x)))}>{choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <button className="btn icon" aria-label={s.dir === 'asc' ? 'Ascending' : 'Descending'} title={s.dir === 'asc' ? 'Ascending' : 'Descending'} onClick={() => save(sorts.map((x, j) => (j === i ? { ...x, dir: x.dir === 'asc' ? 'desc' : 'asc' } : x)))}>{s.dir === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />}</button>
          <button className="side-action" aria-label="Remove sort" onClick={() => save(sorts.filter((_, j) => j !== i))}><X size={14} /></button>
        </div>
      ))}
      <MenuItem onClick={() => save([...sorts, { prop: TITLE, dir: 'asc' }])}><Plus size={14} /> Add sort</MenuItem>
    </div>
  );
}

const ACTION_KINDS = [['set', 'Set to value'], ['clear', 'Clear'], ['today', 'Set to today'], ['increment', 'Add to number']] as const;

function PropEditor({ prop, db, isNew, save, remove, close }: { prop: Prop; db: DbDef; isNew: boolean; save: (p: Prop) => void; remove: (id: string) => void; close: () => void }) {
  const [name, setName] = useState(prop.name);
  const [type, setType] = useState<PropType>(prop.type);
  const [options, setOptions] = useState(prop.options ?? []);
  const [formula, setFormula] = useState(prop.formula ?? '');
  const [target, setTarget] = useState<number | undefined>(prop.target);
  const [via, setVia] = useState(prop.via ?? '');
  const [of, setOf] = useState(prop.of ?? TITLE);
  const [agg, setAgg] = useState(prop.agg ?? 'count');
  const [label, setLabel] = useState(prop.label ?? '');
  const [actions, setActions] = useState(prop.actions ?? []);
  const databases = (useDocTree().data ?? []).filter((p) => p.kind === 'database');
  const relations = db.props.filter((p) => p.type === 'relation' && p.target);
  const viaProp = relations.find((p) => p.id === via);
  const targetDb = useDocPage(type === 'rollup' && viaProp?.target ? String(viaProp.target) : undefined).data?.db;
  const hasOptions = type === 'select' || type === 'multi_select' || type === 'status';
  let formulaError = '';
  if (type === 'formula' && formula.trim()) { try { parse(formula); } catch (e) { formulaError = (e as Error).message; } }
  const submit = () => {
    if (!name.trim() || formulaError) return;
    const next: Prop = { id: prop.id, name: name.trim(), type };
    if (hasOptions) next.options = options.filter((o) => o.name.trim()).map((o) => ({ ...o, name: o.name.trim() }));
    if (type === 'formula') next.formula = formula;
    if (type === 'relation') next.target = target;
    if (type === 'rollup') { next.via = via; next.of = of; next.agg = agg; }
    if (type === 'button') { next.label = label.trim() || name.trim(); next.actions = actions; }
    save(next);
    close();
  };
  const others = db.props.filter((p) => p.id !== prop.id && !['formula', 'rollup', 'button', 'files', 'relation', 'created_time', 'edited_time'].includes(p.type));
  return (
    <Dialog title={isNew ? 'New property' : 'Edit property'} close={close}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className="field-label">Name<input className="input" autoFocus aria-label="Property name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field-label">Type
          <select className="input" aria-label="Property type" value={type} onChange={(e) => {
            const next = e.target.value as PropType;
            setType(next);
            if (next === 'status' && !options.length) setOptions([{ id: newId(), name: 'Not started', color: 'gray' }, { id: newId(), name: 'In progress', color: 'blue' }, { id: newId(), name: 'Done', color: 'green' }]);
          }}>
            {(Object.keys(PROP_LABELS) as PropType[]).map((t) => <option key={t} value={t}>{PROP_LABELS[t]}</option>)}
          </select>
        </label>
        {!isNew && type !== prop.type && <p className="muted">Existing values that do not fit the new type are hidden, not deleted.</p>}
        {hasOptions && (
          <div className="opt-edit">
            <div className="menu-title">Options</div>
            {options.map((o, i) => (
              <div key={o.id} className="rule">
                <input className="input" aria-label="Option name" maxLength={40} value={o.name} onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <select aria-label="Option color" value={o.color} onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))}>{COLORS.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                <button type="button" className="side-action" aria-label="Remove option" onClick={() => setOptions(options.filter((_, j) => j !== i))}><X size={14} /></button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setOptions([...options, { id: newId(), name: '', color: COLORS[options.length % COLORS.length] }])}><Plus size={14} /> Add option</button>
          </div>
        )}
        {type === 'formula' && (
          <label className="field-label">Formula
            <textarea className="input formula-input" aria-label="Formula" rows={3} spellCheck={false} placeholder={'prop("Price") * prop("Qty")'} value={formula} onChange={(e) => setFormula(e.target.value)} />
            {formulaError ? <span className="cell-error" role="alert">{formulaError}</span> : <span className="muted">prop("Name") reads a property. Try if(), concat(), round(), dateBetween(), map(), join(), sum() …</span>}
          </label>
        )}
        {type === 'relation' && (
          <label className="field-label">Database
            <select className="input" aria-label="Related database" value={target ?? ''} onChange={(e) => setTarget(e.target.value ? Number(e.target.value) : undefined)}>
              <option value="">—</option>
              {databases.map((d) => <option key={d.id} value={d.id}>{d.title || 'Untitled'}</option>)}
            </select>
          </label>
        )}
        {type === 'rollup' && (
          <>
            <label className="field-label">Relation
              <select className="input" aria-label="Rollup relation" value={via} onChange={(e) => { setVia(e.target.value); setOf(TITLE); }}>
                <option value="">{relations.length ? '—' : 'Add a Relation property first'}</option>
                {relations.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="field-label">Property
              <select className="input" aria-label="Rollup property" value={of} onChange={(e) => setOf(e.target.value)}>
                <option value={TITLE}>Title</option>
                {(targetDb?.props ?? []).filter((p) => p.type !== 'relation').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="field-label">Calculate
              <select className="input" aria-label="Rollup calculation" value={agg} onChange={(e) => setAgg(e.target.value)}>{ROLLUPS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
            </label>
          </>
        )}
        {type === 'button' && (
          <div className="opt-edit">
            <label className="field-label">Button label<input className="input" aria-label="Button label" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} /></label>
            <div className="menu-title">When pressed</div>
            {actions.map((a, i) => {
              const target = others.find((p) => p.id === a.prop);
              return (
                <div key={i} className="rule">
                  <select aria-label="Action" value={a.kind} onChange={(e) => setActions(actions.map((x, j) => (j === i ? { ...x, kind: e.target.value as typeof a.kind } : x)))}>{ACTION_KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
                  <select aria-label="Action property" value={a.prop} onChange={(e) => setActions(actions.map((x, j) => (j === i ? { ...x, prop: e.target.value, value: undefined } : x)))}>
                    <option value="">—</option>{others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  {a.kind === 'set' && (target?.type === 'select' || target?.type === 'status'
                    ? <select aria-label="Action value" value={String(a.value ?? '')} onChange={(e) => setActions(actions.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}><option value="">—</option>{(target.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
                    : target?.type === 'checkbox'
                      ? <select aria-label="Action value" value={String(a.value ?? 'true')} onChange={(e) => setActions(actions.map((x, j) => (j === i ? { ...x, value: e.target.value === 'true' ? true : null } : x)))}><option value="true">Checked</option><option value="false">Unchecked</option></select>
                      : <input className="input" aria-label="Action value" value={String(a.value ?? '')} onChange={(e) => setActions(actions.map((x, j) => (j === i ? { ...x, value: target?.type === 'number' ? Number(e.target.value) : e.target.value } : x)))} />)}
                  {a.kind === 'increment' && <input className="input" type="number" aria-label="Increment by" value={String(a.value ?? 1)} onChange={(e) => setActions(actions.map((x, j) => (j === i ? { ...x, value: Number(e.target.value) } : x)))} />}
                  <button type="button" className="side-action" aria-label="Remove action" onClick={() => setActions(actions.filter((_, j) => j !== i))}><X size={14} /></button>
                </div>
              );
            })}
            <button type="button" className="btn" onClick={() => setActions([...actions, { kind: 'set', prop: others[0]?.id ?? '' }])}><Plus size={14} /> Add action</button>
          </div>
        )}
        <div className="dialog-actions">
          {!isNew && <button type="button" className="btn" onClick={() => { if (confirm(`Delete property “${prop.name}”?`)) { remove(prop.id); close(); } }}>Delete</button>}
          <span className="grow" />
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button className="btn primary" disabled={!name.trim() || !!formulaError}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}
