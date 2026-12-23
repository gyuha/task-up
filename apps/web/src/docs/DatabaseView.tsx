import {
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Calendar as CalendarIcon,
  CheckSquare,
  ChevronDown,
  ClipboardList,
  Download,
  GanttChart,
  Hash,
  Kanban,
  LayoutGrid,
  List as ListIcon,
  Newspaper,
  Plus,
  Search,
  Table2,
  Trash2,
  Type,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { tr } from '../i18n';
import { useDocs } from './store';
import { SyncedInput } from './Synced';
import { STATUS_COLORS, stripHtml, uid, type DbProp, type DbPropType, type DbViewType, type OffidiaPage } from './types';

const VIEW_ICONS: Record<DbViewType, ReactNode> = {
  table: <Table2 size={13} />,
  board: <Kanban size={13} />,
  list: <ListIcon size={13} />,
  gallery: <LayoutGrid size={13} />,
  calendar: <CalendarIcon size={13} />,
  timeline: <GanttChart size={13} />,
  chart: <BarChart3 size={13} />,
  form: <ClipboardList size={13} />,
  feed: <Newspaper size={13} />,
};

const PROP_ICONS: Partial<Record<DbPropType, ReactNode>> = {
  title: <Type size={12} />,
  text: <Type size={12} />,
  number: <Hash size={12} />,
  select: <ChevronDown size={12} />,
  status: <span style={{ fontSize: 10 }}>◉</span>,
  date: <CalendarIcon size={12} />,
  checkbox: <CheckSquare size={12} />,
};

/** 기본 영어 이름(종류와 같은 이름)은 현재 언어로 보여 준다. 사용자가 바꾼 이름은 그대로 둔다. */
const DEFAULT_PROPS: Record<string, [string, string]> = {
  title: ['Name', 'dbName'], status: ['Status', 'dbStatus'], priority: ['Priority', 'dbPriority'], due: ['Due Date', 'dbDue'], done: ['Checked', 'dbChecked'],
};
/** 기본 속성의 영어 이름은 현재 언어로 보여 준다. */
const propLabel = (p: { id: string; name: string }) => {
  const d = DEFAULT_PROPS[p.id];
  return d && p.name === d[0] ? tr(d[1]) : p.name;
};

const DEFAULT_OPTS: Record<string, [string, string]> = {
  todo: ['To Do', 'stTodo'], doing: ['In Progress', 'stDoing'], done: ['Done', 'stDone'], high: ['High', 'prHigh'], med: ['Medium', 'prMed'], low: ['Low', 'prLow'],
};
const optLabel = (o: { id: string; name: string }) => {
  const d = DEFAULT_OPTS[o.id];
  return d && o.name === d[0] ? tr(d[1]) : o.name;
};

const viewLabel = (v: { name: string; type: string }) =>
  v.name.toLowerCase() === v.type ? tr(`v${v.type[0].toUpperCase()}${v.type.slice(1)}`) : v.name;

export function DatabaseView({ dbId }: { dbId: string }) {
  const { doc, collab, addPage, updatePage, setPeekPageId, setActivePageId, t } = useDocs();
  const dbPage = doc.pages.find((p) => p.id === dbId);
  const schema = dbPage?.db;

  const [viewId, setViewId] = useState<string>(
    () => schema?.views.find((v) => v.type === 'table')?.id ?? schema?.views[0]?.id ?? '',
  );
  const [search, setSearch] = useState('');
  const [sortProp, setSortProp] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [cellPicker, setCellPicker] = useState<{ rowId: string; prop: DbProp; x: number; y: number } | null>(null);
  const [propMenu, setPropMenu] = useState<{ prop: DbProp; x: number; y: number } | null>(null);
  const [formState, setFormState] = useState<Record<string, unknown>>({});
  const [formSent, setFormSent] = useState(false);

  const activeView = useMemo(
    () => schema?.views.find((v) => v.id === viewId) ?? schema?.views[0],
    [schema, viewId],
  );

  const rows = useMemo(() => {
    const raw = doc.pages.filter((p) => p.parent === dbId);
    const q = search.trim().toLowerCase();
    const filtered = q
      ? raw.filter((r) => {
          const t = (r.title || '').toLowerCase();
          const p = r.props ? Object.values(r.props).map(String).join(' ').toLowerCase() : '';
          return t.includes(q) || p.includes(q);
        })
      : raw;

    if (!sortProp) return filtered;
    return [...filtered].sort((a, b) => {
      const av = sortProp === 'title' ? a.title : String(a.props?.[sortProp] ?? '');
      const bv = sortProp === 'title' ? b.title : String(b.props?.[sortProp] ?? '');
      const cmp = av.localeCompare(bv);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [doc.pages, dbId, search, sortProp, sortDir]);

  if (!dbPage || !schema || !activeView) return null;

  const setRowProp = (rowId: string, propId: string, val: unknown) => {
    updatePage(rowId, (p) => {
      p.props = { ...(p.props ?? {}), [propId]: val };
    });
  };

  const addRow = (initialProps: Record<string, unknown> = {}, title = '') =>
    addPage(dbId, { title, props: initialProps, open: false });

  const addProperty = () => {
    const name = prompt('New property name:');
    if (!name?.trim()) return;
    updatePage(dbId, (p) => {
      if (!p.db) return;
      p.db.props.push({ id: uid('prop'), name: name.trim(), type: 'text', width: 140 });
    });
  };

  const deleteProperty = (propId: string) => {
    if (propId === 'title') return;
    updatePage(dbId, (p) => {
      if (!p.db) return;
      p.db.props = p.db.props.filter((x) => x.id !== propId);
    });
  };

  const exportCsv = () => {
    const header = schema.props.map((p) => `"${p.name.replace(/"/g, '""')}"`).join(',');
    const lines = rows.map((r) =>
      schema.props
        .map((p) => {
          const val = p.id === 'title' ? r.title : String(r.props?.[p.id] ?? '');
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(','),
    );
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dbPage.title || 'database'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderCell = (row: OffidiaPage, prop: DbProp) => {
    if (prop.type === 'title') {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 13 }}>{row.icon || '📄'}</span>
          <SyncedInput
            text={collab.textAt(row.id, 'title')}
            value={row.title}
            placeholder={t('untitled')}
            onValue={(title) => updatePage(row.id, (p) => { p.title = title; }, false)}
            style={{ border: 0, outline: 'none', background: 'transparent', color: 'inherit', fontWeight: 500, flex: 1, minWidth: 90 }}
          />
          <button className="of-db-open" onClick={() => setPeekPageId(row.id)}>{t('open')}</button>
        </div>
      );
    }

    const val = row.props?.[prop.id];
    if (prop.type === 'checkbox') {
      return (
        <input
          type="checkbox"
          checked={!!val}
          onChange={(e) => setRowProp(row.id, prop.id, e.target.checked)}
          style={{ width: 15, height: 15, accentColor: 'var(--accent)', cursor: 'pointer', verticalAlign: 'middle' }}
        />
      );
    }

    if (prop.type === 'select' || prop.type === 'status') {
      const opt = prop.options?.find((o) => o.id === val);
      return (
        <div
          style={{ minHeight: 22, cursor: 'pointer', display: 'flex', alignItems: 'center' }}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setCellPicker({ rowId: row.id, prop, x: r.left, y: r.bottom + 4 });
          }}
        >
          {opt ? (
            <span className={`of-pill${prop.type === 'status' ? ' st' : ''}`} data-c={opt.color}>
              {optLabel(opt)}
            </span>
          ) : (
            <span style={{ color: 'var(--faint)', fontSize: 11 }}>—</span>
          )}
        </div>
      );
    }

    if (prop.type === 'date') {
      return (
        <input
          type="date"
          value={String(val ?? '')}
          onChange={(e) => setRowProp(row.id, prop.id, e.target.value)}
          style={{ border: 0, background: 'transparent', color: 'inherit', fontSize: 12 }}
        />
      );
    }

    return (
      <input
        type={prop.type === 'number' ? 'number' : 'text'}
        value={String(val ?? '')}
        onChange={(e) => setRowProp(row.id, prop.id, e.target.value)}
        style={{ border: 0, outline: 'none', background: 'transparent', color: 'inherit', width: '100%' }}
      />
    );
  };

  const groupProp = schema.props.find((p) => p.id === (activeView.groupBy || 'status'))
    ?? schema.props.find((p) => p.type === 'status' || p.type === 'select');

  const dateProp = schema.props.find((p) => p.id === (activeView.dateProp || 'due'))
    ?? schema.props.find((p) => p.type === 'date');

  return (
    <div className="of-db">
      {/* Database Title Header (Offidia style) */}
      <div className="of-db-head">
        <span style={{ fontSize: 17 }}>{dbPage.icon || '📊'}</span>
        <SyncedInput
          className="of-db-title"
          text={collab.textAt(dbId, 'title')}
          value={dbPage.title}
          placeholder="Untitled Database"
          onValue={(title) => updatePage(dbId, (p) => { p.title = title; }, false)}
        />
        <button className="of-icon-btn" title="Open as full page" onClick={() => setActivePageId(dbId)}>
          <ArrowUpRight size={15} />
        </button>
      </div>

      {/* Single-row View Tabs & Tools Bar */}
      <div className="of-db-bar">
        <div className="of-db-tabs">
          {schema.views.map((v) => (
            <button
              key={v.id}
              className={`of-db-tab${v.id === activeView.id ? ' active' : ''}`}
              onClick={() => setViewId(v.id)}
            >
              {VIEW_ICONS[v.type]} {viewLabel(v)}
            </button>
          ))}
        </div>
        <div className="of-db-tools">
          <button
            className={`of-db-tool-btn${sortProp ? ' on' : ''}`}
            title="Sort"
            onClick={() => {
              if (!sortProp) { setSortProp('title'); setSortDir('asc'); }
              else if (sortDir === 'asc') setSortDir('desc');
              else setSortProp('');
            }}
          >
            <ArrowUpDown size={14} />
          </button>
          <label className="of-db-sbox" title="Search database">
            <Search size={14} />
            <input
              className={`of-db-search${search ? ' on' : ''}`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`${t('search')}…`}
            />
          </label>
          <button className="of-db-tool-btn" title="Export CSV" onClick={exportCsv}>
            <Download size={14} />
          </button>
          <button
            className="of-db-new-btn"
            onClick={() => {
              const row = addRow();
              setPeekPageId(row.id);
            }}
          >
            {t('new')}
          </button>
        </div>
      </div>

      {/* 1. TABLE VIEW */}
      {activeView.type === 'table' && (
        <div className="of-db-table-wrap">
          <table className="of-db-table">
            <thead>
              <tr>
                {schema.props.map((p) => (
                  <th
                    key={p.id}
                    style={{ cursor: 'pointer', minWidth: p.width ?? 120 }}
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setPropMenu({ prop: p, x: r.left, y: r.bottom + 4 });
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ color: 'var(--faint)', display: 'inline-flex' }}>{PROP_ICONS[p.type] ?? <Type size={12} />}</span>
                      <span>{propLabel(p)}</span>
                      {sortProp === p.id && <span style={{ color: 'var(--accent)', fontSize: 11 }}>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                    </div>
                  </th>
                ))}
                <th style={{ width: 38, textAlign: 'center' }}>
                  <button className="of-icon-btn" title="Add property" onClick={addProperty}><Plus size={14} /></button>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  {schema.props.map((p) => (
                    <td key={p.id}>{renderCell(row, p)}</td>
                  ))}
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 2 }}>
            <button className="of-db-add-row" onClick={() => addRow()}>
              <Plus size={14} /> {t('new')}
            </button>
            <span className="of-db-count">{rows.length} {t('count')}</span>
          </div>
        </div>
      )}

      {/* 2. BOARD VIEW */}
      {activeView.type === 'board' && groupProp && (
        <div className="of-board">
          {(groupProp.options ?? []).map((opt) => {
            const colRows = rows.filter((r) => r.props?.[groupProp.id] === opt.id);
            return (
              <div
                key={opt.id}
                className="of-board-col"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const rowId = e.dataTransfer.getData('text/plain');
                  if (rowId) setRowProp(rowId, groupProp.id, opt.id);
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 4px' }}>
                  <span className={`of-pill${groupProp.type === 'status' ? ' st' : ''}`} data-c={opt.color}>{optLabel(opt)}</span>
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>{colRows.length}</span>
                </div>
                {colRows.map((r) => (
                  <div
                    key={r.id}
                    className="of-board-card"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', r.id)}
                    onClick={() => setPeekPageId(r.id)}
                  >
                    <div style={{ fontWeight: 500 }}>{r.icon || '📄'} {r.title || t('untitled')}</div>
                    {r.props?.due ? (
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>📅 {String(r.props.due)}</div>
                    ) : null}
                  </div>
                ))}
                <button
                  className="of-db-add-row"
                  onClick={() => addRow({ [groupProp.id]: opt.id })}
                >
                  <Plus size={13} /> New
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* 3. LIST VIEW */}
      {activeView.type === 'list' && (
        <div style={{ padding: '4px 0' }}>
          {rows.map((r) => {
            const st = groupProp?.options?.find((o) => o.id === r.props?.[groupProp.id]);
            return (
              <div
                key={r.id}
                className="of-side-row"
                style={{ padding: '7px 8px', borderBottom: '1px solid var(--line)', borderRadius: 0 }}
                onClick={() => setPeekPageId(r.id)}
              >
                <span>{r.icon || '📄'}</span>
                <span className="of-row-title" style={{ fontWeight: 500 }}>{r.title || t('untitled')}</span>
                {st && <span className={`of-pill${groupProp?.type === 'status' ? ' st' : ''}`} data-c={st.color}>{optLabel(st)}</span>}
                {r.props?.due ? <span style={{ fontSize: 11, color: 'var(--muted)' }}>{String(r.props.due)}</span> : null}
              </div>
            );
          })}
        </div>
      )}

      {/* 4. GALLERY VIEW */}
      {activeView.type === 'gallery' && (
        <div className="of-gallery">
          {rows.map((r) => (
            <div key={r.id} className="of-board-card" onClick={() => setPeekPageId(r.id)}>
              <div style={{ height: 72, borderRadius: 4, background: 'var(--side)', padding: 8, fontSize: 11, color: 'var(--muted)', overflow: 'hidden' }}>
                {stripHtml(r.blocks[0]?.html) || 'Empty page'}
              </div>
              <div style={{ fontWeight: 600 }}>{r.icon || '📄'} {r.title || t('untitled')}</div>
            </div>
          ))}
        </div>
      )}

      {/* 5. CALENDAR VIEW */}
      {activeView.type === 'calendar' && (() => {
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth();
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const cells = Array.from({ length: firstDay + daysInMonth }, (_, i) => (i < firstDay ? null : i - firstDay + 1));
        return (
          <div>
            <div style={{ padding: '8px 4px', fontWeight: 600, fontSize: 13 }}>
              {now.toLocaleString('default', { month: 'long', year: 'numeric' })}
            </div>
            <div className="of-cal-grid">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} style={{ padding: '4px 6px', fontSize: 11, fontWeight: 600, color: 'var(--muted)', borderBottom: '1px solid var(--line)', borderRight: '1px solid var(--line)' }}>{d}</div>
              ))}
              {cells.map((day, idx) => {
                const iso = day ? `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '';
                const dayRows = day && dateProp ? rows.filter((r) => String(r.props?.[dateProp.id] ?? '').startsWith(iso)) : [];
                return (
                  <div key={idx} className="of-cal-cell">
                    {day && <div style={{ color: 'var(--muted)', marginBottom: 4 }}>{day}</div>}
                    {dayRows.map((r) => (
                      <div
                        key={r.id}
                        onClick={() => setPeekPageId(r.id)}
                        style={{ background: 'var(--b-blue)', color: 'var(--t-blue)', padding: '2px 5px', borderRadius: 4, marginBottom: 3, cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        {r.title || t('untitled')}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* 6. TIMELINE VIEW */}
      {activeView.type === 'timeline' && (
        <div style={{ padding: '12px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rows.map((r) => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 160, fontSize: 12, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.title || t('untitled')}
              </div>
              <div style={{ flex: 1, height: 24, background: 'var(--side)', borderRadius: 5, position: 'relative' }}>
                <div
                  onClick={() => setPeekPageId(r.id)}
                  style={{
                    position: 'absolute', left: '10%', width: '42%', height: '100%',
                    background: 'var(--b-blue)', color: 'var(--t-blue)', borderRadius: 5,
                    padding: '2px 8px', fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center',
                  }}
                >
                  {dateProp && r.props?.[dateProp.id] ? String(r.props[dateProp.id]) : 'No date'}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 7. CHART VIEW */}
      {activeView.type === 'chart' && groupProp && (() => {
        const counts = (groupProp.options ?? []).map((o) => ({
          ...o,
          count: rows.filter((r) => r.props?.[groupProp.id] === o.id).length,
        }));
        const max = Math.max(1, ...counts.map((c) => c.count));
        return (
          <div style={{ padding: '18px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {counts.map((c) => {
              const colors = STATUS_COLORS[c.color] ?? STATUS_COLORS.blue;
              return (
                <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 110, fontSize: 12 }}>{optLabel(c)}</div>
                  <div style={{ flex: 1, height: 22, background: 'var(--side)', borderRadius: 5, overflow: 'hidden' }}>
                    <div style={{ width: `${(c.count / max) * 100}%`, height: '100%', background: colors.fg, borderRadius: 5 }} />
                  </div>
                  <div style={{ width: 28, fontSize: 12, fontWeight: 600, textAlign: 'right' }}>{c.count}</div>
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* 8. FORM VIEW */}
      {activeView.type === 'form' && (
        <form
          style={{ padding: '16px 0', maxWidth: 480, display: 'flex', flexDirection: 'column', gap: 12 }}
          onSubmit={(e) => {
            e.preventDefault();
            const title = String(formState.title ?? '');
            const props = { ...formState };
            delete props.title;
            addRow(props, title);
            setFormState({});
            setFormSent(true);
            setTimeout(() => setFormSent(false), 2500);
          }}
        >
          {schema.props.map((p) => (
            <label key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              <span style={{ color: 'var(--muted)', fontWeight: 500 }}>{propLabel(p)}</span>
              {p.type === 'select' || p.type === 'status' ? (
                <select
                  value={String(formState[p.id] ?? '')}
                  onChange={(e) => setFormState((s) => ({ ...s, [p.id]: e.target.value }))}
                  style={{ padding: '7px 9px', border: '1px solid var(--line)', borderRadius: 6, background: 'var(--bg)', color: 'var(--fg)' }}
                >
                  <option value="">Select…</option>
                  {p.options?.map((o) => <option key={o.id} value={o.id}>{optLabel(o)}</option>)}
                </select>
              ) : p.type === 'checkbox' ? (
                <input
                  type="checkbox"
                  checked={!!formState[p.id]}
                  onChange={(e) => setFormState((s) => ({ ...s, [p.id]: e.target.checked }))}
                />
              ) : (
                <input
                  type={p.type === 'date' ? 'date' : p.type === 'number' ? 'number' : 'text'}
                  required={p.type === 'title'}
                  value={String(formState[p.id] ?? '')}
                  onChange={(e) => setFormState((s) => ({ ...s, [p.id]: e.target.value }))}
                  style={{ padding: '7px 9px', border: '1px solid var(--line)', borderRadius: 6, background: 'var(--bg)', color: 'var(--fg)' }}
                />
              )}
            </label>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="submit" className="of-db-new-btn" style={{ marginLeft: 0, padding: '6px 14px' }}>Submit</button>
            {formSent && <span style={{ color: 'var(--ok)', fontSize: 12 }}>✓ Added to database</span>}
          </div>
        </form>
      )}

      {/* 9. FEED VIEW */}
      {activeView.type === 'feed' && (
        <div style={{ padding: '12px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map((r) => (
            <div key={r.id} className="of-board-card" onClick={() => setPeekPageId(r.id)}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{r.icon || '📄'} {r.title || t('untitled')}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                {r.blocks.map((b) => stripHtml(b.html)).filter(Boolean).join(' ').slice(0, 180) || 'No content yet.'}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--faint)' }}>Updated {new Date(r.updated).toLocaleDateString()}</div>
            </div>
          ))}
        </div>
      )}

      {/* Select / Status Cell Popover Picker */}
      {cellPicker && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setCellPicker(null)} />
          <div
            className="of-popover"
            style={{ left: Math.min(cellPicker.x, window.innerWidth - 200), top: Math.min(cellPicker.y, window.innerHeight - 220), minWidth: 180 }}
          >
            {(cellPicker.prop.options ?? []).map((o) => (
              <button
                key={o.id}
                className="of-menu-item"
                onClick={() => {
                  setRowProp(cellPicker.rowId, cellPicker.prop.id, o.id);
                  setCellPicker(null);
                }}
              >
                <span className={`of-pill${cellPicker.prop.type === 'status' ? ' st' : ''}`} data-c={o.color}>
                  {optLabel(o)}
                </span>
              </button>
            ))}
            <div className="of-menu-sep" />
            <button
              className="of-menu-item"
              style={{ color: 'var(--muted)' }}
              onClick={() => {
                setRowProp(cellPicker.rowId, cellPicker.prop.id, '');
                setCellPicker(null);
              }}
            >
              {t('clear')}
            </button>
          </div>
        </>
      )}

      {/* Column Header Property Menu */}
      {propMenu && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setPropMenu(null)} />
          <div
            className="of-popover"
            style={{ left: Math.min(propMenu.x, window.innerWidth - 220), top: Math.min(propMenu.y, window.innerHeight - 220), minWidth: 200 }}
          >
            <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>{propLabel(propMenu.prop)}</div>
            <button
              className="of-menu-item"
              onClick={() => { setSortProp(propMenu.prop.id); setSortDir('asc'); setPropMenu(null); }}
            >
              ↑ {t('sortAsc')}
            </button>
            <button
              className="of-menu-item"
              onClick={() => { setSortProp(propMenu.prop.id); setSortDir('desc'); setPropMenu(null); }}
            >
              ↓ {t('sortDesc')}
            </button>
            {propMenu.prop.id !== 'title' && (
              <>
                <div className="of-menu-sep" />
                <button
                  className="of-menu-item danger"
                  onClick={() => { deleteProperty(propMenu.prop.id); setPropMenu(null); }}
                >
                  <Trash2 size={14} /> {t('deleteProp')}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
