import { GripHorizontal, GripVertical, Plus } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useDocs } from './store';
import { SyncedInput } from './Synced';
import { BLOCK_COLORS, type OffidiaBlock } from './types';

const TBL_MIN_W = 60;
const TBL_MAX_W = 1200;

interface TableBlockProps {
  pageId: string;
  block: OffidiaBlock;
  readOnly: boolean;
  onMutate: (fn: (b: OffidiaBlock) => void, recordUndo?: boolean) => void;
}

type MenuState = {
  kind: 'row' | 'col' | 'cell';
  r: number;
  c: number;
  x: number;
  y: number;
};

export function TableBlock({ pageId, block, readOnly, onMutate }: TableBlockProps) {
  const { t, collab } = useDocs();
  const rows = block.rows ?? [['', '']];
  const nR = rows.length;
  const nC = rows[0]?.length ?? 1;

  const wrapRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [hoverCell, setHoverCell] = useState<[number, number] | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [colorSub, setColorSub] = useState<'cell' | 'row' | 'col' | null>(null);
  const [rzCol, setRzCol] = useState<number>(-1);
  const [rzLeft, setRzLeft] = useState<number>(0);

  const focusCell = (r: number, c: number) => {
    requestAnimationFrame(() => {
      cellRefs.current[`${r}:${c}`]?.focus();
    });
  };

  const ensureBg = (b: OffidiaBlock) => {
    if (!b.bg) b.bg = (b.rows ?? []).map((row) => row.map(() => ''));
    return b.bg;
  };

  const insertRow = (at: number, copyFrom = -1) => {
    onMutate((b) => {
      if (!b.rows) return;
      const cols = b.rows[0].length;
      b.rows.splice(at, 0, copyFrom >= 0 ? [...b.rows[copyFrom]] : Array(cols).fill(''));
      if (b.bg) b.bg.splice(at, 0, copyFrom >= 0 ? [...b.bg[copyFrom]] : Array(cols).fill(''));
    });
    focusCell(at, 0);
  };

  const insertCol = (at: number, copyFrom = -1) => {
    onMutate((b) => {
      if (!b.rows) return;
      for (const r of b.rows) r.splice(at, 0, copyFrom >= 0 ? r[copyFrom] : '');
      if (b.bg) for (const r of b.bg) r.splice(at, 0, copyFrom >= 0 ? r[copyFrom] : '');
      if (b.colW) b.colW.splice(at, 0, copyFrom >= 0 ? b.colW[copyFrom] : null);
    });
    focusCell(0, at);
  };

  const deleteRow = (r: number) => {
    if (nR < 2) return;
    onMutate((b) => {
      b.rows?.splice(r, 1);
      b.bg?.splice(r, 1);
    });
  };

  const deleteCol = (c: number) => {
    if (nC < 2) return;
    onMutate((b) => {
      if (b.rows) for (const row of b.rows) row.splice(c, 1);
      if (b.bg) for (const row of b.bg) row.splice(c, 1);
      if (b.colW) b.colW.splice(c, 1);
    });
  };

  const moveRow = (from: number, to: number) => {
    if (to < 0 || to >= nR) return;
    onMutate((b) => {
      if (b.rows) b.rows.splice(to, 0, b.rows.splice(from, 1)[0]);
      if (b.bg) b.bg.splice(to, 0, b.bg.splice(from, 1)[0]);
    });
  };

  const moveCol = (from: number, to: number) => {
    if (to < 0 || to >= nC) return;
    onMutate((b) => {
      if (b.rows) for (const row of b.rows) row.splice(to, 0, row.splice(from, 1)[0]);
      if (b.bg) for (const row of b.bg) row.splice(to, 0, row.splice(from, 1)[0]);
      if (b.colW) b.colW.splice(to, 0, b.colW.splice(from, 1)[0]);
    });
  };

  const paintCells = (cells: [number, number][], color: string) => {
    onMutate((b) => {
      const bg = ensureBg(b);
      for (const [y, x] of cells) {
        if (bg[y]) bg[y][x] = color;
      }
      if (!bg.some((r) => r.some(Boolean))) delete b.bg;
    });
  };

  const startColResize = (e: ReactPointerEvent, colIdx: number) => {
    if (readOnly || colIdx < 0 || !tableRef.current) return;
    e.preventDefault();
    const table = tableRef.current;
    const firstCell = table.rows[0]?.cells[colIdx];
    if (!firstCell) return;
    const w0 = Math.round(firstCell.getBoundingClientRect().width);
    const x0 = e.clientX;
    let w = w0;

    const onMove = (ev: PointerEvent) => {
      w = Math.round(Math.max(TBL_MIN_W, Math.min(TBL_MAX_W, w0 + ev.clientX - x0)));
      for (const row of Array.from(table.rows)) {
        const cell = row.cells[colIdx];
        if (cell) {
          cell.style.width = `${w}px`;
          cell.style.minWidth = `${w}px`;
        }
      }
      if (wrapRef.current) {
        const wr = wrapRef.current.getBoundingClientRect();
        const cr = firstCell.getBoundingClientRect();
        setRzLeft(cr.right - wr.left - 4);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (Math.abs(w - w0) >= 2) {
        onMutate((b) => {
          if (!b.rows) return;
          const cw = b.colW ? [...b.colW] : b.rows[0].map(() => null);
          cw[colIdx] = w;
          b.colW = cw;
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const fitCol = (colIdx: number) => {
    if (readOnly || colIdx < 0) return;
    const maxLen = rows.reduce((m, r) => Math.max(m, (r[colIdx] ?? '').length), 0);
    const w = maxLen === 0 ? null : Math.max(TBL_MIN_W, Math.min(TBL_MAX_W, maxLen * 9 + 28));
    onMutate((b) => {
      if (!b.rows) return;
      const cw = b.colW ? [...b.colW] : b.rows[0].map(() => null);
      cw[colIdx] = w;
      b.colW = cw.some(Boolean) ? cw : undefined;
    });
  };

  const handleCellKeyDown = (r: number, c: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        if (c > 0) focusCell(r, c - 1);
        else if (r > 0) focusCell(r - 1, nC - 1);
      } else {
        if (c < nC - 1) focusCell(r, c + 1);
        else if (r < nR - 1) focusCell(r + 1, 0);
        else insertRow(nR);
      }
    } else if (e.key === 'ArrowDown' && r < nR - 1) {
      e.preventDefault();
      focusCell(r + 1, c);
    } else if (e.key === 'ArrowUp' && r > 0) {
      e.preventDefault();
      focusCell(r - 1, c);
    }
  };

  // Compute handle positions for hovered cell
  let rhTop = 0;
  let chLeft = 0;
  if (hoverCell && tableRef.current && wrapRef.current) {
    const td = tableRef.current.rows[hoverCell[0]]?.cells[hoverCell[1]];
    if (td) {
      const wr = wrapRef.current.getBoundingClientRect();
      const qr = td.getBoundingClientRect();
      rhTop = qr.top - wr.top + qr.height / 2 - 11;
      chLeft = qr.left - wr.left + qr.width / 2 - 14;
    }
  }

  return (
    <div
      ref={wrapRef}
      className={`of-tbl-wrap${readOnly ? '' : ' editable'}`}
      onMouseLeave={() => {
        if (!menu) {
          setHoverCell(null);
          setRzCol(-1);
        }
      }}
    >
      <div className="of-tbl-scroll">
        <table
          ref={tableRef}
          className="of-b-table"
          onMouseMove={(e) => {
            if (readOnly || !tableRef.current || !wrapRef.current) return;
            const cells = tableRef.current.rows[0] ? Array.from(tableRef.current.rows[0].cells) : [];
            const idx = cells.findIndex((cell) => Math.abs(e.clientX - cell.getBoundingClientRect().right) <= 5);
            if (idx >= 0) {
              const wr = wrapRef.current.getBoundingClientRect();
              const cr = cells[idx].getBoundingClientRect();
              setRzCol(idx);
              setRzLeft(cr.right - wr.left - 4);
            } else {
              setRzCol(-1);
            }
          }}
        >
          <tbody>
            {rows.map((row, ri) => (
              <tr key={collab.keyOf(collab.cellAt(pageId, block.id, ri), ri)}>
                {row.map((cell, ci) => {
                  const isHeader = (ri === 0 && block.hrow) || (ci === 0 && block.hcol);
                  const Tag = isHeader ? 'th' : 'td';
                  const bgCode = block.bg?.[ri]?.[ci] || '';
                  const cellStyle: React.CSSProperties = {};
                  if (bgCode) {
                    if (bgCode.endsWith('_bg')) cellStyle.background = `var(--b-${bgCode.slice(0, -3)})`;
                    else cellStyle.color = `var(--t-${bgCode})`;
                  }
                  const w = block.colW?.[ci];
                  if (w) {
                    cellStyle.width = `${w}px`;
                    cellStyle.minWidth = `${w}px`;
                  }
                  const text = collab.cellAt(pageId, block.id, ri, ci);
                  return (
                    <Tag
                      key={collab.keyOf(text, ci)}
                      style={cellStyle}
                      onMouseEnter={() => !readOnly && setHoverCell([ri, ci])}
                      onContextMenu={(e) => {
                        if (readOnly) return;
                        e.preventDefault();
                        setColorSub(null);
                        setMenu({ kind: 'cell', r: ri, c: ci, x: e.clientX, y: e.clientY });
                      }}
                    >
                      <SyncedInput
                        inputRef={(el) => { cellRefs.current[`${ri}:${ci}`] = el; }}
                        text={text}
                        value={cell}
                        readOnly={readOnly}
                        onFocus={() => !readOnly && setHoverCell([ri, ci])}
                        onKeyDown={(e) => handleCellKeyDown(ri, ci, e)}
                        onValue={(val) => {
                          onMutate((b) => {
                            if (b.rows?.[ri]) b.rows[ri][ci] = val;
                          }, false);
                        }}
                        style={{
                          width: '100%',
                          border: 0,
                          outline: 'none',
                          background: 'transparent',
                          color: 'inherit',
                          font: 'inherit',
                        }}
                      />
                    </Tag>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Row & Column Grip Handles */}
      {!readOnly && hoverCell && (
        <>
          <button
            className="of-tbl-h of-tbl-rh"
            style={{ left: -7, top: rhTop }}
            title={t('rowMenu')}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setColorSub(null);
              setMenu({ kind: 'row', r: hoverCell[0], c: hoverCell[1], x: r.right + 4, y: r.top });
            }}
          >
            <GripVertical size={11} />
          </button>
          <button
            className="of-tbl-h of-tbl-ch"
            style={{ left: chLeft, top: -7 }}
            title={t('colMenu')}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setColorSub(null);
              setMenu({ kind: 'col', r: hoverCell[0], c: hoverCell[1], x: r.left, y: r.bottom + 4 });
            }}
          >
            <GripHorizontal size={11} />
          </button>
        </>
      )}

      {/* Column Resize Bar */}
      {!readOnly && rzCol >= 0 && (
        <div
          className="of-tbl-rz"
          style={{ left: rzLeft, top: 0, bottom: 24 }}
          title="Drag to resize · Double-click to fit"
          onPointerDown={(e) => startColResize(e, rzCol)}
          onDoubleClick={(e) => { e.preventDefault(); fitCol(rzCol); }}
        />
      )}

      {/* + Add Column / Row / Both Bars */}
      {!readOnly && (
        <>
          <button className="of-tbl-add of-tbl-add-col" title={t('addCol')} onClick={() => insertCol(nC)}>
            <Plus size={13} />
          </button>
          <button className="of-tbl-add of-tbl-add-row" title={t('addRow')} onClick={() => insertRow(nR)}>
            <Plus size={13} />
          </button>
          <button
            className="of-tbl-add of-tbl-add-both"
            title={t('addRowCol')}
            onClick={() => {
              onMutate((b) => {
                if (!b.rows) return;
                for (const r of b.rows) r.push('');
                b.rows.push(Array(b.rows[0].length).fill(''));
                if (b.bg) {
                  for (const r of b.bg) r.push('');
                  b.bg.push(Array(b.rows[0].length).fill(''));
                }
                if (b.colW) b.colW.push(null);
              });
            }}
          >
            <Plus size={11} />
          </button>
        </>
      )}

      {/* Row / Column / Cell Context Menu */}
      {menu && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setMenu(null)} />
          <div
            className="of-popover"
            style={{
              left: Math.min(menu.x, window.innerWidth - 240),
              top: Math.min(menu.y, window.innerHeight - 340),
              width: 230,
            }}
          >
            {(menu.kind === 'row' || menu.kind === 'cell') && (
              <>
                <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>
                  {t('rowN').replace('{n}', String(menu.r + 1))}
                </div>
                <button className="of-menu-item" onClick={() => { insertRow(menu.r); setMenu(null); }}>↑ {t('rowAbove')}</button>
                <button className="of-menu-item" onClick={() => { insertRow(menu.r + 1); setMenu(null); }}>↓ {t('rowBelow')}</button>
                <button className="of-menu-item" onClick={() => { insertRow(menu.r + 1, menu.r); setMenu(null); }}>⧉ {t('rowDup')}</button>
                {menu.r > 0 && <button className="of-menu-item" onClick={() => { moveRow(menu.r, menu.r - 1); setMenu(null); }}>⇡ {t('rowUp')}</button>}
                {menu.r < nR - 1 && <button className="of-menu-item" onClick={() => { moveRow(menu.r, menu.r + 1); setMenu(null); }}>⇣ {t('rowDown')}</button>}
                <button className="of-menu-item" onClick={() => setColorSub(colorSub === 'row' ? null : 'row')}>🎨 {t('rowColor')}</button>
                <button
                  className="of-menu-item"
                  onClick={() => {
                    onMutate((b) => { if (b.rows?.[menu.r]) b.rows[menu.r] = b.rows[menu.r].map(() => ''); });
                    setMenu(null);
                  }}
                >
                  ⌫ {t('rowClear')}
                </button>
                {nR > 1 && <button className="of-menu-item danger" onClick={() => { deleteRow(menu.r); setMenu(null); }}>🗑 {t('rowDel')}</button>}
              </>
            )}

            {(menu.kind === 'col' || menu.kind === 'cell') && (
              <>
                {menu.kind === 'cell' && <div className="of-menu-sep" />}
                <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>
                  {t('colN').replace('{n}', String(menu.c + 1))}
                </div>
                <button className="of-menu-item" onClick={() => { insertCol(menu.c); setMenu(null); }}>← {t('colLeft')}</button>
                <button className="of-menu-item" onClick={() => { insertCol(menu.c + 1); setMenu(null); }}>→ {t('colRight')}</button>
                <button className="of-menu-item" onClick={() => { insertCol(menu.c + 1, menu.c); setMenu(null); }}>⧉ {t('colDup')}</button>
                {menu.c > 0 && <button className="of-menu-item" onClick={() => { moveCol(menu.c, menu.c - 1); setMenu(null); }}>⇠ {t('colMoveLeft')}</button>}
                {menu.c < nC - 1 && <button className="of-menu-item" onClick={() => { moveCol(menu.c, menu.c + 1); setMenu(null); }}>⇢ {t('colMoveRight')}</button>}
                <button className="of-menu-item" onClick={() => setColorSub(colorSub === 'col' ? null : 'col')}>🎨 {t('colColor')}</button>
                <button
                  className="of-menu-item"
                  onClick={() => {
                    onMutate((b) => { if (b.rows) for (const r of b.rows) r[menu.c] = ''; });
                    setMenu(null);
                  }}
                >
                  ⌫ {t('colClear')}
                </button>
                {nC > 1 && <button className="of-menu-item danger" onClick={() => { deleteCol(menu.c); setMenu(null); }}>🗑 {t('colDel')}</button>}
              </>
            )}

            {menu.kind === 'cell' && (
              <>
                <div className="of-menu-sep" />
                <button className="of-menu-item" onClick={() => setColorSub(colorSub === 'cell' ? null : 'cell')}>🎨 {t('cellColor')}</button>
              </>
            )}

            {colorSub && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '6px 8px', borderTop: '1px solid var(--line)' }}>
                {BLOCK_COLORS.map((c) => (
                  <button
                    key={c.id || 'default'}
                    title={t('bgOf').replace('{c}', t(`color_${c.id || 'default'}`))}
                    onClick={() => {
                      const targetCells: [number, number][] =
                        colorSub === 'cell' ? [[menu.r, menu.c]] :
                        colorSub === 'row' ? rows[menu.r].map((_, x) => [menu.r, x]) :
                        rows.map((_, y) => [y, menu.c]);
                      paintCells(targetCells, c.id ? `${c.id}_bg` : '');
                      setMenu(null);
                    }}
                    style={{
                      width: 22, height: 22, borderRadius: 4, border: '1px solid var(--line)', cursor: 'pointer',
                      background: c.id ? `var(--b-${c.id})` : 'var(--bg)',
                      color: c.id ? `var(--t-${c.id})` : 'var(--fg)',
                      fontSize: 11, fontWeight: 700,
                    }}
                  >
                    A
                  </button>
                ))}
              </div>
            )}

            <div className="of-menu-sep" />
            <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>{t('tableOpts')}</div>
            <button
              className="of-menu-item"
              onClick={() => { onMutate((b) => { b.hrow = !b.hrow; }); setMenu(null); }}
            >
              <span>{t('headerRow')}</span>
              <span style={{ marginLeft: 'auto', color: 'var(--accent)' }}>{block.hrow ? '✓' : ''}</span>
            </button>
            <button
              className="of-menu-item"
              onClick={() => { onMutate((b) => { b.hcol = !b.hcol; }); setMenu(null); }}
            >
              <span>{t('headerCol')}</span>
              <span style={{ marginLeft: 'auto', color: 'var(--accent)' }}>{block.hcol ? '✓' : ''}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
