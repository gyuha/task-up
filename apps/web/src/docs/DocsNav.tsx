import { ChevronDown, ChevronRight, Copy, Database as DbIcon, Ellipsis, FileText, Plus, Search, Star, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSend } from '../api';
import { Menu, MenuItem } from '../fields';
import { Dialog, Popover } from '../ui';
import { docPath, useDocFavorites, useDocSearch, useDocTemplates, useDocTrash, useDocTree, type DocPage, type DocSummary } from './docsApi';
import { DocIcon } from './DocIcon';
import { BUILTIN_TEMPLATES } from './templates';

/** 사이드바 자리에 나오는 Docs 메뉴: 검색, 즐겨찾기, 페이지 트리, 휴지통 */
export function DocsNav() {
  const tree = useDocTree().data ?? [];
  const favorites = useDocFavorites().data ?? [];
  const send = useSend();
  const navigate = useNavigate();
  const { code } = useParams();
  const [searching, setSearching] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<{ id: number; at: 'before' | 'into' | 'after' } | null>(null);

  const children = useMemo(() => {
    const map = new Map<number | null, DocSummary[]>();
    for (const p of tree) map.set(p.parentId, [...(map.get(p.parentId) ?? []), p]);
    return map;
  }, [tree]);
  const current = tree.find((p) => p.code === code);
  // 열려 있는 페이지의 조상은 펼쳐 보인다.
  useEffect(() => {
    if (!current) return;
    const ancestors: number[] = [];
    for (let at = current; at.parentId; at = tree.find((p) => p.id === at.parentId) ?? at) { ancestors.push(at.parentId); if (!tree.find((p) => p.id === at.parentId)) break; }
    if (ancestors.some((id) => !open.has(id))) setOpen(new Set([...open, ...ancestors]));
  }, [current?.id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && location.pathname.startsWith('/docs')) { e.preventDefault(); setSearching(true); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const create = (body: Record<string, unknown>) =>
    send.mutate(['POST', 'docs/pages', body], { onSuccess: (p: DocPage) => { if (body.parentId) setOpen((o) => new Set([...o, body.parentId as number])); navigate(docPath(p)); } });

  const move = (id: number, parentId: number | null, afterId: number | null) => send.mutate(['PATCH', `docs/pages/${id}/move`, { parentId, afterId }]);
  const drop = (target: DocSummary, at: 'before' | 'into' | 'after') => {
    if (drag === null || drag === target.id) return;
    const siblings = (children.get(target.parentId) ?? []).filter((s) => s.id !== drag);
    if (at === 'into') {
      const kids = (children.get(target.id) ?? []).filter((s) => s.id !== drag);
      setOpen((o) => new Set([...o, target.id]));
      return move(drag, target.id, kids.at(-1)?.id ?? null);
    }
    const index = siblings.findIndex((s) => s.id === target.id);
    move(drag, target.parentId, at === 'before' ? siblings[index - 1]?.id ?? null : target.id);
  };

  const row = (p: DocSummary, depth: number) => {
    const kids = children.get(p.id) ?? [];
    const expanded = open.has(p.id);
    const zone = (e: React.DragEvent) => { const r = e.currentTarget.getBoundingClientRect(); const y = (e.clientY - r.top) / r.height; return p.kind === 'database' ? (y < 0.5 ? 'before' : 'after') : y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'into'; };
    return (
      <div key={p.id}>
        <div
          className={`doc-row${p.code === code ? ' on' : ''}${over?.id === p.id ? ` drop-${over.at}` : ''}`} style={{ paddingLeft: 4 + depth * 14 }}
          draggable onDragStart={(e) => { setDrag(p.id); e.dataTransfer.setData('text/plain', String(p.id)); }} onDragEnd={() => { setDrag(null); setOver(null); }}
          onDragOver={(e) => { if (drag === null || drag === p.id) return; e.preventDefault(); setOver({ id: p.id, at: zone(e) }); }}
          onDrop={(e) => { e.preventDefault(); const at = zone(e); setOver(null); drop(p, at); setDrag(null); }}
        >
          <button className="side-action" aria-label={expanded ? `Collapse ${p.title || 'Untitled'}` : `Expand ${p.title || 'Untitled'}`} onClick={() => setOpen((o) => { const n = new Set(o); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} style={{ visibility: kids.length ? 'visible' : 'hidden' }}>
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          <button className="doc-link" onClick={() => navigate(docPath(p))}>
            <span className="doc-emoji"><DocIcon icon={p.icon} fallback={p.kind === 'database' ? <DbIcon size={14} /> : <FileText size={14} />} /></span>
            <span className="ellipsis">{p.title || 'Untitled'}</span>
          </button>
          <Popover label={`Page menu: ${p.title || 'Untitled'}`} className="side-action on-hover" button={<Ellipsis size={16} />} width={190}>
            {(close) => (
              <Menu>
                <MenuItem onClick={() => { close(); send.mutate([favorites.includes(p.id) ? 'DELETE' : 'PUT', `docs/pages/${p.id}/favorite`]); }}><Star size={14} /> {favorites.includes(p.id) ? 'Remove from favorites' : 'Add to favorites'}</MenuItem>
                <MenuItem onClick={() => { close(); send.mutate(['POST', `docs/pages/${p.id}/duplicate`], { onSuccess: (n: DocPage) => navigate(docPath(n)) }); }}><Copy size={14} /> Duplicate</MenuItem>
                <MenuItem onClick={() => { close(); send.mutate(['DELETE', `docs/pages/${p.id}`], { onSuccess: () => { if (p.code === code) navigate('/docs'); } }); }}><Trash2 size={14} /> Move to trash</MenuItem>
              </Menu>
            )}
          </Popover>
          {p.kind === 'page' && <button className="side-action on-hover" aria-label={`New subpage in ${p.title || 'Untitled'}`} title="New subpage" onClick={() => create({ parentId: p.id, title: '' })}><Plus size={16} /></button>}
        </div>
        {expanded && kids.map((k) => row(k, depth + 1))}
      </div>
    );
  };

  const roots = children.get(null) ?? [];
  const favs = favorites.map((id) => tree.find((p) => p.id === id)).filter((p): p is DocSummary => !!p);
  return (
    <nav className="sidebar docs-nav" aria-label="Docs">
      <div className="sidebar-head">
        Docs
        <Popover label="New page" className="btn icon" button={<Plus size={16} />} width={230}>
          {(close) => <NewMenu close={close} create={create} />}
        </Popover>
      </div>
      <button className="side-row" onClick={() => setSearching(true)}><Search size={15} /> <span className="grow">Search</span><kbd className="muted">⌘P</kbd></button>
      {favs.length > 0 && <div className="sidebar-section">Favorites</div>}
      {favs.map((p) => (
        <button key={p.id} className={`side-row doc-fav${p.code === code ? ' on' : ''}`} onClick={() => navigate(docPath(p))}><span className="doc-emoji"><DocIcon icon={p.icon} fallback={<FileText size={14} />} /></span><span className="ellipsis">{p.title || 'Untitled'}</span></button>
      ))}
      <div className="sidebar-section">Pages</div>
      <div onDragOver={(e) => { if (drag !== null) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (drag !== null) move(drag, null, roots.filter((r) => r.id !== drag).at(-1)?.id ?? null); setDrag(null); }}>
        {roots.map((p) => row(p, 0))}
        {roots.length === 0 && <p className="muted doc-empty-nav">No pages yet.</p>}
      </div>
      <button className="side-row muted" onClick={() => setTrashOpen(true)}><Trash2 size={15} /> Trash</button>
      {searching && <SearchDialog close={() => setSearching(false)} />}
      {trashOpen && <TrashDialog close={() => setTrashOpen(false)} />}
    </nav>
  );
}

function NewMenu({ close, create }: { close: () => void; create: (body: Record<string, unknown>) => void }) {
  const templates = useDocTemplates().data ?? [];
  const send = useSend();
  return (
    <Menu>
      <MenuItem onClick={() => { close(); create({ title: '' }); }}><FileText size={14} /> Empty page</MenuItem>
      <MenuItem onClick={() => { close(); create({ title: 'Untitled database', kind: 'database', icon: '🗃️' }); }}><DbIcon size={14} /> Database</MenuItem>
      <div className="menu-title">Templates</div>
      {BUILTIN_TEMPLATES.map((t) => <MenuItem key={t.id} onClick={() => { close(); create({ title: t.title, icon: t.icon, content: t.content }); }}><span className="doc-emoji">{t.icon}</span> {t.name}</MenuItem>)}
      {templates.length > 0 && <div className="menu-title">Saved templates</div>}
      {templates.map((t) => (
        <div key={t.id} className="prop-row">
          <button className="menu-item grow" onClick={() => { close(); create({ title: t.name, icon: t.icon, content: t.content }); }}><span className="doc-emoji"><DocIcon icon={t.icon} fallback="📄" /></span> {t.name}</button>
          <button className="side-action" aria-label={`Delete template ${t.name}`} title="Delete template" onClick={() => send.mutate(['DELETE', `docs/templates/${t.id}`])}><Trash2 size={13} /></button>
        </div>
      ))}
    </Menu>
  );
}

function SearchDialog({ close }: { close: () => void }) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [at, setAt] = useState(0);
  const navigate = useNavigate();
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 150); return () => clearTimeout(t); }, [q]);
  const hits = useDocSearch(debounced).data ?? [];
  const go = (i: number) => { const hit = hits[i]; if (hit) { close(); navigate(docPath(hit)); } };
  return (
    <Dialog title="Search Docs" close={close}>
      <input
        className="input" autoFocus aria-label="Search" placeholder="Search by title or content" value={q}
        onChange={(e) => { setQ(e.target.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(a + 1, hits.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter') go(at);
        }}
      />
      <div className="doc-hits" role="listbox" aria-label="Results">
        {debounced.trim() && hits.length === 0 && <p className="muted">No results.</p>}
        {hits.map((h, i) => (
          <button key={h.id} role="option" aria-selected={i === at} className={`doc-hit${i === at ? ' on' : ''}`} onMouseEnter={() => setAt(i)} onClick={() => go(i)}>
            <span className="doc-emoji"><DocIcon icon={h.icon} fallback="📄" /></span>
            <span className="grow"><b className="ellipsis">{h.title || 'Untitled'}</b>{h.snippet && <span className="muted doc-snippet">{h.snippet}</span>}</span>
            {h.parentTitle && <span className="muted ellipsis">{h.parentTitle}</span>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

function TrashDialog({ close }: { close: () => void }) {
  const items = useDocTrash().data ?? [];
  const send = useSend();
  return (
    <Dialog title="Trash" close={close}>
      <p className="muted">Pages in the trash are deleted for good after 30 days.</p>
      <div className="doc-hits">
        {items.length === 0 && <p className="muted">The trash is empty.</p>}
        {items.map((t) => (
          <div key={t.id} className="doc-hit">
            <span className="doc-emoji"><DocIcon icon={t.icon} fallback="📄" /></span><span className="grow ellipsis">{t.title || 'Untitled'}</span>
            <button className="btn" onClick={() => send.mutate(['POST', `docs/trash/${t.id}/restore`])}>Restore</button>
            <button className="btn" onClick={() => { if (confirm(`Delete “${t.title || 'Untitled'}” permanently?`)) send.mutate(['DELETE', `docs/trash/${t.id}`]); }}>Delete</button>
          </div>
        ))}
      </div>
      <div className="dialog-actions"><button className="btn" onClick={close}>Close</button></div>
    </Dialog>
  );
}
