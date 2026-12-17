import { useSend } from '../api';
import { Popover } from '../ui';
import { useDocRows, type DocRow } from './docsApi';

const PARENT = '_parent';
const DEPS = '_deps';

/** 행 페이지의 "상위 항목"과 "막고 있는 항목"(의존성). 값은 행의 props에 _parent · _deps로 들어간다. */
export function RowLinks({ row, dbId }: { row: { id: number; props: Record<string, unknown> }; dbId: number }) {
  const send = useSend();
  const rows = (useDocRows(dbId).data ?? []).filter((r) => r.id !== row.id);
  const patch = (props: Record<string, unknown>) => send.mutate(['PATCH', `docs/pages/${row.id}`, { props }]);
  const parent = row.props[PARENT] as number | undefined;
  const deps = (row.props[DEPS] as number[] | undefined) ?? [];
  const title = (r?: DocRow) => r?.title || 'Untitled';
  // 자기 자손을 상위로 고르면 고리가 생기므로 자손은 빼고 보여 준다.
  const descendants = new Set<number>();
  for (let grew = true; grew;) {
    grew = false;
    for (const r of rows) if (!descendants.has(r.id) && (r.props[PARENT] === row.id || descendants.has(r.props[PARENT] as number))) { descendants.add(r.id); grew = true; }
  }
  return (
    <div className="props-panel row-links">
      <div className="props-row">
        <span className="props-name">Parent item</span>
        <div className="props-value">
          <select className="cell-select" aria-label="Parent item" value={parent ?? ''} onChange={(e) => patch({ [PARENT]: e.target.value ? Number(e.target.value) : null })}>
            <option value="">—</option>
            {rows.filter((r) => !descendants.has(r.id)).map((r) => <option key={r.id} value={r.id}>{title(r)}</option>)}
          </select>
        </div>
      </div>
      <div className="props-row">
        <span className="props-name">Blocked by</span>
        <div className="props-value">
          <Popover label="Blocked by" className="cell-pop" width={260} button={deps.length ? deps.map((id) => <span key={id} className="chip">{title(rows.find((r) => r.id === id))}</span>) : <span className="muted">—</span>}>
            {() => (
              <div className="menu">
                {rows.map((r) => (
                  <label key={r.id} className="menu-item"><input type="checkbox" checked={deps.includes(r.id)} onChange={(e) => { const next = e.target.checked ? [...deps, r.id] : deps.filter((x) => x !== r.id); patch({ [DEPS]: next.length ? next : null }); }} /> <span className="ellipsis">{title(r)}</span></label>
                ))}
              </div>
            )}
          </Popover>
        </div>
      </div>
    </div>
  );
}
