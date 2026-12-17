import { useState } from 'react';
import { useSend, useUsers } from '../api';
import { Dialog } from '../ui';
import { COLORS, isComputed, newId } from './dbModel';
import type { DbDef, DocPage, DocRow, Option, Prop } from './docsApi';
import { parseCsv } from './markdown';

type Target = 'title' | 'skip' | 'new' | string;

const truthy = /^(true|yes|y|1|checked|✓|v|o)$/i;
const toDay = (s: string) => {
  const d = new Date(s.trim());
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** CSV 파일을 읽어 열마다 속성을 고르고, 새 행으로 더하거나 제목이 같은 행에 합친다. */
export function CsvImport({ page, db, rows, close }: { page: DocPage; db: DbDef; rows: DocRow[]; close: () => void }) {
  const send = useSend();
  const users = useUsers().data ?? [];
  const [table, setTable] = useState<string[][] | null>(null);
  const [map, setMap] = useState<Target[]>([]);
  const [mode, setMode] = useState<'append' | 'merge'>('append');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const targets = db.props.filter((p) => !isComputed(p) && !['files', 'relation'].includes(p.type));

  const load = async (file: File) => {
    const parsed = parseCsv(await file.text());
    if (parsed.length < 2) { setTable([]); return; }
    setTable(parsed);
    setMap(parsed[0].map((h, i) => {
      const name = h.trim().toLowerCase();
      if (i === 0 && ['title', 'name', '제목', '이름'].includes(name)) return 'title';
      if (['title', 'name', '제목', '이름'].includes(name) && !parsed[0].some((x, j) => j < i && ['title', 'name', '제목', '이름'].includes(x.trim().toLowerCase()))) return 'title';
      return targets.find((p) => p.name.trim().toLowerCase() === name)?.id ?? (h.trim() ? 'new' : 'skip');
    }));
  };

  const run = async () => {
    if (!table) return;
    setBusy(true);
    const [head, ...body] = table;
    const props: Prop[] = db.props.map((p) => (p.options ? { ...p, options: [...p.options] } : { ...p }));
    const colProp: (Prop | 'title' | null)[] = map.map((t, i) => {
      if (t === 'title') return 'title';
      if (t === 'skip') return null;
      if (t === 'new') {
        const vals = body.map((r) => (r[i] ?? '').trim()).filter(Boolean);
        const numeric = vals.length > 0 && vals.every((v) => !Number.isNaN(Number(v.replace(/,/g, ''))));
        const p: Prop = { id: newId(), name: head[i].trim() || `Column ${i + 1}`, type: numeric ? 'number' : 'text' };
        props.push(p);
        return p;
      }
      return props.find((p) => p.id === t) ?? null;
    });
    const optionFor = (p: Prop, name: string): string => {
      const found = p.options?.find((o) => o.name.toLowerCase() === name.toLowerCase());
      if (found) return found.id;
      const o: Option = { id: newId(), name, color: COLORS[(p.options?.length ?? 0) % COLORS.length] };
      p.options = [...(p.options ?? []), o];
      return o.id;
    };
    const coerce = (p: Prop, raw: string): unknown => {
      const v = raw.trim();
      if (!v) return null;
      switch (p.type) {
        case 'number': { const n = Number(v.replace(/,/g, '')); return Number.isNaN(n) ? null : n; }
        case 'checkbox': return truthy.test(v) ? true : null;
        case 'select': case 'status': return optionFor(p, v);
        case 'multi_select': { const ids = [...new Set(v.split(/[,;|]/).map((x) => x.trim()).filter(Boolean).map((x) => optionFor(p, x)))]; return ids.length ? ids : null; }
        case 'date': { const [a, b] = v.split(/\s*(?:→|~| to )\s*/); const s = toDay(a); const e = b ? toDay(b) : null; return s ? { start: s, ...(e && e >= s ? { end: e } : {}) } : null; }
        case 'person': { const ids = v.split(/[,;|]/).map((x) => users.find((u) => u.name.toLowerCase() === x.trim().toLowerCase())?.id).filter((x): x is number => !!x); return ids.length ? ids : null; }
        default: return v;
      }
    };
    const existing = new Map(rows.map((r) => [r.title.trim().toLowerCase(), r]));
    const out: { id?: number; title?: string; props: Record<string, unknown> }[] = [];
    for (const line of body) {
      let title: string | undefined;
      const values: Record<string, unknown> = {};
      colProp.forEach((p, i) => {
        if (p === 'title') title = (line[i] ?? '').trim();
        else if (p) { const v = coerce(p, line[i] ?? ''); if (v !== null) values[p.id] = v; }
      });
      const match = mode === 'merge' && title ? existing.get(title.toLowerCase()) : undefined;
      out.push(match ? { id: match.id, props: values } : { title: title ?? '', props: values });
    }
    try {
      if (JSON.stringify(props) !== JSON.stringify(db.props)) await send.mutateAsync(['PATCH', `docs/pages/${page.id}`, { db: { ...db, props } }]);
      const res: { created: number; updated: number } = await send.mutateAsync(['POST', `docs/pages/${page.id}/rows/bulk`, { rows: out }]);
      setDone(`Imported: ${res.created} added, ${res.updated} updated.`);
    } finally { setBusy(false); }
  };

  return (
    <Dialog title="Import CSV" close={close}>
      {done
        ? <><p role="status">{done}</p><div className="dialog-actions"><button className="btn primary" onClick={close}>Done</button></div></>
        : (
          <>
            <input type="file" accept=".csv,text/csv" aria-label="CSV file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); }} />
            {table?.length === 0 && <p className="muted">That file has no data rows.</p>}
            {table && table.length > 1 && (
              <>
                <div className="csv-map">
                  {table[0].map((h, i) => (
                    <div key={i} className="rule">
                      <span className="grow ellipsis" title={h}>{h || `Column ${i + 1}`} <span className="muted">· {table[1][i] ?? ''}</span></span>
                      <select aria-label={`Column ${h || i + 1}`} value={map[i]} onChange={(e) => setMap(map.map((m, j) => (j === i ? e.target.value : m)))}>
                        <option value="title">Title</option>
                        {targets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        <option value="new">New property</option>
                        <option value="skip">Skip</option>
                      </select>
                    </div>
                  ))}
                </div>
                <div className="seg" role="group" aria-label="Import mode">
                  <button className={mode === 'append' ? 'on' : ''} onClick={() => setMode('append')}>Add as new rows</button>
                  <button className={mode === 'merge' ? 'on' : ''} onClick={() => setMode('merge')}>Merge by Title</button>
                </div>
                <p className="muted">{table.length - 1} rows. {mode === 'merge' ? 'Rows whose Title matches an existing row update it; the rest are added.' : 'Every row becomes a new row.'}</p>
              </>
            )}
            <div className="dialog-actions">
              <button className="btn" onClick={close}>Cancel</button>
              <button className="btn primary" disabled={!table || table.length < 2 || busy} onClick={run}>{busy ? 'Importing…' : 'Import'}</button>
            </div>
          </>
        )}
    </Dialog>
  );
}
