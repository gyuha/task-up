import { Paperclip, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useSend, useUsers } from '../api';
import { Avatar, Popover } from '../ui';
import { dateText, isComputed, optionOf, today, valueOf } from './dbModel';
import { docPath, useDocRows, type DateValue, type DbDef, type DocRow, type FileValue, type Option, type Prop } from './docsApi';

export const OPTION_BG: Record<string, string> = {
  gray: '#e3e2e0', brown: '#eee0da', orange: '#fadec9', yellow: '#fdecc8', green: '#dbeddb', blue: '#d3e5ef', purple: '#e8deee', pink: '#f5e0e9', red: '#ffe2dd',
};

export const Pill = ({ option }: { option: Option }) => <span className="opt-pill" style={{ background: OPTION_BG[option.color] ?? OPTION_BG.gray }}>{option.name}</span>;

/** 입력 중에는 로컬 값을 두고, 포커스를 잃을 때 바뀌었으면 한 번 저장한다. */
export function TextCell({ value, onSave, type = 'text', label }: { value: string; onSave: (v: string) => void; type?: string; label: string }) {
  const [text, setText] = useState(value);
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setText(value); }, [value, focus]);
  return (
    <input
      className="cell-input" type={type} aria-label={label} value={text}
      onFocus={() => setFocus(true)} onChange={(e) => setText(e.target.value)}
      onBlur={() => { setFocus(false); if (text !== value) onSave(text); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) (e.target as HTMLInputElement).blur(); }}
    />
  );
}

/** 속성 하나의 값을 보고 고치는 칸. 값이 없어지면 null을 넘긴다. */
type RowLike = { title: string; props: Record<string, unknown>; createdAt: string; updatedAt: string } & Partial<DocRow>;

/** 버튼 속성이 누르면 바꾸는 속성 값들 */
export function buttonPatch(prop: Prop, row: RowLike): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const a of prop.actions ?? []) {
    const now = a.prop in patch ? patch[a.prop] : row.props[a.prop];
    if (a.kind === 'set') patch[a.prop] = a.value ?? null;
    else if (a.kind === 'clear') patch[a.prop] = null;
    else if (a.kind === 'today') patch[a.prop] = { start: today() };
    else patch[a.prop] = (Number(now) || 0) + (Number(a.value) || 1);
  }
  return patch;
}

function RelationCell({ prop, value, onChange }: { prop: Prop; value: number[]; onChange: (v: unknown) => void }) {
  const rows = useDocRows(prop.target).data ?? [];
  const [q, setQ] = useState('');
  const chosen = value.map((id) => rows.find((r) => r.id === id)).filter((r): r is DocRow => !!r);
  if (!prop.target) return <span className="muted">Pick a database in the property settings</span>;
  return (
    <Popover label={prop.name} className="cell-pop" width={260} button={chosen.length ? chosen.map((r) => <span key={r.id} className="chip">{r.title || 'Untitled'}</span>) : <span className="muted">—</span>}>
      {() => (
        <div className="menu">
          <input className="input" autoFocus aria-label="Search rows" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          {rows.filter((r) => r.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 60).map((r) => (
            <label key={r.id} className="menu-item"><input type="checkbox" checked={value.includes(r.id)} onChange={(e) => { const next = e.target.checked ? [...value, r.id] : value.filter((x) => x !== r.id); onChange(next.length ? next : null); }} /> <span className="ellipsis">{r.title || 'Untitled'}</span></label>
          ))}
          {chosen.length > 0 && <div className="relation-open">{chosen.map((r) => <Link key={r.id} className="link" to={docPath(r)}>{r.title || 'Untitled'}</Link>)}</div>}
        </div>
      )}
    </Popover>
  );
}

function FilesCell({ rowId, value, onChange, label }: { rowId?: number; value: FileValue[]; onChange: (v: unknown) => void; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="cell-files">
      {value.map((f) => (
        <span key={f.id} className="chip file-chip"><a href={f.url} target="_blank" rel="noreferrer">{f.name}</a>
          <button type="button" className="side-action" aria-label={`Remove ${f.name}`} onClick={() => { const next = value.filter((x) => x.id !== f.id); onChange(next.length ? next : null); }}><X size={11} /></button></span>
      ))}
      {rowId && (
        <>
          <input ref={input} type="file" hidden aria-label={`${label} file`} onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            const form = new FormData();
            form.append('file', file);
            try { const up = await api<FileValue>('POST', `docs/pages/${rowId}/files`, form); onChange([...value, { id: up.id, name: up.name, mime: up.mime, url: up.url }]); } finally { setBusy(false); }
          }} />
          <button type="button" className="side-action" aria-label={`Add file to ${label}`} title="Add file" disabled={busy} onClick={() => input.current?.click()}><Paperclip size={13} /></button>
        </>
      )}
    </span>
  );
}

export function Cell({ row, prop, onChange, error, onRun }: { row: RowLike; prop: Prop; onChange: (value: unknown) => void; error?: string; onRun?: () => void }) {
  const users = useUsers().data ?? [];
  const v = valueOf(row as DocRow, prop);
  const label = prop.name;
  switch (prop.type) {
    case 'text': case 'url': case 'email': case 'phone':
      return <TextCell value={String(v ?? '')} label={label} type={prop.type === 'text' ? 'text' : prop.type === 'url' ? 'url' : prop.type === 'email' ? 'email' : 'tel'} onSave={(t) => onChange(t === '' ? null : t)} />;
    case 'number':
      return <TextCell value={v === undefined || v === null ? '' : String(v)} label={label} type="number" onSave={(t) => onChange(t === '' || Number.isNaN(Number(t)) ? null : Number(t))} />;
    case 'checkbox':
      return <input type="checkbox" className="cell-check" aria-label={label} checked={v === true} onChange={(e) => onChange(e.target.checked ? true : null)} />;
    case 'select': case 'status': {
      const option = optionOf(prop, v);
      return (
        <select className="cell-select" aria-label={label} value={option?.id ?? ''} style={option ? { background: OPTION_BG[option.color] } : undefined} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">—</option>
          {(prop.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      );
    }
    case 'multi_select': {
      const chosen = ((v as string[] | undefined) ?? []).filter((id) => optionOf(prop, id));
      return (
        <Popover label={label} className="cell-pop" width={220} button={chosen.length ? chosen.map((id) => <Pill key={id} option={optionOf(prop, id)!} />) : <span className="muted">—</span>}>
          {() => (
            <div className="menu">{(prop.options ?? []).map((o) => (
              <label key={o.id} className="menu-item"><input type="checkbox" checked={chosen.includes(o.id)} onChange={(e) => { const next = e.target.checked ? [...chosen, o.id] : chosen.filter((x) => x !== o.id); onChange(next.length ? next : null); }} /><Pill option={o} /></label>
            ))}{!(prop.options ?? []).length && <p className="muted">No options. Add them from the property menu.</p>}</div>
          )}
        </Popover>
      );
    }
    case 'person': {
      const chosen = (v as number[] | undefined) ?? [];
      return (
        <Popover label={label} className="cell-pop" width={220} button={chosen.length ? chosen.map((id) => { const u = users.find((x) => x.id === id); return u ? <Avatar key={id} user={u} size={20} /> : null; }) : <span className="muted">—</span>}>
          {() => (
            <div className="menu">{users.map((u) => (
              <label key={u.id} className="menu-item"><input type="checkbox" checked={chosen.includes(u.id)} onChange={(e) => { const next = e.target.checked ? [...chosen, u.id] : chosen.filter((x) => x !== u.id); onChange(next.length ? next : null); }} /><Avatar user={u} size={18} /> {u.name}</label>
            ))}</div>
          )}
        </Popover>
      );
    }
    case 'date': {
      const d = v as DateValue | undefined;
      return (
        <Popover label={label} className="cell-pop" width={240} button={d?.start ? <span>{dateText(d)}</span> : <span className="muted">—</span>}>
          {() => (
            <div className="menu date-pop">
              <label>Start<input className="input" type="date" aria-label={`${label} start`} value={d?.start ?? ''} onChange={(e) => onChange(e.target.value ? { start: e.target.value, ...(d?.end && d.end >= e.target.value ? { end: d.end } : {}) } : null)} /></label>
              <label>End<input className="input" type="date" aria-label={`${label} end`} value={d?.end ?? ''} min={d?.start} disabled={!d?.start} onChange={(e) => onChange({ start: d!.start, ...(e.target.value ? { end: e.target.value } : {}) })} /></label>
              {d?.start && <button className="btn" onClick={() => onChange(null)}>Clear</button>}
            </div>
          )}
        </Popover>
      );
    }
    case 'relation': return <RelationCell prop={prop} value={(v as number[] | undefined) ?? []} onChange={onChange} />;
    case 'files': return <FilesCell rowId={row.id} value={(v as FileValue[] | undefined) ?? []} onChange={onChange} label={label} />;
    case 'button': return <button type="button" className="btn cell-button" onClick={onRun}>{prop.label || prop.name}</button>;
    case 'formula': case 'rollup': {
      if (error) return <span className="cell-error" title={error}>⚠ {error}</span>;
      if (v === undefined || v === null) return <span className="muted">—</span>;
      if (typeof v === 'object' && !Array.isArray(v)) return <span>{dateText(v)}</span>;
      if (typeof v === 'boolean') return <input type="checkbox" className="cell-check" disabled checked={v} aria-label={label} readOnly />;
      return <span className="cell-computed">{typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : Array.isArray(v) ? v.join(', ') : String(v)}</span>;
    }
    case 'created_time': case 'edited_time':
      return <span className="muted">{String(v ?? '').slice(0, 16).replace('T', ' ')}</span>;
  }
}

/** 행 페이지 위쪽의 속성 목록 */
export function PropsPanel({ row, db, errors }: { row: RowLike & { id: number }; db: DbDef; errors?: Record<string, string> }) {
  const send = useSend();
  return (
    <div className="props-panel">
      {db.props.map((p) => (
        <div key={p.id} className="props-row">
          <span className="props-name">{p.name}</span>
          <div className="props-value">
            <Cell row={row} prop={p} error={errors?.[p.id]} onChange={isComputed(p) ? () => {} : (value) => send.mutate(['PATCH', `docs/pages/${row.id}`, { props: { [p.id]: value } }])} onRun={() => send.mutate(['PATCH', `docs/pages/${row.id}`, { props: buttonPatch(p, row) }])} />
          </div>
        </div>
      ))}
    </div>
  );
}
